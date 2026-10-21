import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createBrowserHelper,normalizeHelperShipment} from '../lib/browser-helper.mjs';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';

const session={id:'multi-helper-session'},other={id:'other-multi-session'};
const first={weightLb:'2',weightOz:'4',length:'12',width:'8',height:'6',declaredValue:'50.00'};
const second={weightLb:'7',weightOz:'11.5',length:'21.25',width:'13',height:'9.5',declaredValue:'600.00'};
const shipment={origin:'95354',destination:'10001',country:'US',...first,shipDate:'2026-10-21',addressType:'residential',packaging:'own',destinationStreet:'123 Example Street',destinationCity:'New York',destinationState:'NY',packages:[first,second]};
const candidate=(baseAmountUSD='12.34',serviceName='USPS Ground Advantage')=>({serviceName,baseAmountUSD,evidenceText:`${serviceName} Final total USD ${baseAmountUSD}`});
function create(count=2,options){const helper=createBrowserHelper(options);const boxes=Array.from({length:count},(_,index)=>index===0?first:{...second,weightLb:String(index+2)});const prepared=helper.setPackage(session,{shipment:{...shipment,packages:boxes}});return {helper,prepared};}
function captureBox(helper,prepared,sequenceNumber,amount='12.34',serviceName='USPS Ground Advantage',carrier='usps'){
  const hosts={usps:'cns.usps.com',fedex:'www.fedex.com',ups:'www.ups.com',dhl:'mydhl.express.dhl'};
  return helper.capture(session,{snapshotId:prepared.snapshotId,carrier,pageUrl:`https://${hosts[carrier]}/quote?account=private#secret`,scope:'box',packageSequenceNumber:sequenceNumber,candidates:[candidate(amount,serviceName)]}).capture;
}
function reviewBox(helper,prepared,sequenceNumber,amount='12.34',serviceName='USPS Ground Advantage',pricingBasis='account',carrier='usps'){
  const capture=captureBox(helper,prepared,sequenceNumber,amount,serviceName,carrier);
  const request={snapshotId:prepared.snapshotId,captureId:capture.id,candidateIndex:0,confirmed:true,pricingBasis};
  return {capture,request,result:helper.accept(session,request)};
}
const acceptGroup=(helper,prepared,group)=>helper.accept(session,{snapshotId:prepared.snapshotId,groupId:group.id,confirmedAllBoxes:true});

test('helper snapshot retains unequal boxes and strips all per-box private and unsupported fields',()=>{
  const raw={...shipment,password:'private-password',contact:{email:'private-email'},ticketNumber:'private-ticket',packages:[{...first,password:'private-box-one',name:'private-name'}, {...second,recipient:{email:'private-box-two'},ticketNumber:'private-ticket-two',country:'private-country'}]};
  const result=normalizeHelperShipment(raw);assert.deepEqual(result.packages,[first,second]);assert.equal(JSON.stringify(result).includes('private'),false);
  const helper=createBrowserHelper(),prepared=helper.setPackage(session,{shipment:raw});assert.equal(prepared.packageCount,2);assert.equal(prepared.shipment.packages[1].weightOz,'11.5');assert.equal(prepared.shipment.packages[1].length,'21.25');
  prepared.shipment.packages[1].length='1';assert.equal(helper.getPackage(session).shipment.packages[1].length,'21.25');
  assert.equal(helper.setPackage(session,{shipment:{...raw,password:'different'}}).snapshotId,prepared.snapshotId,'Ignored credentials must not affect the prepared snapshot');
});

test('helper validates each box, strict bounds, count and consistency with legacy first-box fields',()=>{
  for(const packages of [null,{},[],Array(21).fill(first),[first,null],[first,{}],[first,{...second,weightOz:'16'}],[first,{...second,weightLb:'1e3'}],[first,{...second,weightLb:'10001'}],[first,{...second,height:'0'}],[first,{...second,declaredValue:'100000.01'}]])assert.throws(()=>normalizeHelperShipment({...shipment,packages}),{code:'INVALID_HELPER_PACKAGE'});
  assert.throws(()=>normalizeHelperShipment({...shipment,weightLb:'9'}),{code:'INVALID_HELPER_PACKAGE'});
  assert.throws(()=>normalizeHelperShipment({...shipment,packages:[first,{...second,height:'<script>'}]}),{code:'INVALID_HELPER_DATA'});
  const equivalent=normalizeHelperShipment({...shipment,weightLb:'02.0',declaredValue:'50'});assert.equal(equivalent.weightLb,'2');
  const single=normalizeHelperShipment({...shipment,packages:[first]});assert.equal(single.packages,undefined);assert.equal(createBrowserHelper().setPackage(session,{shipment:single}).packageCount,1);
});

test('a group capture requires explicit scope and exact all-box coverage for every candidate',()=>{
  const {helper,prepared}=create(),base={snapshotId:prepared.snapshotId,carrier:'usps',pageUrl:'https://cns.usps.com/quote',candidates:[candidate()]};
  assert.throws(()=>helper.capture(session,base),{code:'HELPER_SCOPE_REQUIRED'});
  for(const packageSequenceNumber of [undefined,0,3,1.5,'1'])assert.throws(()=>helper.capture(session,{...base,scope:'box',packageSequenceNumber}),{code:'HELPER_BOX_REQUIRED'});
  for(const coverage of [undefined,{}, {packageCount:1,matchedSequenceNumbers:[1]}, {packageCount:2,matchedSequenceNumbers:[1]}, {packageCount:2,matchedSequenceNumbers:[1,1]}, {packageCount:2,matchedSequenceNumbers:[1,3]}])assert.throws(()=>helper.capture(session,{...base,scope:'shipment',coverage}),{code:'HELPER_COVERAGE_REQUIRED'});
  const covered={...base,scope:'shipment',coverage:{packageCount:2,matchedSequenceNumbers:[1,2]}};
  assert.throws(()=>helper.capture(session,covered),{code:'HELPER_COVERAGE_REQUIRED'});
  assert.throws(()=>helper.capture(session,{...covered,candidates:[{...candidate(),scope:'shipment',packageCount:1}]}),{code:'HELPER_COVERAGE_REQUIRED'});
  assert.throws(()=>helper.capture(session,{...base,scope:'box',packageSequenceNumber:1,candidates:[{...candidate(),scope:'box',packageSequenceNumber:2}]}),{code:'HELPER_COVERAGE_REQUIRED'});
  assert.equal(helper.list(session).captures.length,0);
});

test('native whole-shipment capture imports only after a separate all-box confirmation',()=>{
  const {helper,prepared}=create(),capture=helper.capture(session,{snapshotId:prepared.snapshotId,carrier:'ups',pageUrl:'https://www.ups.com/quote?account=private',scope:'shipment',coverage:{packageCount:2,matchedSequenceNumbers:[1,2]},candidates:[{...candidate('42.01','UPS Ground'),scope:'shipment',packageCount:2}]}).capture;
  assert.equal(capture.packageCount,2);assert.equal(capture.scope,'shipment');assert.equal(capture.pageUrl,'https://www.ups.com/quote');
  const request={snapshotId:prepared.snapshotId,captureId:capture.id,candidateIndex:0,confirmed:true,pricingBasis:'account'};
  assert.throws(()=>helper.accept(session,request),{code:'HELPER_ALL_BOXES_REVIEW_REQUIRED'});
  const accepted=helper.accept(session,{...request,confirmedAllBoxes:true});assert.equal(accepted.importable,true);assert.equal(accepted.candidate.baseCents,4201);assert.equal(accepted.packageCount,2);assert.equal(accepted.scope,'shipment');assert.equal(accepted.label,undefined);
  assert.deepEqual(helper.accept(session,{...request,confirmedAllBoxes:true}),accepted);
});

test('individual reviewed box prices are never importable and only a complete compatible group can be imported',()=>{
  const {helper,prepared}=create(),one=reviewBox(helper,prepared,1,'8.51');
  assert.equal(one.result.importable,false);assert.equal(one.result.candidate,undefined);assert.equal(one.result.scope,'box');assert.equal(one.result.selection.baseCents,851);assert.equal(helper.list(session).groups.length,0);
  captureBox(helper,prepared,2,'12.79');assert.equal(helper.list(session).groups.length,0,'An unreviewed second price is not part of the total');
  reviewBox(helper,prepared,2,'12.79');const listed=helper.list(session),group=listed.groups[0];
  assert.equal(listed.packageCount,2);assert.equal(listed.fingerprint,prepared.fingerprint);assert.equal(listed.selections.length,2);assert.equal(group.candidate.baseCents,2130);assert.equal(group.candidate.baseAmountUSD,'21.30');assert.deepEqual(group.components.map(item=>item.sequenceNumber),[1,2]);assert.equal(group.pricingBasis,'account');
  assert.throws(()=>helper.accept(session,{snapshotId:prepared.snapshotId,groupId:group.id}),{code:'HELPER_ALL_BOXES_REVIEW_REQUIRED'});
  const accepted=acceptGroup(helper,prepared,group);assert.equal(accepted.importable,true);assert.equal(accepted.source,'browser_helper');assert.equal(accepted.scope,'group');assert.equal(accepted.packageCount,2);assert.equal(accepted.groupId,group.id);assert.equal(accepted.candidate.baseCents,2130);assert.equal(accepted.label,undefined);
  accepted.candidate.baseCents=1;assert.equal(acceptGroup(helper,prepared,group).candidate.baseCents,2130,'Lost-response recovery is immutable');
});

test('same normalized service can group; mismatched services, price bases and carriers cannot',()=>{
  const {helper,prepared}=create();reviewBox(helper,prepared,1,'1.01','USPS Ground Advantage','account');reviewBox(helper,prepared,2,'2.02','USPS Priority Mail','account');assert.equal(helper.list(session).groups.length,0);
  reviewBox(helper,prepared,2,'2.02','USPS Ground Advantage','retail');assert.equal(helper.list(session).groups.length,0);
  reviewBox(helper,prepared,2,'2.02','USPS Ground Advantage','account','fedex');assert.equal(helper.list(session).groups.length,0,'Different carrier box prices never mix');
  reviewBox(helper,prepared,2,'2.02','  USPS  GROUND ADVANTAGE  ','account');const group=helper.list(session).groups[0];assert.equal(group.carrier,'usps');assert.equal(group.candidate.baseCents,303);
  assert.throws(()=>helper.accept(session,{snapshotId:prepared.snapshotId,groupId:group.id,confirmedAllBoxes:true,pricingBasis:'retail'}),{code:'HELPER_GROUP_CHANGED'});
});

test('replacing a reviewed box invalidates old totals and replaying an old review cannot switch it back',()=>{
  const {helper,prepared}=create(),firstReview=reviewBox(helper,prepared,1,'1.01');reviewBox(helper,prepared,2,'2.02');const oldGroup=helper.list(session).groups[0];acceptGroup(helper,prepared,oldGroup);
  const replacement=reviewBox(helper,prepared,1,'3.03'),newGroup=helper.list(session).groups[0];assert.notEqual(newGroup.id,oldGroup.id);assert.equal(newGroup.candidate.baseCents,505);
  assert.throws(()=>acceptGroup(helper,prepared,oldGroup),{code:'HELPER_GROUP_CHANGED'});
  assert.deepEqual(helper.accept(session,firstReview.request),firstReview.result);assert.equal(helper.list(session).groups[0].id,newGroup.id,'Idempotent recovery of an old review must not replace a newer box price');
  assert.equal(helper.list(session).selections.find(item=>item.sequenceNumber===1).captureId,replacement.capture.id);assert.equal(acceptGroup(helper,prepared,newGroup).candidate.baseCents,505);
  reviewBox(helper,prepared,1,'3.03');assert.notEqual(helper.list(session).groups[0].id,newGroup.id,'Even the same amount captured again has fresh evidence and requires a fresh combined review');
});

test('native shipment prices are not components of an individually summed group',()=>{
  const {helper,prepared}=create();reviewBox(helper,prepared,1,'5.00','UPS Ground','account','ups');helper.capture(session,{snapshotId:prepared.snapshotId,carrier:'ups',pageUrl:'https://www.ups.com/quote',scope:'shipment',coverage:{packageCount:2,matchedSequenceNumbers:[1,2]},candidates:[{...candidate('19.00','UPS Ground'),scope:'shipment',packageCount:2}]});assert.equal(helper.list(session).groups.length,0);reviewBox(helper,prepared,2,'7.00','UPS Ground','account','ups');assert.equal(helper.list(session).groups[0].candidate.baseCents,1200);
});

test('twenty distinct box reviews fit the bounded capture queue and sum exactly without floating point',()=>{
  const {helper,prepared}=create(20);for(let sequence=20;sequence>=1;sequence--)reviewBox(helper,prepared,sequence,sequence===20?'0.19':'0.01');
  const group=helper.list(session).groups[0];assert.equal(group.packageCount,20);assert.equal(group.components.length,20);assert.equal(group.candidate.baseCents,38);assert.equal(group.candidate.baseAmountUSD,'0.38');assert.equal(acceptGroup(helper,prepared,group).candidate.baseCents,38);
  for(let i=0;i<60;i++)captureBox(helper,prepared,1);assert.equal(helper.list(session).captures.length,80);assert.throws(()=>captureBox(helper,prepared,1),{code:'HELPER_CAPTURE_LIMIT'});
});

test('changing only a later box, snapshot expiry and other sessions invalidate group acceptance',()=>{
  let clock=1000;const {helper,prepared}=create(2,{now:()=>clock});reviewBox(helper,prepared,1);reviewBox(helper,prepared,2);const group=helper.list(session).groups[0];
  const otherPrepared=helper.setPackage(other,{shipment});assert.notEqual(otherPrepared.snapshotId,prepared.snapshotId);assert.throws(()=>helper.accept(other,{snapshotId:prepared.snapshotId,groupId:group.id,confirmedAllBoxes:true}),{code:'HELPER_PACKAGE_CHANGED'});
  assert.throws(()=>helper.accept(other,{snapshotId:otherPrepared.snapshotId,groupId:group.id,confirmedAllBoxes:true}),{code:'HELPER_GROUP_CHANGED'});
  const changed=helper.setPackage(session,{shipment:{...prepared.shipment,packages:[prepared.shipment.packages[0],{...prepared.shipment.packages[1],height:'12'}]}});assert.notEqual(changed.snapshotId,prepared.snapshotId);assert.deepEqual(helper.list(session).groups,[]);assert.deepEqual(helper.list(session).selections,[]);assert.deepEqual(helper.list(session).captures,[]);
  assert.throws(()=>acceptGroup(helper,prepared,group),{code:'HELPER_PACKAGE_CHANGED'});clock=601000;assert.throws(()=>helper.list(session),{code:'HELPER_PACKAGE_EXPIRED'});assert.throws(()=>acceptGroup(helper,changed,group),{code:'HELPER_PACKAGE_EXPIRED'});
});

test('explicit reset clears all reviewed boxes and totals even when shipment details match',()=>{
  const {helper,prepared}=create();reviewBox(helper,prepared,1);reviewBox(helper,prepared,2);const group=helper.list(session).groups[0];acceptGroup(helper,prepared,group);
  const reset=helper.setPackage(session,{shipment:prepared.shipment,reset:true});assert.notEqual(reset.snapshotId,prepared.snapshotId);assert.equal(reset.fingerprint,prepared.fingerprint);const listed=helper.list(session);assert.deepEqual(listed.captures,[]);assert.deepEqual(listed.selections,[]);assert.deepEqual(listed.groups,[]);
  assert.throws(()=>acceptGroup(helper,prepared,group),{code:'HELPER_PACKAGE_CHANGED'});assert.throws(()=>acceptGroup(helper,reset,group),{code:'HELPER_GROUP_CHANGED'});
});

test('local counter API completes a reviewed group without API credentials and rejects a changed later box',async t=>{
  const fixture=await createShippingBrowserFixture({log:()=>{}});fixture.server.listen(0,'127.0.0.1');await once(fixture.server,'listening');t.after(()=>new Promise(resolve=>{fixture.server.closeAllConnections();fixture.server.close(resolve);}));
  await fixture.store.update(data=>{data.carriers={};});
  const base=`http://127.0.0.1:${fixture.server.address().port}`;let cookie='',token='';
  const request=async(path,body)=>{const response=await fetch(base+path,{method:body?'POST':'GET',headers:{cookie,...(body?{Origin:base,'Content-Type':'application/json','X-CSRF-Token':token}:{})},body:body?JSON.stringify(body):undefined});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const value=await response.json();token=value.csrfToken||token;return {status:response.status,body:value};};
  await request('/api/session');const current={...shipment,shipDate:'2099-01-01'},prepared=await request('/api/helper/package',{shipment:current});assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.packageCount,2);
  for(const sequenceNumber of [1,2]){
    const captured=await request('/api/helper/capture',{snapshotId:prepared.body.snapshotId,carrier:'usps',pageUrl:'https://cns.usps.com/quote',scope:'box',packageSequenceNumber:sequenceNumber,candidates:[candidate(sequenceNumber===1?'8.51':'12.79')]});assert.equal(captured.status,200,JSON.stringify(captured.body));
    const accepted=await request('/api/helper/accept',{snapshotId:prepared.body.snapshotId,captureId:captured.body.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'account',shipment:current});assert.equal(accepted.status,200,JSON.stringify(accepted.body));assert.equal(accepted.body.importable,false);assert.equal(accepted.body.candidate,undefined);
  }
  const listed=await request('/api/helper/captures');assert.equal(listed.body.groups.length,1);const group=listed.body.groups[0],payload={snapshotId:prepared.body.snapshotId,groupId:group.id,confirmedAllBoxes:true,shipment:current};
  const stale=await request('/api/helper/accept',{...payload,shipment:{...current,packages:[first,{...second,height:'12'}]}});assert.equal(stale.status,409);assert.equal(stale.body.code,'STALE_HELPER_PACKAGE');
  const imported=await request('/api/helper/accept',payload);assert.equal(imported.status,200,JSON.stringify(imported.body));assert.equal(imported.body.candidate.baseCents,2130);assert.equal(imported.body.packageCount,2);assert.equal(imported.body.importable,true);assert.equal(fixture.counters.purchases,0);assert.equal(fixture.counters.prints,0);
});
