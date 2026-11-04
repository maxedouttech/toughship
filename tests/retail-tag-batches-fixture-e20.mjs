import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStationPrinter} from '../lib/station-print.mjs';
import {printerFingerprint} from '../lib/station-print-core.mjs';
import {createRetailTagBatchStore} from '../lib/retail-tag-batches-store.mjs';
import {createRetailTagBatchesApi} from '../lib/retail-tag-batches-api.mjs';
import {tagProfileFingerprint,validateRetailTagBatchSnapshot,tagAttemptsDigest} from '../lib/retail-tag-batches.mjs';
const req=value=>({requestId:randomUUID(),...value}),info={name:'SYNTHETIC E20 Zebra',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'USB-SYNTHETIC',dpi:203,isZebra:true,model:'ZD421'};
export async function tagFixture({storage,store:providedStore,register:providedRegister,queue:providedQueue,actor:providedActor}={}){
 const store=providedStore||createMemoryStore(),register=providedRegister||await createRegisterStore({memory:true}),items=[2,3,1].map((quantity,i)=>({id:randomUUID(),name:'SYNTHETIC Item '+(i+1),barcode:'00000'+i,unitPriceCents:199+i*100,unitCostCents:17+i,category:'products',active:true,trackStock:true,stockQuantity:10+i,reorderPoint:0,quantity}));await register.saveCatalog(req({expectedRevision:0,items:items.map(({quantity,...row})=>row)}));const fingerprint=printerFingerprint(info);await store.update(data=>{data.shipping={printerName:info.name,dpi:203,widthInches:4,heightInches:6,verifiedAt:'2099-01-01',printerFingerprint:fingerprint,test:{id:randomUUID(),windowsJobId:1,printerFingerprint:fingerprint}};});let actor=providedActor||{kind:'staff',authenticated:true,staffId:randomUUID(),name:'SYNTHETIC Alex',role:'supervisor',signedInAt:1,authGeneration:'original'},spools=[],inventories=0,spoolHook;
 const session={retailTagRequestAssertNow:()=>true,managerUnlocked:true,managerLeaseId:'original-owner',managerCredentialEpoch:'original-epoch',counterPermissionCheckNow:()=>({kind:'owner',authenticated:true,name:'Store owner',role:'owner'}),inventoryEmployeeNow:()=>actor},security={requireManager(value){if(!value.managerUnlocked)throw Object.assign(Error('Owner access ended'),{name:'SecurityError',code:'manager_locked',status:401});},assertMutation(){},rateLimit(){}},queue=providedQueue||await createStationPrintStore({memory:true}),printer=createStationPrinter({store,queueStore:queue,nativePrinter:{listPrinters:async()=>{inventories++;return [info];},async printZpl(request,options){options.assertCurrent();spools.push({request,options});await spoolHook?.(spools.length);return {status:'queued',windowsJobId:spools.length};}}});await printer.ready;storage??=await createRetailTagBatchStore({memory:true});const api=createRetailTagBatchesApi({store,security,getRegisterStore:()=>register,retailTagBatchStore:storage,printer,now:()=>Date.UTC(2026,10,4)});
 async function call(route,payload){let status,value;await api.handle({method:payload===undefined?'GET':'POST'},{writeHead(code){status=code;},end(text){value=JSON.parse(text);}},new URL('http://synthetic/api/retail-tag-batches'+route),session,payload);return {status,...value};}
 async function edit(itemId,patch){const catalog=register.catalog({manager:true});return register.saveCatalog(req({expectedRevision:catalog.revision,items:catalog.items.map(row=>row.id===itemId?{...row,...patch}:row)}));}
 return {store,register,storage,queue,printer,session,api,call,items,spools,inventories:()=>inventories,edit,setSpoolHook:value=>{spoolHook=value;},setActor:value=>{actor=value;},getActor:()=>actor};
}
export async function preparedFixture(options){const f=await tagFixture(options),saved=await f.call('/profile',req({expectedRevision:null,labelSizeId:'3x2',includeBarcodes:true}));assert.equal(saved.status,200,JSON.stringify(saved));const input=req({profileRevision:saved.profile.revision,items:f.items.map(row=>({itemId:row.id,quantity:row.quantity}))}),prepared=await f.call('/prepare',input);assert.equal(prepared.status,200,JSON.stringify(prepared));return {...f,profile:saved.profile,batch:prepared.batch,prepareInput:input};}

const printRequest=(f,type='initial',extra={})=>req({expectedFingerprint:f.batch.fingerprint,type,reviewId:null,confirmed:true,stockLoaded:true,printerChecked:type!=='initial',...extra});
const goodCounts=(batch,values)=>batch.items.map((line,i)=>({lineId:line.id,quantity:values[i]}));
export {req,info,printRequest,goodCounts};
