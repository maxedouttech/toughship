import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePastedAddress,pastedAddressFields,savedSenderFields} from '../dist/address-paste-core.mjs';

const business={name:'Sample Sender',phone:'209.555.0191',company:'Sample Shop',email:'sample@example.test'};
for(const address of ['150 Test Lane, Suite 12, Modesto, CA 95354, United States',
  '150 Test Lane\nSuite 12\nModesto, CA 95354', '150 Test Lane, Suite 12, Modesto CA 95354, United States']) {
  test('uses the saved return address independently of the company and phone format '+JSON.stringify(address),()=>{
    const fields=savedSenderFields({...business,address});
    assert.equal(fields.name,business.name);
    assert.equal(fields.phone,'209-555-0191');
    assert.deepEqual([fields.street,fields.unit,fields.city,fields.state,fields.postalCode],
      ['150 Test Lane','Suite 12','Modesto','CA','95354']);
  });
}
test('ambiguous or non-US saved addresses require fresh entry without losing the contact',()=>{
  for(const address of ['Other Person, 150 Test Lane, Modesto CA 95354','150 Test Lane, Toronto ON M5V 3L9, Canada',
    '150 Test Lane, Modesto CA 95354, 102 Other Street, Albany NY 12202','']) {
    assert.deepEqual(savedSenderFields({...business,address}),{name:business.name,phone:'209-555-0191',
      street:'',unit:'',city:'',state:'',postalCode:''});
  }
});
test('paste parses one US address and explicit contact lines without network or guesses',()=>{const p=parsePastedAddress('Marta García\nExample Shop\n123 Main Street\nApt 4B\nModesto, CA 95354-1234\nPhone: (209) 555-0199\nEmail: marta@example.test\nUSA');assert.equal(p.contact.name,'Marta García');assert.equal(p.contact.company,'Example Shop');assert.equal(p.contact.phone,'(209) 555-0199');assert.deepEqual(p.address,{city:'Modesto',state:'CA',postalCode:'95354-1234',countryCode:'US',streetLines:['123 Main Street','Apt 4B']});assert.deepEqual(p.missing,[]);});
test('Canadian recipient and optional PO Box retain their exact destination',()=>{const p=parsePastedAddress('Jo Example\nPO Box 234\nToronto ON M5V3L9\n4165550199\nCanada');assert.equal(p.address.countryCode,'CA');assert.equal(p.address.postalCode,'M5V 3L9');assert.equal(p.address.streetLines[0],'PO Box 234');assert.throws(()=>parsePastedAddress('Jo Example\nPO Box 234\nToronto ON M5V3L9\nCanada',{sender:true}),/return address/);});
test('address-only paste keeps deliberately entered person but clears old apartment',()=>{const p=parsePastedAddress('123 Main Street\nModesto CA 95354'),f=pastedAddressFields(p,{name:'Current person',phone:'2095550199',unit:'Apt 99'});assert.equal(f.name,'Current person');assert.equal(f.phone,'2095550199');assert.equal(f.unit,'');assert.deepEqual(p.missing,['name','phone']);});
test('a different pasted person does not inherit the previous phone, company or email',()=>{const f=pastedAddressFields(parsePastedAddress('Different Person\n123 Main Street\nModesto CA 95354'),{name:'Old Person',phone:'2095550100',company:'Old company',email:'old@example.test'});assert.equal(f.phone,'');assert.equal(f.company,'');assert.equal(f.email,'');});
test('a named paste never assumes that matching names belong to the same household',()=>{const f=pastedAddressFields(parsePastedAddress('Alex Smith\n900 New Street\nSeattle WA 98101'),{name:'Alex Smith',phone:'2095550100',company:'Old company',email:'old@example.test'});assert.equal(f.name,'Alex Smith');assert.equal(f.phone,'');assert.equal(f.company,'');assert.equal(f.email,'');});
test('a sender company line requires an explicit correction rather than silently dropping it',()=>assert.throws(()=>parsePastedAddress('A Person\nA Company\n123 Main Street\nModesto CA 95354',{sender:true}),/one name field/));
test('ZIP+4 and dotted phone normalize only their explicit syntax',()=>{const p=parsePastedAddress('Example Person\n234 Main St\nModesto CA 953541234\n209.555.0100');assert.equal(p.address.postalCode,'95354-1234');assert.equal(p.contact.phone,'209-555-0100');});
for(const [name,raw]of [['two addresses','A Person\n12 Main St\nModesto CA 95354\n90 Other St\nNew York NY 10001'],['ambiguous second street','A Person\n12 Main St\n90 Other St\nModesto CA 95354'],['country mismatch','A Person\n12 Main St\nModesto CA 95354\nCanada'],['two phones','A Person\n12 Main St\nModesto CA 95354\n2095550100\n2095550199'],['invalid state','A Person\n12 Main St\nModesto ZZ 95354'],['unsupported locality','A Person\n12 Main St\nLondon SW1A 1AA'],['control characters','A Person\n12 Main St\nModesto CA 95354\u0000'],['bidi ambiguity','A Person\n12 Main\u202e St\nModesto CA 95354']])test('paste refuses '+name,()=>assert.throws(()=>parsePastedAddress(raw)));
