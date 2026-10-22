import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createCounterData, CounterDataError, CONTACT_LIMIT, BOX_PRESET_LIMIT} from '../lib/counter-data.mjs';
import {createMemoryStore, createStore} from '../lib/store.mjs';

const customer = (name = 'Evelyn Example', changes = {}) => ({name, company: 'Fixture Company', phone: '209 555 0100', email: 'fixture@example.test', address: {streetLines: ['123 Fixture Street', 'Suite 2'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US', residential: false}, ...changes});
const baseData = () => ({version: 1, contacts: [], presets: [], preferences: {onlineAddressSuggestions: false, rememberSafeInputs: false}});
function cipher() {
  const key = randomBytes(32);
  return {id: 'explicit-counter-test-aes-gcm', async encrypt(text) {const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), encrypted = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), encrypted]).toString('base64');}, async decrypt(value) {const bytes = Buffer.from(value, 'base64'), c = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); c.setAuthTag(bytes.subarray(12, 28)); return Buffer.concat([c.update(bytes.subarray(28)), c.final()]).toString('utf8');}};
}

test('reading an empty address book never saves customers or opts into online suggestions', async () => {
  const store = createMemoryStore(), data = createCounterData({store});
  assert.deepEqual(await data.suggestContacts('', 'US'), []);
  assert.deepEqual(await data.suggestContacts('a', 'US'), []);
  assert.deepEqual(await data.listPresets(), []);
  assert.equal((await data.preferences()).onlineAddressSuggestions, false);
  assert.equal((await data.preferences()).rememberSafeInputs, false);
  assert.equal(store.read().counterData, undefined);
});

test('explicitly saved customers match prefixes and country, without empty-query disclosure', async () => {
  const data = createCounterData({store: createMemoryStore()});
  await data.saveContact(customer('Évelyn Example'));
  await data.saveContact(customer('Canadian Example', {address: {streetLines: ['10 Fixture Road'], city: 'Ottawa', state: 'ON', postalCode: 'K1A 0B1', countryCode: 'CA', residential: true}}));
  const found = await data.suggestContacts('Ev', 'US');
  assert.equal(found.length, 1); assert.equal(found[0].name, 'Évelyn Example');
  assert.equal(found[0].phone, '209 555 0100'); assert.equal(found[0].address.streetLines[1], 'Suite 2');
  assert.equal((await data.suggestContacts('Fixt', 'US')).length, 1);
  assert.deepEqual(await data.suggestContacts('velyn', 'US'), []);
  assert.deepEqual(await data.suggestContacts('Év', 'CA'), []);
  assert.deepEqual(await data.suggestContacts('  ', 'US'), []);
  for (let i = 0; i < 12; i++) await data.saveContact(customer(`Shared customer ${i}`));
  assert.equal((await data.suggestContacts('Shared', 'US')).length, 8);
});

test('local customer matching normalizes phone punctuation and matches email prefixes without broad substring disclosure', async () => {
  const data = createCounterData({store: createMemoryStore()});
  const first = await data.saveContact(customer('Phone Customer', {phone: '(202) 555-0111', email: 'Counter.Customer@example.test'}));
  const second = await data.saveContact(customer('International Prefix Customer', {phone: '+1 (202) 555-0199', email: 'second@example.test'}));
  for (const query of ['2025550111', '(202) 555-0111']) assert.deepEqual((await data.suggestContacts(query, 'US')).map(value => value.id), [first.id]);
  for (const query of ['20', '202', '(202) 555']) assert.equal((await data.suggestContacts(query, 'US')).length, 2);
  assert.deepEqual((await data.suggestContacts('+1 202 555 0199', 'US')).map(value => value.id), [second.id]);
  assert.deepEqual((await data.suggestContacts('COUNTER.CU', 'US')).map(value => value.id), [first.id]);
  for (const query of ['2', '(2)', '()', '+ ', '0111', 'ustomer@example']) assert.deepEqual(await data.suggestContacts(query, 'US'), [], query);
  assert.deepEqual(await data.suggestContacts('2025550111', 'CA'), []);
  const matches = await data.suggestContacts('2025550111', 'US');matches[0].phone='CHANGED';assert.equal((await data.getContact(first.id)).phone,'(202) 555-0111');
});

test('address-only saved suggestions normalize street aliases and filter every contact before the eight-result cap',async()=>{
  const data=createCounterData({store:createMemoryStore()});
  for(let i=0;i<12;i++)await data.saveContact(customer(`1010 Tenth Street name-only customer ${i}`,{address:{...customer().address,streetLines:['1010 10th Street'],postalCode:'95351'}}));
  const correct=await data.saveContact(customer('Private correct customer',{address:{...customer().address,streetLines:['1010 10th Street','Suite 4']}}));
  await data.saveContact(customer('Wrong house',{address:{...customer().address,streetLines:['1011 10th Street']}}));
  await data.saveContact(customer('Wrong street',{address:{...customer().address,streetLines:['1010 4th Street']}}));
  const options={addressOnly:true,postalCode:'95354-1234',city:'Modesto',state:'ca'};
  const found=await data.suggestContacts('1010 Tenth St','US',options);assert.equal(found.length,1);assert.deepEqual(found[0],{id:correct.id,address:correct.address});
  assert.deepEqual(Object.keys(found[0]).sort(),['address','id']);assert.ok(!JSON.stringify(found).includes('Private correct customer'));assert.ok(!JSON.stringify(found).includes('fixture@example.test'));assert.ok(!JSON.stringify(found).includes('209 555 0100'));
  found[0].address.city='Changed';assert.equal((await data.getContact(correct.id)).address.city,'Modesto');
  assert.equal((await data.suggestContacts('1010 Tenth Street','US')).length,8,'Ordinary saved-recipient search keeps its existing cap and behavior');
});

test('address-only suggestions never match contact identity and require the entered locality',async()=>{
  const store=createMemoryStore(),data=createCounterData({store});
  await data.saveContact(customer('123 N McHenry Ave identity only'));
  const correct=await data.saveContact(customer('Street contact',{address:{...customer().address,streetLines:['123 North McHenry Avenue']}}));
  const partial=await data.saveContact(customer('Partial suffix contact',{address:{...customer().address,streetLines:['88 Recipient Court']}}));
  await data.saveContact(customer('Another city',{address:{...customer().address,streetLines:['123 North McHenry Avenue'],city:'Manteca',postalCode:'95336'}}));
  await data.saveContact(customer('Another state',{address:{...customer().address,streetLines:['123 North McHenry Avenue'],city:'Modesto',state:'WA',postalCode:'98001'}}));
  assert.deepEqual((await data.suggestContacts('123 N McHenry Ave','US',{addressOnly:true,city:'Modes',state:'CA'})).map(value=>value.id),[correct.id]);
  assert.deepEqual((await data.suggestContacts('88 Recipient Co','US',{addressOnly:true,postalCode:'95354'})).map(value=>value.id),[partial.id]);
  for(const [query,country,options]of [['123 N McHenry Ave','US',{}],['123 N McHenry Ave','US',{city:'Modesto'}],['123 N McHenry Ave','US',{postalCode:'953'}],['123 N McHenry Ave','CA',{postalCode:'K1A 0B1'}],['Street contact','US',{postalCode:'95354'}],['fixture@example.test','US',{postalCode:'95354'}],['2095550100','US',{postalCode:'95354'}]])assert.deepEqual(await data.suggestContacts(query,country,{...options,addressOnly:true}),[]);
  assert.equal((await data.preferences()).onlineAddressSuggestions,false,'Local matching does not enable online lookup');
  await assert.rejects(data.suggestContacts('123 N McHenry Ave','US',{addressOnly:true,postalCode:'<script>'}),error=>error.code==='INVALID_CONTACT');
});

test('address-only matching respects ZIP city aliases and Unicode international street names',async()=>{
  const data=createCounterData({store:createMemoryStore()});
  const alias=await data.saveContact(customer('Private Utah customer',{address:{...customer().address,streetLines:['123 Example Street'],city:'North Logan',state:'UT',postalCode:'84341'}}));
  assert.deepEqual((await data.suggestContacts('123 Example St','US',{addressOnly:true,postalCode:'84341',city:'Logan',state:'UT'})).map(value=>value.id),[alias.id]);
  const unicode=await data.saveContact(customer('Private international customer',{address:{streetLines:['123 渋谷通り'],city:'東京',state:'東京',postalCode:'100-0001',countryCode:'JP',residential:true}}));
  assert.deepEqual((await data.suggestContacts('123 渋谷','JP',{addressOnly:true,postalCode:'100-0001',city:'東京'})).map(value=>value.id),[unicode.id]);
  const german=await data.saveContact(customer('Private German customer',{address:{streetLines:['Unter den Linden 12'],city:'Berlin',state:'Berlin',postalCode:'10117',countryCode:'DE',residential:true}}));
  assert.deepEqual((await data.suggestContacts('12 Unter den Lin','DE',{addressOnly:true,postalCode:'10117',state:'berlin'})).map(value=>value.id),[german.id]);
});

test('repeated explicit saves update the same customer address; returned contacts cannot mutate stored data', async () => {
  const store = createMemoryStore({carriers: {ups: {clientSecret: 'PRIVATE API SECRET'}}}), data = createCounterData({store});
  const first = await data.saveContact(customer());
  const second = await data.saveContact(customer('Evelyn Example', {phone: '209 555 0199', weight: '90', signature: 'adult', dutyPayer: 'sender', clientSecret: 'DO NOT STORE HERE'}));
  assert.equal(first.id, second.id); assert.equal((await data.getContact(first.id)).phone, '209 555 0199');
  second.address.streetLines[0] = 'Changed'; assert.equal((await data.getContact(first.id)).address.streetLines[0], '123 Fixture Street');
  const saved = store.read().counterData;
  assert.equal(saved.contacts.length, 1);
  for (const unsafe of ['weight', 'signature', 'dutyPayer', 'clientSecret']) assert.equal(Object.hasOwn(saved.contacts[0], unsafe), false);
  assert.equal(JSON.stringify(second).includes('PRIVATE API SECRET'), false);
  assert.deepEqual(await data.deleteContact(first.id), {deleted: true, id: first.id});
  assert.equal(await data.getContact(first.id), null);
});

test('invalid or truncated contact fields are rejected before persistence', async () => {
  const store = createMemoryStore(), data = createCounterData({store});
  for (const input of [customer('X'), customer('Valid', {phone: 'bad phone'}), customer('Valid', {email: 'bad'}), customer('Valid', {address: {...customer().address, streetLines: ['x'.repeat(101)]}}), customer('Valid', {address: {...customer().address, streetLines: ['One', 'Two', 'Three']}}), customer('Valid', {address: {...customer().address, residential: undefined}}), customer('Valid', {address: {...customer().address, countryCode: 'ZZ'}}), customer('Valid', {address: {...customer().address, postalCode: 'not a ZIP'}}), customer('Valid\nInjected')]) {
    await assert.rejects(data.saveContact(input), error => error instanceof CounterDataError && error.status === 400);
  }
  assert.equal(store.read().counterData, undefined);
  await assert.rejects(data.getContact('../file'), error => error.code === 'INVALID_COUNTER_ID');
  await assert.rejects(data.saveContact({...customer(), id: randomUUID()}), error => error.code === 'CONTACT_NOT_FOUND');
});

test('customer limit checks are serialized and existing entries remain editable at the cap', async () => {
  const seed = baseData();
  for (let i = 0; i < CONTACT_LIMIT - 1; i++) seed.contacts.push({...customer(`Customer ${i}`), id: randomUUID(), createdAt: i, updatedAt: i});
  const store = createMemoryStore({counterData: seed}), data = createCounterData({store});
  const results = await Promise.allSettled([data.saveContact(customer('Final allowed customer')), data.saveContact(customer('Beyond limit customer'))]);
  assert.equal(results.filter(value => value.status === 'fulfilled').length, 1);
  assert.equal(results.find(value => value.status === 'rejected').reason.code, 'CONTACT_LIMIT_REACHED');
  await data.saveContact({...seed.contacts[0], phone: '2095550199'});
  assert.equal(store.read().counterData.contacts.length, CONTACT_LIMIT);
});

test('box presets preserve explicit fractional dimensions and never remember weight, value or carrier assumptions', async () => {
  const store = createMemoryStore(), data = createCounterData({store});
  const preset = await data.savePreset({name: 'Small stock box', length: '12.125', width: '9', height: 6, weight: '20', declaredValue: '100', signature: 'adult', dutiesPayer: 'sender'});
  assert.equal(preset.length, 12.125); assert.equal(preset.unit, 'IN');
  for (const unsafe of ['weight', 'declaredValue', 'signature', 'dutiesPayer']) assert.equal(Object.hasOwn(preset, unsafe), false);
  const updated = await data.savePreset({...preset, length: '13.5'}); assert.equal(updated.id, preset.id);
  const listed = await data.listPresets(); listed[0].length = 90; assert.equal((await data.listPresets())[0].length, 13.5);
  await assert.rejects(data.savePreset({name: 'SMALL STOCK BOX', length: 1, width: 1, height: 1}), error => error.code === 'BOX_PRESET_ALREADY_EXISTS');
  for (const value of ['1e2', '-1', '0', '1,000', '1001', '12.12345', Infinity, NaN]) await assert.rejects(data.savePreset({name: 'Invalid', length: value, width: 1, height: 1}), error => error.code === 'INVALID_BOX_PRESET');
  await data.deletePreset(preset.id); assert.deepEqual(await data.listPresets(), []);
});

test('box preset limit is enforced without racing or silently deleting old boxes', async () => {
  const seed = baseData();
  for (let i = 0; i < BOX_PRESET_LIMIT; i++) seed.presets.push({id: randomUUID(), name: `Box ${i}`, length: 1, width: 1, height: 1, unit: 'IN', createdAt: i, updatedAt: i});
  const store = createMemoryStore({counterData: seed}), data = createCounterData({store});
  await assert.rejects(data.savePreset({name: 'Extra', length: 1, width: 1, height: 1}), error => error.code === 'BOX_PRESET_LIMIT_REACHED');
  await data.savePreset({...seed.presets[0], length: 2}); assert.equal((await data.listPresets()).length, BOX_PRESET_LIMIT);
});

test('online and remembered-safe preferences require explicit values and reject unsafe remembered fields', async () => {
  const store = createMemoryStore(), data = createCounterData({store});
  const prefs = await data.setPreferences({onlineAddressSuggestions: true, rememberSafeInputs: true, lastCountry: 'CA', lastAddressType: 'commercial'});
  assert.equal(prefs.onlineAddressSuggestions, true); assert.equal(prefs.lastCountry, 'CA');
  await assert.rejects(data.setPreferences({weight: '20', signature: 'adult'}), error => error.code === 'INVALID_PREFERENCES');
  await assert.rejects(data.setPreferences({onlineAddressSuggestions: 'true'}), error => error.code === 'INVALID_PREFERENCES');
  await data.setPreferences({onlineAddressSuggestions: false}); assert.equal((await data.preferences()).onlineAddressSuggestions, false);
  assert.equal(Object.hasOwn(store.read().counterData.preferences, 'weight'), false);
});

test('concurrent customer, box and configuration writes preserve each other', async () => {
  const store = createMemoryStore({carriers: {ups: {clientSecret: 'DO NOT TOUCH'}}}), data = createCounterData({store});
  await Promise.all([data.saveContact(customer()), data.savePreset({name: 'Stock box', length: 12, width: 9, height: 6}), data.setPreferences({onlineAddressSuggestions: true}), store.update(value => {value.settings.businessName = 'Updated store';})]);
  assert.equal((await data.suggestContacts('Ev', 'US')).length, 1); assert.equal((await data.listPresets()).length, 1);
  assert.equal((await data.preferences()).onlineAddressSuggestions, true); assert.equal(store.read().settings.businessName, 'Updated store');
  assert.equal(store.read().carriers.ups.clientSecret, 'DO NOT TOUCH');
});

test('unknown counter data formats fail closed instead of replacing an address book', async () => {
  const store = createMemoryStore({counterData: {version: 99, contacts: ['ORIGINAL DATA']}}), data = createCounterData({store});
  await assert.rejects(data.suggestContacts('OR', 'US'), error => error.code === 'COUNTER_DATA_UNAVAILABLE' && error.status === 500);
  await assert.rejects(data.savePreset({name: 'Box', length: 1, width: 1, height: 1}), error => error.code === 'COUNTER_DATA_UNAVAILABLE');
  assert.deepEqual(store.read().counterData, {version: 99, contacts: ['ORIGINAL DATA']});
});

test('saved customers and boxes reopen inside the encrypted configuration envelope', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-counter-data-test-'));
  t.after(async () => {const resolved = path.resolve(directory); if (!resolved.startsWith(path.join(path.resolve(tmpdir()), 'shipsimple-counter-data-test-'))) throw new Error('Unexpected cleanup path'); await rm(resolved, {recursive: true, force: true});});
  const secureCipher = cipher(), store = await createStore({directory, cipher: secureCipher, restrictPermissions: false}), data = createCounterData({store});
  await data.saveContact(customer('PRIVATE CUSTOMER NAME')); await data.savePreset({name: 'PRIVATE BOX NAME', length: 12, width: 9, height: 6});
  const raw = await readFile(path.join(directory, 'settings.protected.json'), 'utf8');
  for (const secret of ['PRIVATE CUSTOMER NAME', 'PRIVATE BOX NAME', '123 Fixture Street', 'fixture@example.test']) assert.equal(raw.includes(secret), false);
  const reopened = createCounterData({store: await createStore({directory, cipher: secureCipher, restrictPermissions: false})});
  assert.equal((await reopened.suggestContacts('PRIVATE', 'US'))[0].name, 'PRIVATE CUSTOMER NAME');
  assert.equal((await reopened.listPresets())[0].name, 'PRIVATE BOX NAME');
});
