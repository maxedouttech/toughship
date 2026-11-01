import test from 'node:test';
import assert from 'node:assert/strict';
import {rankSettingsSearch} from '../dist/settings-search-core.mjs';

const records=[
 {id:'printer',title:'Zebra label printer',search:'Zebra label printer choose this PC printer check a test label print zd421 usb bluetooth dpi 4x6'},
 {id:'tax',title:'Register tax & payments',search:'Register tax payments set tax payment types receipt text sales exempt cash check till receipt footer price rate rates'},
 {id:'logo',title:'Receipt logo',search:'Receipt logo choose preview remove logo image picture jpg png branding'},
 {id:'messages',title:'Ready-made emails & receipt messages',search:'Ready made emails receipt messages preview wording footer greeting template'},
 {id:'boxes',title:'Saved box sizes & barcodes',search:'Saved box sizes barcodes save outside sizes box packaging dimensions measurements barcode'},
 {id:'staff',title:'Staff names, PINs & hours',search:'Staff names PINs hours time clock sign in password permissions employees'},
 {id:'mail',title:'Mailbox numbers & rental prices',search:'Mailbox numbers rental prices rent subscription lease renew receiving package'},
 {id:'devices',title:'Printers & equipment',search:'Printers equipment test this PC scanner label printer receipts cash drawer barcode zebra hardware scale weight usb connect'}
];
const ids=query=>rankSettingsSearch(records,query).map(row=>row.id);
test('plain questions find the same printer controls as a short keyword',()=>{assert.deepEqual(ids('How do I change my printer?'),ids('printer'));assert.equal(ids('could you please help me set up my zebra label printer')[0],'printer');});
test('familiar aliases and plural words find the existing named setting',()=>{assert.equal(ids('bar code')[0],'boxes');assert.equal(ids('sales tax')[0],'tax');assert.equal(ids('What is my sales tax rate?')[0],'tax');assert.equal(ids('employee pins')[0],'staff');assert.equal(ids('subscriptions')[0],'mail');assert.equal(ids('box sizes')[0],'boxes');assert.equal(ids('Connect my USB scale')[0],'devices');});
test('common receipt spelling errors and a single transposed letter remain useful',()=>{for(const query of ['receit logo','reciept logo','recipt logo','printre'])assert.equal(ids(query)[0],query==='printre'?'printer':'logo');assert.equal(ids('receip logo')[0],'logo');});
test('exact title and title matches rank above incidental keywords with stable ties',()=>{assert.equal(ids('receipt logo')[0],'logo');assert.equal(ids('printer')[0],'printer');assert.equal(ids('receipt')[0],'logo');assert.deepEqual(ids('printer'),ids('printer'));});
test('every meaningful query word must match and short or numeric noise does not guess',()=>{for(const query of ['printer brokenzzzz','tx','1234','000000','mailbox purpleunicorn','zzzz-no-matching-settings'])assert.deepEqual(ids(query),[]);});
test('empty questions and invalid catalogs do not show every available setting',()=>{for(const query of ['',null,undefined,'How do I change my settings?'])assert.deepEqual(ids(query),[]);assert.deepEqual(rankSettingsSearch(null,'printer'),[]);});
test('search is read-only and returns original permitted records without inventing destinations',()=>{const snapshot=JSON.stringify(records),allowed=records.filter(row=>row.id!=='staff');assert.deepEqual(rankSettingsSearch(allowed,'employee pin'),[]);assert.equal(rankSettingsSearch(records,'receipt logo')[0],records[2]);assert.equal(JSON.stringify(records),snapshot);});
