import {createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync} from 'node:crypto';

// Model an authenticated backup whose records disagree, so tests can exercise
// the record checks that run after the password and archive checksum succeed.
export function rewriteBackupFixture(backup, passphrase, edit) {
  const {format, createdAt, cipher, kdf, salt, iv, tag, ciphertext} = JSON.parse(backup);
  const header = {format, createdAt, cipher, kdf, salt, iv};
  const key = scryptSync(passphrase, Buffer.from(salt, 'base64'), 32, {N:32768, r:8, p:1, maxmem:64*1024*1024});
  const reader = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  reader.setAAD(Buffer.from(JSON.stringify(header)));
  reader.setAuthTag(Buffer.from(tag, 'base64'));
  const record = JSON.parse(Buffer.concat([reader.update(Buffer.from(ciphertext, 'base64')), reader.final()]));
  edit(record);

  const nextIv = randomBytes(12);
  header.iv = nextIv.toString('base64');
  const writer = createCipheriv('aes-256-gcm', key, nextIv);
  writer.setAAD(Buffer.from(JSON.stringify(header)));
  const encrypted = Buffer.concat([writer.update(JSON.stringify(record)), writer.final()]);
  return JSON.stringify({
    ...header,
    tag:writer.getAuthTag().toString('base64'),
    sha256:createHash('sha256').update(encrypted).digest('hex'),
    ciphertext:encrypted.toString('base64')
  });
}
