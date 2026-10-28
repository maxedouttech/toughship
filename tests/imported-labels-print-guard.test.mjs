import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createImportedLabelsStore} from '../lib/imported-labels-store.mjs';
import {createImportedLabelsApi} from '../lib/imported-labels-api.mjs';
import {printZpl} from '../lib/printer.mjs';
import {importedLabelInput} from './imported-labels-fixtures.mjs';
async function fixture({action='none',pages=1,atInventory=1}={}){
 const store=createMemoryStore();await store.update(data=>{data.shipping={printerName:'ISOLATED Zebra',dpi:203,widthInches:4,heightInches:6,verifiedAt:1};});
 const records=await createImportedLabelsStore({memory:true});let inventory=0,spools=0;
 const session={counterActor:{kind:'staff',authenticated:true,name:'ISOLATED STAFF'},counterPermissionCheck(){if(this.expired)throw Object.assign(Error('Sign in again'),{status:401});return this.counterActor;},counterPermissionCheckNow(){if(this.expired)throw Object.assign(Error('Sign in again'),{status:401});return this.counterActor;}};
 const printer={listPrinters:async()=>[{name:'ISOLATED Zebra',isZebra:true,model:'ZD421',driverName:'ZD421 ZPL',dpi:203}],printZpl:(input,options)=>printZpl(input,{...options,runner:async({operation})=>{
  if(operation==='list'){
   inventory++;
   if(inventory===atInventory){if(action==='expiry')session.expired=true;if(action==='restore')await store.update(s=>{s.maintenanceRestorePending={id:randomUUID()};});if(action==='hold')await store.update(s=>{s.shippingHold={id:randomUUID()};});if(action==='config')await store.update(s=>{s.shipping.dpi=300;});}
   const dpi=action==='driver_dpi'&&inventory===atInventory?300:203;return JSON.stringify([{name:'ISOLATED Zebra',driverName:`ZDesigner ZD421 ZPL ${dpi} dpi`,horizontalResolution:dpi,verticalResolution:dpi}]);
  }
  spools++;return JSON.stringify({success:true,started:true,jobId:200+spools});
 }})};
 const api=createImportedLabelsApi({store,security:{assertMutation(){},rateLimit(){}},importedLabelsStore:records,printer});
 const call=async(route,payload)=>{let status,body;try{await api.handle({method:payload===undefined?'GET':'POST'},{writeHead(value){status=value;},end(value){body=JSON.parse(value);}},new URL('http://127.0.0.1/api/imported-labels'+route),session,payload);return {status,body};}catch(error){if(error.status)return {status:error.status,body:{error:error.message}};throw error;}};
 const uploaded=await call('',{requestId:randomUUID(),...importedLabelInput({pages})});assert.equal(uploaded.status,200);
 return {store,records,session,call,id:uploaded.body.id,spools:()=>spools,inventory:()=>inventory};
}
for(const action of ['expiry','restore','hold','config','driver_dpi'])test(`imported original: final ${action} race blocks before spool and survives identical retry`,async()=>{
 const f=await fixture({action}),payload={requestId:randomUUID(),confirmed:true};await f.call('/'+f.id+'/print',payload);assert.equal(f.inventory(),1);assert.equal(f.spools(),0);const saved=f.records.get(f.id);assert.equal(saved.attempts.length,1);assert.equal(saved.attempts[0].status,'failed');assert.equal(saved.attempts[0].pages[0].status,'failed');assert.equal(saved.attempts[0].pages[0].windowsJobId,null);f.session.expired=false;await f.call('/'+f.id+'/print',payload);assert.equal(f.spools(),0);assert.equal(f.records.get(f.id).attempts.length,1);
});
test('imported multi-page group preserves accepted first page and blocks expired second page without replaying either',async()=>{
 const f=await fixture({action:'expiry',pages:2,atInventory:2}),payload={requestId:randomUUID(),confirmed:true};const response=await f.call('/'+f.id+'/print',payload);assert.equal(response.status,401);assert.ok(!JSON.stringify(response).includes('bitmapBase64'));assert.equal(f.spools(),1);const saved=f.records.get(f.id).attempts[0];assert.equal(saved.status,'unknown');assert.deepEqual(saved.pages.map(page=>page.status),['queued','failed']);assert.equal(saved.pages[0].windowsJobId,201);f.session.expired=false;await f.call('/'+f.id+'/print',payload);assert.equal(f.spools(),1);assert.equal(f.records.get(f.id).attempts.length,1);
});
test('unchanged final inventory prints each saved original page once and saved retry never prints again',async()=>{
 const f=await fixture({pages:2}),payload={requestId:randomUUID(),confirmed:true},one=await f.call('/'+f.id+'/print',payload);assert.equal(one.status,200);assert.equal(one.body.status,'queued');assert.equal(f.spools(),2);assert.equal(f.inventory(),2);await f.call('/'+f.id+'/print',payload);assert.equal(f.spools(),2);assert.equal(f.records.get(f.id).attempts.length,1);
});
