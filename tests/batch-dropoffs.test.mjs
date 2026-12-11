import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupBatchDropoffs,prepareBatchDropoffs,receiveBatchDropoffs,renderConsolidatedDropoffReceiptHtml,
} from '../dist/batch-dropoff-core.mjs';
import {RECEIPT_PAPER_OPTIONS,receiptPaperFormat} from '../dist/receipt-paper.mjs';
import {createOperationsStore} from '../lib/operations.mjs';

const items=[
  {carrier:'ups',trackingNumber:'1Z999AA10123456784'},
  {carrier:'fedex',trackingNumber:'123456789012'},
];
const details={staff:'Clerk',customerName:' Customer ',note:' Original note '};
async function fixture(){
  const store=await createOperationsStore({memory:true});
  const groups=prepareBatchDropoffs(items,details),calls=[],saved=[];
  const api=async(path,payload,method='POST')=>{
    calls.push({path,payload:structuredClone(payload),method});
    if(method==='GET')return {record:store.returnRequest(path.split('/').at(-1))};
    return {record:await store.saveReturn(payload)};
  };
  const run=(send=api,current=()=>true)=>receiveBatchDropoffs(groups,{api:send,current,onSaved:group=>saved.push(group.record.carrier)});
  return {store,groups,calls,saved,api,run};
}

test('a partial batch retry checks the original key, resends only the missing carrier and refreshes each saved group',async()=>{
  const {store,groups,calls,saved,api,run}=await fixture();
  const original=structuredClone(groups[1].request);
  await assert.rejects(run(async(path,payload)=>{
    if(payload.carrier==='fedex')throw Object.assign(Error('before write'),{status:503});
    return api(path,payload);
  }),/before write/);
  assert.deepEqual(groups.map(g=>g.status),['saved','unknown']);
  assert.deepEqual(saved,['ups']);
  assert.equal(store.read().intakes.length,1);
  await run();
  assert.deepEqual(calls.map(c=>c.method),['POST','GET','POST']);
  assert.equal(calls[1].path,'/api/operations/returns/requests/'+original.requestKey);
  assert.deepEqual(calls[2].payload,original);
  assert.deepEqual(saved,['ups','fedex']);
  assert.equal(store.read().intakes.length,2);
  assert.equal(store.read().audit.length,2);
});

test('a lost reply after commit only reads the saved group, even after a failed lookup',async()=>{
  const {store,groups,calls,saved,api,run}=await fixture();
  await assert.rejects(run(async(path,payload)=>{
    const result=await api(path,payload);
    if(payload.carrier==='fedex')throw Error('reply dropped');
    return result;
  }),/reply dropped/);
  await assert.rejects(run(async()=>{throw Object.assign(Error('locked'),{status:401});}),/locked/);
  await assert.rejects(run(async()=>({})),/Could not check/);
  assert.deepEqual(groups.map(g=>g.status),['saved','unknown']);
  await run();
  assert.deepEqual(calls.map(c=>c.method),['POST','POST','GET']);
  assert.deepEqual(saved,['ups','fedex']);
  assert.deepEqual(groups.map(g=>g.record.id),store.read().intakes.map(i=>i.id));
  assert.equal(store.read().audit.length,2);
});

test('a rejected carrier stays separate from a confirmed group and can be retried without changing either request',async()=>{
  const {groups,saved,api,run}=await fixture();
  const before=structuredClone(groups.map(g=>g.request));
  await assert.rejects(run(async(path,payload)=>{
    if(payload.carrier==='fedex')throw Object.assign(Error('recovery'),{status:409});
    return api(path,payload);
  }),/recovery/);
  assert.deepEqual(groups.map(g=>g.status),['saved','rejected']);
  await run();
  assert.deepEqual(saved,['ups','fedex']);
  assert.deepEqual(groups.map(g=>g.request),before);
});

test('a locked register stops after the first in-flight carrier and can reconcile the suspended snapshot',async()=>{
  const {store,groups,saved,calls,api,run}=await fixture();
  let active=true,snapshot;
  await run(async(path,payload)=>{
    const result=await api(path,payload);
    active=false;
    snapshot=structuredClone(groups);
    return result;
  },()=>active);
  assert.deepEqual(snapshot.map(g=>g.status),['unknown','ready']);
  assert.deepEqual(saved,[]);
  assert.equal(store.read().intakes.length,1);
  await receiveBatchDropoffs(snapshot,{api,current:()=>true,onSaved:group=>saved.push(group.record.carrier)});
  assert.deepEqual(calls.map(c=>c.method),['POST','GET','POST']);
  assert.deepEqual(saved,['ups','fedex']);
  assert.equal(store.read().audit.length,2);
});

test('the same validation accepts 20 of one carrier plus five others and rejects a 21st or 26th scan',()=>{
  const fedex=Array.from({length:20},(_,i)=>({carrier:'fedex',trackingNumber:String(123456789012+i)}));
  const ups=Array.from({length:5},(_,i)=>({carrier:'ups',trackingNumber:'1Z999AA1012345678'+i}));
  assert.throws(()=>groupBatchDropoffs([...fedex,{carrier:'fedex',trackingNumber:'999999999999'}]),/20 FedEx.*start another/);
  assert.deepEqual(groupBatchDropoffs([...ups,...fedex]).map(g=>g.packageCount),[5,20]);
  assert.throws(()=>groupBatchDropoffs([...ups,...fedex,{carrier:'dhl',trackingNumber:'1234567890'}]),/25 boxes/);
});

test('all four receipt sizes retain saved times on reprint and distinguish carriers received at different times',()=>{
  const noon=Date.UTC(2026,11,11,20),later=noon+240000;
  const records=groupBatchDropoffs(items).map((g,i)=>({...g,createdAt:noon+i*60000}));
  for(const [paper] of RECEIPT_PAPER_OPTIONS){
    const {size,margin,width}=receiptPaperFormat(paper);
    const render=receivedAt=>renderConsolidatedDropoffReceiptHtml({paper,records,receivedAt});
    const receipt=render(noon);
    assert.equal(receipt,render(later));
    assert.ok(receipt.includes(`@page{size:${size};margin:${margin}}`));
    if(width)assert.ok(receipt.includes('width:'+width+';'));
    for(const record of records)assert.ok(receipt.includes(new Date(record.createdAt).toLocaleString()));
    assert.equal(receipt.match(/Received:<\/strong>/g).length,2);
    const same=renderConsolidatedDropoffReceiptHtml({paper,records:records.map(g=>({...g,createdAt:noon}))});
    assert.equal(same.match(/Received:<\/strong>/g).length,1);
  }
});
