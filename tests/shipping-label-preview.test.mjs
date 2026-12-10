import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {shippingLabelPreview} from '../lib/shipping-label-preview.mjs';
import {createBitmapCanvas,encodeMonochromePng} from '../lib/label-raster.mjs';
import {isReadOnlyBusinessRequest,continuityRequestEffects} from '../lib/business-route-effects.mjs';

const zpl=(value)=>({format:'ZPL',dpi:203,dataBase64:Buffer.from(value).toString('base64')});
const text=(line)=>zpl('^XA^PW812^LL1218^FO25,30^A0N,40,35^FD'+line+'^FS^BY2^FO24,100^BCN,90,Y,N,N^FD12345^FS^XZ');
const job=()=>({status:'purchased',source:'api',carrier:'ups',serviceName:'Ground',packageCount:2,
 shipment:{sender:{name:'Alex Example',address:{streetLines:['123 Oak St'],city:'Austin',state:'TX',postalCode:'78701',countryCode:'US'}},
 destination:{contact:{name:'Morgan Sample',phone:'SECRET-PHONE'},streetLines:['456 Main St'],city:'Albany',state:'NY',postalCode:'12207',countryCode:'US'}},
 packages:[{sequenceNumber:1,trackingNumber:'BOXONE'},{sequenceNumber:2,trackingNumber:'BOXTWO'}],
 labels:[{...text('Box two'),packageSequenceNumber:2,trackingNumber:'BOXTWO'},{...text('Box one'),packageSequenceNumber:1,trackingNumber:'BOXONE'}]});

test('preview uses the original per-box print file, without returning it or changing the shipment',async()=>{
 const j=job(),original=structuredClone(j);
 const a=await shippingLabelPreview(j,1),b=await shippingLabelPreview(j,2);
 assert.equal(a.kind,'purchased');assert.equal(b.kind,'purchased');assert.equal(a.tracking,'BOXONE');
 assert.notEqual(a.image,b.image);assert.equal(Buffer.from(a.image,'base64').readUInt32BE(16),384);
 assert.doesNotMatch(JSON.stringify(a),/SECRET-PHONE|dataBase64|\^XA/);assert.deepEqual(j,original);
 await assert.rejects(()=>shippingLabelPreview(j,3),{code:'LABEL_PREVIEW_BOX'});
});

test('PNG produces a reduced, marked image distinct from the original',async()=>{
 const bitmap=createBitmapCanvas(812,1218);bitmap.fillRect(20,30,450,90);
 const original=encodeMonochromePng({...bitmap,dpi:203});
 const j=job();j.labels[1]={format:'PNG',dpi:203,dataBase64:original.toString('base64'),trackingNumber:'BOXONE',packageSequenceNumber:1};
 const preview=await shippingLabelPreview(j,1);
 assert.equal(preview.kind,'purchased');assert.notEqual(preview.image,j.labels[1].dataBase64);assert.equal(Buffer.from(preview.image,'base64').readUInt32BE(16),384);
});

test('review and unsupported originals return honest shipment details',async()=>{
 const j=job();
 for(const file of [zpl('^XA^XGE:STORE.GRF,1,1^FS^FO0,50^A0N,32,32^FDVisible part^FS^XZ'),zpl('^XA^FO5,5^A@N,40,40,E:UNKNOWN.TTF^FDEdition^FS^XZ'),zpl('^XA^FO0,0^B4N,100^FDDATA^FS^XZ')]){
   j.labels[1]={...file,trackingNumber:'BOXONE',packageSequenceNumber:1};
   const p=await shippingLabelPreview(j,1);
   assert.equal(p.kind,'details');assert.equal(p.image,undefined);assert.ok(p.deliverTo.includes('Morgan Sample'));
 }
 j.labels=job().labels;
 for(const overlay of [{source:'website'},{kind:'untracked_postage'},{status:'void_requested'},{status:'voided'},{cancellation:{status:'pending'}}]){
   const p=await shippingLabelPreview({...j,...overlay},1);assert.equal(p.kind,'details');assert.equal(p.image,undefined);
 }
 const draft=await shippingLabelPreview({...j,status:'prepared'},2);
 assert.equal(draft.kind,'draft');assert.equal(draft.image,undefined);assert.equal(draft.returnTo[0],'Alex Example');
 j.labels[1].trackingNumber='WRONG';assert.equal((await shippingLabelPreview(j,1)).kind,'details');
});

test('preview reads do not create recovery snapshots and the shipped renderer has the recorded checksum',async()=>{
 const id='12345678-abcd-4def-abcd-0123456789ab';
 for(const route of ['/api/shipments/'+id+'/label-preview/2','/api/providers/easypost/test/preview/'+id]){
   assert.equal(isReadOnlyBusinessRequest('GET',route),true);assert.equal(continuityRequestEffects('GET',route).capture,false);
 }
 const base=new URL('../lib/label-preview-vendor/',import.meta.url);
 const info=JSON.parse(await readFile(new URL('SOURCE.json',base),'utf8'));
 assert.equal(createHash('sha256').update(await readFile(new URL(info.bundle,base))).digest('hex'),info.sha256);
});
