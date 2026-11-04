import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFinancialReader,createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {initialRegisterState} from '../lib/register.mjs';
import {allCatalogItems} from '../lib/catalog-lifecycle.mjs';
const req=patch=>({requestId:randomUUID(),...patch}),flat=async iter=>{const rows=[];for await(const page of iter)rows.push(...page);return rows;};
test('explicit timestamp and ID indexes preserve legacy ties while supporting deterministic report ties',async()=>{
 const state=initialRegisterState(),ids=['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];for(const [i,id]of ids.entries()){state.cashMovements[id]={id,createdAt:i===2?7:5};state.stockAdjustments[id]={id,at:i===2?7:5};}const reader=createLegacyFinancialReader({state});
 assert.deepEqual((await flat(reader.scan('cashMovements',{order:'createdAt:asc'}))).map(row=>row.id),[ids[0],ids[1],ids[2]]);
 assert.deepEqual((await flat(reader.scan('cashMovements',{order:'createdAt:desc,id:asc',pageSize:1}))).map(row=>row.id),[ids[2],ids[1],ids[0]]);
 assert.deepEqual((await flat(reader.scan('stockAdjustments',{order:'at:desc,id:asc'}))).map(row=>row.id),[ids[2],ids[1],ids[0]]);
 assert.deepEqual((await flat(reader.scan('stockAdjustments',{order:'at:asc,id:asc'}))).map(row=>row.id),[ids[1],ids[0],ids[2]]);
});
test('ordered source violations are refused rather than re-sorting a cold source in memory',async()=>{
 const a={id:'00000000-0000-4000-8000-000000000002',createdAt:5},b={id:'00000000-0000-4000-8000-000000000001',createdAt:5},reader=createFinancialReader({head:{sequence:0,hash:''},source:{has:()=>true,get:()=>null,working:()=>({settings:{},catalog:{}}),async *scan(){},async *scanOrdered(){yield a;yield b;}}});
 await assert.rejects(flat(reader.scan('cashMovements',{order:'createdAt:asc,id:asc'})),{code:'REGISTER_READER_INDEX_INVALID'});
 await assert.rejects(flat(reader.scan('cashMovements',{order:'name:asc'})),{code:'REGISTER_READER_PAGE'});
});
test('current and actually retired catalog pages match the old view without a retired-body collection',async()=>{
 const register=await createRegisterStore({memory:true}),items=['Zulu','Alpha','Alpha'].map((name,index)=>({id:randomUUID(),name:'SYNTHETIC '+name,barcode:'SYNTHETIC-'+index,category:'products',unitPriceCents:299,active:false,trackStock:true,stockQuantity:0,reorderPoint:0}));await register.saveCatalog(req({expectedRevision:0,items}));let catalog=register.catalog({manager:true});await register.retireInventoryItem(req({itemId:items[0].id,expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,confirmed:true,reason:'SYNTHETIC retired item'}),{catalogAuthorizationCheckNow(){},catalogRetirementCheckNow:()=>true});
 const reader=await register.financialSnapshot(),old=allCatalogItems(register.read()),sorted=[...old].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));assert.deepEqual(await flat(reader.catalogItems({pageSize:1})),old);assert.deepEqual(await flat(reader.catalogItems({order:'name:asc,id:asc',pageSize:1})),sorted);assert.deepEqual(await reader.catalogItem(items[0].id),old.find(row=>row.id===items[0].id));assert.equal(await reader.catalogItem(randomUUID()),null);const copy=await reader.catalogItem(items[0].id);copy.name='changed';assert.notEqual((await reader.catalogItem(items[0].id)).name,'changed');assert.equal(register.read().catalog.items.length,2);
});
test('catalog pages require an explicit ref index, reject misbinding and fence delayed private reads',async()=>{
 const id=randomUUID(),item={id,name:'SYNTHETIC original'},working=()=>({settings:{},catalog:{items:[item]}}),source={has:()=>false,get:()=>null,working,async *scan(){}};const missing=createFinancialReader({head:{sequence:0,hash:''},source});await assert.rejects(flat(missing.catalogItems()),{code:'REGISTER_READER_INDEX_REQUIRED'});
 const wrong=createFinancialReader({head:{sequence:0,hash:''},source:{...source,async *catalogRefs(){yield {id,source:'retired'};}}});await assert.rejects(flat(wrong.catalogItems()),{code:'REGISTER_READER_INDEX_INVALID'});
 let allowed=true,release;const held=new Promise(resolve=>release=resolve),reader=createFinancialReader({head:{sequence:0,hash:''},authorizeNow:()=>allowed,source:{...source,async working(){await held;return working();},async *catalogRefs(){yield {id,source:'working'};}}}),pending=flat(reader.catalogItems());allowed=false;release();await assert.rejects(pending,{code:'REGISTER_READER_ACCESS_CHANGED'});
});
test('item pages honor independent byte and row caps and never accept async filters',async()=>{
 const state=initialRegisterState();state.catalog.items=[{id:randomUUID(),name:'SYNTHETIC one'},{id:randomUUID(),name:'SYNTHETIC two'}];const reader=createLegacyFinancialReader({state});assert.deepEqual((await flat(reader.catalogItems({pageSize:1,predicate:row=>{row.name='changed';return true;}}))).map(row=>row.name),state.catalog.items.map(row=>row.name));await assert.rejects(flat(reader.catalogItems({pageBytes:10})),{code:'REGISTER_READER_RECORD_TOO_LARGE'});await assert.rejects(flat(reader.catalogItems({pageSize:501})),{code:'REGISTER_READER_PAGE'});await assert.rejects(flat(reader.catalogItems({predicate:async()=>true})),{code:'REGISTER_READER_PREDICATE'});
});
test('historical item references use the exact latest original line and require their own supported index',async()=>{
 const state=initialRegisterState(),id=randomUUID(),saleIds=['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001'];for(const saleId of saleIds)state.sales[saleId]={id:saleId,createdAt:9,lines:[{id:randomUUID(),itemId:id,name:'SYNTHETIC '+saleId,category:'products'}]};const reader=createLegacyFinancialReader({state}),original=state.sales[saleIds[0]];assert.deepEqual(await reader.historicalItem(id),{id,name:original.lines[0].name,category:'products',active:false,trackStock:false,historicalOnly:true,at:9,saleId:original.id});assert.equal(await reader.historicalItem(randomUUID()),null);
 const source={has:()=>true,get:()=>null,working:()=>({settings:{},catalog:{items:[]}}),async *scan(){}};await assert.rejects(createFinancialReader({head:{sequence:0,hash:''},source}).historicalItem(id),{code:'REGISTER_READER_INDEX_REQUIRED'});await assert.rejects(createFinancialReader({head:{sequence:0,hash:''},source:{...source,historicalItemRef:()=>({saleId:original.id,lineId:original.lines[0].id})}}).historicalItem(id),{code:'REGISTER_READER_INDEX_INVALID'});
});
