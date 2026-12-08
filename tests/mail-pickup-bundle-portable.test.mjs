import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {createPickupFixture, pickupReq} from './mail-pickup-bundle-fixture.mjs';
import {syntheticCipher} from './owner-health-canonical240-fixture.mjs';
import {rewriteBackupFixture} from './portable-backup-fixture.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {validatePortableBusinessEntries, createBackupService, applyPendingRestore} from '../lib/backups.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';

const base = '1c5b5ff32434ecc55336074681f4e971b228bc7b';
const mailPath = 'mail-services/state.protected.json';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const readMail = (directory, cipher) => createMailServicesStore({directory:path.join(directory, 'mail-services'), cipher, restrictPermissions:false});

test('the current recovery process restores an original 2.40.0 parcel and all its receiving history', async t => {
  // 1c5b5ff: archived lib and dist, used createMailServices().receive() with a
  // synthetic parcel, then saved createBackupService().download() unchanged.
  // The second digest was measured on the earlier writer's decrypted disk file.
  const archive = await readFile(new URL('./fixtures/mail-services-1c5b5ff.shipbackup', import.meta.url));
  assert.equal(sha256(archive), 'd3d0cc5352e7cd1d93a0e71c1cc59d5780afadf422a42590aacab4e63a944ae7');
  const root = await mkdtemp(path.join(tmpdir(), 'mail-legacy-restore-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
    await rm(root, {recursive:true, force:true});
  });
  const directory = path.join(root, 'Replacement');
  const cipher = syntheticCipher('synthetic-independent-mailbox-target');
  const store = await createStore({directory, cipher, restrictPermissions:false});
  await createSecurity({store}).setupManager('963852');
  const recovery = await createBackupService({store, cipher, restrictPermissions:false});
  const input = {backup:archive.toString('utf8'), passphrase:'Synthetic mailbox archive compatibility fixture'};
  const inspected = await recovery.inspect(input);
  assert.equal(inspected.sourceSoftwareVersion, '2.40.0');
  assert.equal(inspected.counts.hasMailServices, true);
  await recovery.stageRestore({...input, confirmed:true, inspectionDigest:inspected.inspectionDigest});
  assert.equal((await applyPendingRestore({directory, cipher, restrictPermissions:false})).applied, true);

  const restored = (await readMail(directory, cipher)).read();
  assert.equal(sha256(JSON.stringify(restored)), '93479bb0ebd5044d00b30ad0aa1b421b9461bb5de6a004a91176a5a4eae82123');
  assert.equal(Object.hasOwn(restored, 'pickupBundles'), false);
  assert.equal(restored.packages.length, 1);
  const [parcel] = restored.packages;
  assert.equal(parcel.trackingNumber, 'FIXTURE-LEGACY-0001');
  assert.equal(parcel.shelf, 'Test shelf 7');
  assert.equal(parcel.events[0].staff, 'Fixture Clerk');
  assert.equal(parcel.status, 'received');
});

test('the actual previous 1c5 strict validator accepts legacy snapshots and refuses the introduced bundle family', async t => {
  const f = await createPickupFixture();
  t.after(() => f.stop());
  const original = execFileSync('git', ['show', base + ':lib/mail-services.mjs'], {
    cwd:fileURLToPath(new URL('..', import.meta.url)), encoding:'utf8'
  });
  const moduleUrl = new URL('../lib/mail-services.mjs', import.meta.url);
  const rewritten = original.replace(/from '(\.{1,2}\/[^']+)'/g, (_, relative) => "from '" + new URL(relative, moduleUrl).href + "'");
  const old = await import('data:text/javascript;base64,' + Buffer.from(rewritten).toString('base64'));
  const before = (await readMail(f.directory, f.cipher)).read();
  assert.equal(old.validateMailServicesSnapshot(before).version, 1);
  assert.throws(() => old.validateMailServicesSnapshot({...before, pickupBundles:[]}), {code:'MAIL_SERVICES_STORAGE_UNAVAILABLE'});
  await f.pay(1, await f.prepare());
  await f.clients[1].call('/api/mail-services/pickups/finish', await f.finishInput());
  const introduced = (await readMail(f.directory, f.cipher)).read();
  assert.throws(() => old.validateMailServicesSnapshot(introduced), {code:'MAIL_SERVICES_STORAGE_UNAVAILABLE'});
});

test('backup, independent-key restore and continuity graph keep the original receipt after a later genuine refund', async t => {
  const f = await createPickupFixture();
  t.after(() => f.stop());
  await f.taxableServices();
  const sale = await f.pay(1, await f.prepare());
  const input = await f.finishInput();
  const result = await f.clients[1].call('/api/mail-services/pickups/finish', input);
  await f.clients[1].call('/api/work-drafts/complete', pickupReq({
    ...input.draft, confirmed:true, result:{kind:'mail_pickup', id:result.receipt.id}
  }));
  const [line] = sale.lines;
  const refund = await f.clients[2].call('/api/register/sales/' + sale.id + '/refunds', pickupReq({
    lines:[{lineId:line.id, quantity:1}], reason:'SYNTHETIC legitimate later refund'
  }));
  assert.ok(sale.taxCents > 0);
  assert.equal(refund.taxCents, line.taxCents);
  const reversed = await f.clients[2].raw('/api/mail-services/charges/' + line.sourceId + '/confirm-payment', {saleId:sale.id});
  assert.equal(reversed.status, 400, reversed.text);

  const source = createContinuitySource({directory:f.directory, cipher:f.cipher});
  const delta = await source.capture({force:true});
  assert.equal(validatePortableBusinessEntries(delta.changes).hasMailServices, true);
  const mailData = entries => entries.find(entry => entry.path === mailPath).data;
  const originalMail = mailData(delta.changes);
  assert.equal(originalMail.pickupBundles[0].id, result.receipt.id);
  assert.ok(originalMail.packages.every(row => row.status === 'picked_up'));
  assert.equal(originalMail.charges.find(row => row.id === line.sourceId).status, 'payment_reversed');

  const passphrase = 'SYNTHETIC E09 independent recovery phrase';
  const backups = await createBackupService({store:f.store, cipher:f.cipher, restrictPermissions:false});
  await backups.setup({folder:path.join(f.root, 'E09 Backups'), passphrase, automatic:false});
  const created = await backups.create();
  const {bytes} = await backups.download(created.id);
  const backup = bytes.toString('utf8');
  assert.equal(backup.includes('SYNTHETIC Common Collector'), false);

  const directory = path.join(f.root, 'E09 Replacement');
  const cipher = syntheticCipher('synthetic-e09-independent-target');
  const store = await createStore({directory, cipher, restrictPermissions:false});
  await createSecurity({store}).setupManager('963852');
  const ownerHash = store.read().managerPinHash;
  const recovery = await createBackupService({store, cipher, restrictPermissions:false});
  const originalSettings = await readFile(path.join(directory, 'settings.protected.json'));

  const brokenLinks = [
    ['unrelated draft', 'BACKUP_INCOMPLETE', mail => { mail.pickupBundles[0].draftId = randomUUID(); }],
    ['missing parcel', 'BACKUP_INVALID_DATA', mail => { mail.packages.pop(); }],
    ['unknown employee', 'BACKUP_INCOMPLETE', mail => { mail.pickupBundles[0].actor.staffId = randomUUID(); }],
    ['unrelated receipt', 'BACKUP_INCOMPLETE', mail => {
      const settlement = mail.pickupBundles[0].packages[1].settlements[0];
      const charge = mail.charges.find(row => row.id === settlement.chargeId);
      settlement.saleId = charge.saleId = charge.paymentProof.saleId = f.metadata.saleId;
    }]
  ];
  for (const [description, code, breakLink] of brokenLinks) {
    const changed = structuredClone(delta.changes);
    breakLink(mailData(changed));
    assert.throws(() => validatePortableBusinessEntries(changed), {code}, description);

    const invalid = rewriteBackupFixture(backup, passphrase, ({entries}) => breakLink(mailData(entries)));
    const restoreInput = {backup:invalid, passphrase, confirmed:true, inspectionDigest:sha256(invalid)};
    await assert.rejects(recovery.inspect(restoreInput), {code}, description);
    await assert.rejects(recovery.stageRestore(restoreInput), {code}, description);
    assert.equal(await applyPendingRestore({directory, cipher, restrictPermissions:false}), null, description);
    assert.deepEqual(await readFile(path.join(directory, 'settings.protected.json')), originalSettings, description);
  }

  const inspection = await recovery.inspect({backup, passphrase});
  await recovery.stageRestore({backup, passphrase, confirmed:true, inspectionDigest:inspection.inspectionDigest});
  assert.equal((await applyPendingRestore({directory, cipher, restrictPermissions:false})).applied, true);
  const restoredMail = (await readMail(directory, cipher)).read();
  assert.deepEqual(restoredMail, originalMail);
  const targetStore = await createStore({directory, cipher, restrictPermissions:false});
  assert.equal(targetStore.read().managerPinHash, ownerHash);
  await f.preserved();
});
