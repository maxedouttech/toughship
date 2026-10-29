import test from 'node:test';
import assert from 'node:assert/strict';
import {RETAIL_LABEL_SIZES,RETAIL_LABEL_MAX_QUANTITY,createRetailLabelZpl,createHandlingLabelZpl,zplFieldText} from '../lib/counter-utilities.mjs';
import {validateZpl} from '../lib/printer.mjs';

const input=barcode=>({presetId:'custom',title:'STORE ITEM',note:'Saved product',barcode});
const decode=result=>Buffer.from(result.zplBase64,'base64').toString('ascii');

test('every retail size generates one bounded format at both supported resolutions without changing shipping templates',()=>{
  for(const dpi of [203,300])for(const size of RETAIL_LABEL_SIZES){const result=createRetailLabelZpl(input('000123456789'),{dpi,labelSizeId:size.id,productName:'Saved product'}),zpl=decode(result);validateZpl(result.zplBase64);assert.equal(result.widthInches,size.widthInches);assert.equal(result.heightInches,size.heightInches);assert.equal(result.dpi,dpi);assert.equal(result.labelSizeId,size.id);assert.equal(result.label.barcode,'000123456789');assert.equal(result.retailLabel,true);assert.ok(zpl.includes(`^PW${Math.round(size.widthInches*dpi)}\n^LL${Math.round(size.heightInches*dpi)}`));assert.equal((zpl.match(/\^XA/g)||[]).length,1);assert.equal((zpl.match(/\^XZ/g)||[]).length,1);assert.ok(zpl.includes('^PQ1'));assert.equal(zpl.includes('HANDLING LABEL'),false);const handling=createHandlingLabelZpl({presetId:'fragile'},{dpi});assert.equal(handling.widthInches,4);assert.equal(handling.heightInches,6);}
});

test('retail Code128 geometry reserves ten-module quiet zones and a minimum readable module width at203 and300DPI',()=>{
  for(const dpi of [203,300])for(const barcode of ['000123456789','0012345678901','ABC_123-xy.5']){const r=createRetailLabelZpl(input(barcode),{dpi,labelSizeId:'2x1',productName:'A product'}),b=r.barcodeLayout,width=Math.round(2*dpi);assert.equal(b.moduleDots,dpi===203?2:3);assert.equal(b.quietZoneDots,10*b.moduleDots);assert.ok(b.leftDots>=b.quietZoneDots+b.outerMarginDots);assert.ok(width-b.leftDots-b.barWidthDots>=b.quietZoneDots+b.outerMarginDots);assert.equal(b.totalWidthDots,b.barWidthDots+2*b.quietZoneDots);assert.equal(r.label.barcode,barcode);assert.ok(decode(r).includes(`^BY${b.moduleDots},3,`));assert.ok(decode(r).includes('^BCN,'));assert.ok(decode(r).includes(',N,N,N,N^FH_'));}
});

test('numeric pairs and an odd final digit use explicit lossless Code128 subsets without UCC padding or truncation',()=>{
  for(const [barcode,subset,encoded,symbols]of [['000123456789','C','>;000123456789',6],['0001234567890','C/B','>;000123456789>60',8],['A_0-B.2','B','>:A_0-B.2',7],['5','B','>:5',1]]){const r=createRetailLabelZpl(input(barcode),{labelSizeId:'2x1',productName:'A product'}),b=r.barcodeLayout;assert.equal(b.subset,subset);assert.equal(b.barWidthDots,(11*(symbols+2)+13)*2);assert.equal(r.label.barcode,barcode);assert.ok(decode(r).includes(zplFieldText(encoded)));assert.ok(decode(r).includes(zplFieldText(barcode)));assert.equal(decode(r).includes(',N,N,N,U'),false);assert.equal(decode(r).includes(',N,N,N,D'),false);}
});

test('a barcode that cannot fit is refused rather than clipped or compressed below the safe module size',()=>{
  for(const dpi of [203,300]){const barcode='A'.repeat(24),original=input(barcode);for(const labelSizeId of ['2x1','2.25x1.25','3x2'])assert.throws(()=>createRetailLabelZpl(original,{dpi,labelSizeId,productName:'Saved product'}),error=>error.code==='UTILITY_BARCODE_TOO_WIDE'&&error.message.includes('larger label'));const wide=createRetailLabelZpl(original,{dpi,labelSizeId:'4x6',productName:'Saved product'});assert.equal(wide.label.barcode,barcode);assert.equal(wide.barcodeLayout.moduleDots,dpi===203?2:3);assert.equal(original.barcode,barcode);}
});

test('retail text stays escaped, full saved names wrap and unsupported size or barcode commands fail closed',()=>{
  for(const dpi of [203,300]){const productName='W'.repeat(100),r=createRetailLabelZpl(input('00012345'),{dpi,labelSizeId:'2x1',productName});assert.equal(r.productName,productName);const fields=[...decode(r).matchAll(/\^A0N,\d+,\d+\^FH_\^FD([^\^]+)\^FS/g)].map(value=>value[1]);const printed=fields.map(value=>value.replace(/_([A-F0-9]{2})/g,(_m,byte)=>String.fromCharCode(parseInt(byte,16)))).join('');assert.equal(printed,productName);const safe=createRetailLabelZpl(input('SAFE-1'),{dpi,labelSizeId:'2x1',productName:'^PQ9 ~JR _ careful'});assert.ok(decode(safe).includes('_5E_50_51_39'));assert.equal(decode(safe).includes('~JR'),false);assert.equal((decode(safe).match(/\^PQ/g)||[]).length,1);}
  for(const labelSizeId of ['',null,'1x1',{},4])assert.throws(()=>createRetailLabelZpl(input('000123'),{labelSizeId,productName:'Product'}),error=>error.code==='UTILITY_RETAIL_SIZE_INVALID');
  assert.throws(()=>createRetailLabelZpl(input('ABC>7'),{labelSizeId:'2x1',productName:'Product'}));assert.throws(()=>createRetailLabelZpl(input(''),{labelSizeId:'2x1',productName:'Product'}));assert.throws(()=>createRetailLabelZpl(input('000123'),{dpi:600,productName:'Product'}));
});

test('retail quantities change only the one bounded copy command while preserving the complete exact barcode format',()=>{
  assert.equal(RETAIL_LABEL_MAX_QUANTITY,100);for(const dpi of [203,300])for(const size of RETAIL_LABEL_SIZES){const one=createRetailLabelZpl(input('0001234567890'),{dpi,labelSizeId:size.id,productName:'Full exact saved name'});for(const quantity of [1,2,25,100]){const batch=createRetailLabelZpl(input('0001234567890'),{dpi,labelSizeId:size.id,productName:'Full exact saved name',quantity});assert.equal(batch.quantity,quantity);assert.equal(batch.label.barcode,'0001234567890');assert.equal(decode(batch).replace(`^PQ${quantity}\n`,'^PQ1\n'),decode(one));assert.equal((decode(batch).match(/\^PQ/g)||[]).length,1);validateZpl(batch.zplBase64,{retailQuantity:quantity});}}
  for(const quantity of [0,-1,101,1.5,'1',null,NaN,Infinity,{},[]])assert.throws(()=>createRetailLabelZpl(input('00123'),{productName:'Product',quantity}),error=>error.code==='UTILITY_RETAIL_QUANTITY_INVALID');
});
