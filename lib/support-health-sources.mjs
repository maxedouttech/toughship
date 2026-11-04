import {buildSupportHealth} from './support-health.mjs';
import {MAX_REGISTER_EVENT_BYTES} from './register.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const missing=()=>({available:false,count:null,references:[]});
const bad=()=>{throw Object.assign(Error('The original health source is unavailable.'),{code:'SUPPORT_SOURCE_UNAVAILABLE'});};
const id=v=>{if(typeof v!=='string'||!UUID.test(v))bad();return v;};
const signed=v=>{if(!Number.isSafeInteger(v))bad();return v;};
const bucket=()=>({available:true,count:0,references:[]});
const add=(b,reference)=>{id(reference);if(!Number.isSafeInteger(++b.count))bad();if(b.references.length<20)b.references.push(reference);};
function checkNow(check){if(typeof check!=='function')bad();const result=check();if(result?.then){result.catch?.(()=>{});bad();}if(result===false)bad();}
async function* pages(reader,map,options={}){for await(const rows of reader.scan(map,{pageSize:100,pageBytes:MAX_REGISTER_EVENT_BYTES,...options})){reader.checkAccess();if(!Array.isArray(rows)||rows.length>500||Buffer.byteLength(JSON.stringify(rows))>MAX_REGISTER_EVENT_BYTES)bad();for(const row of rows){id(row?.id);yield row;}}reader.checkAccess();}
/** One immutable, authorized financial head. No .read or partial hot-state fallback. */
export async function readHealthFinancial(register,{session,authorizeNow}={}){
 checkNow(authorizeNow);if(typeof register?.financialSnapshot!=='function')return {available:false,reason:'reader_unavailable',paid_shipping:missing(),cash_difference:missing()};
 const reader=await register.financialSnapshot({session,permission:'owner',authorizeNow});checkNow(authorizeNow);
 if(reader?.protocol!==1||!['get','scan','has','checkAccess','checkCurrent'].every(key=>typeof reader[key]==='function'))bad();
 for(const map of ['sales','fulfillments','tillShifts','tillClosures','settlements'])if(!await reader.has(map))bad();
 const shipping=bucket(),cash=bucket();
 for await(const row of pages(reader,'fulfillments')){
  if(['purchased','completed','refunded'].includes(row.status))continue;
  if(!['paid','reserved','unknown','rejected'].includes(row.status))bad();
  const sale=await reader.get('sales',id(row.saleId));reader.checkAccess();
  if(!sale||sale.status!=='paid'||sale.id!==row.saleId||!Array.isArray(sale.lines)||!sale.lines.some(line=>line.shipping?.shipmentId===row.id))bad();
  add(shipping,row.id);
 }
 for await(const row of pages(reader,'tillClosures')){signed(row.differenceCents);const shift=await reader.get('tillShifts',id(row.shiftId));reader.checkAccess();if(!shift||shift.id!==row.shiftId||shift.stationId!==undefined&&shift.stationId!==row.stationId)bad();if(row.differenceCents!==0)add(cash,row.id);}
 for await(const row of pages(reader,'settlements'))if(signed(row.differenceCents)!==0)add(cash,row.id);
 reader.checkCurrent();checkNow(authorizeNow);const result={available:true,paid_shipping:shipping,cash_difference:cash};Object.defineProperty(result,'assertCurrent',{value:()=>{reader.checkCurrent();checkNow(authorizeNow);return true;}});return result;
}
export function billingHealthExceptions(state){
 if(!state||!Array.isArray(state.bills)||!Array.isArray(state.voids))bad();const result=bucket();
 const voided=new Set(state.voids.map(row=>id(row.billId)));
 for(const bill of state.bills){id(bill.id);if(voided.has(bill.id))continue;if(!Array.isArray(bill.rows))bad();if(bill.rows.some(row=>row.chargeType==='credit'&&!row.match))add(result,bill.id);}
 return result;
}
export function overdueHealthExceptions(state,{today}={}){
 if(!state||!Array.isArray(state.intakes)||typeof today!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(today))bad();const result=bucket();
 for(const record of state.intakes){id(record.id);if(['cancelled','handed_over'].includes(record.status))continue;for(const claim of record.claims||[])if(claim.status!=='resolved'&&claim.followUpDate&&claim.followUpDate<today)add(result,record.id);}
 return result;
}
/** Dependency failures stay unknown. Access failures always escape after recheck. */
export async function collectSupportHealth({access,getRegister,getCapacity,getBackup,getRecovery,getTrial,getQueue,getStations,getBilling,getOperations,getRelease,getSettings,now=Date.now}={}){
 const check=()=>checkNow(access?.check),guards=[];check();
 const source=async fn=>{check();if(typeof fn!=='function')return null;try{const value=await fn();check();if(typeof value?.assertCurrent==='function')guards.push(value.assertCurrent);if(typeof value?.context?.assertCurrent==='function')guards.push(value.context.assertCurrent);return value;}catch{check();return null;}};
 const register=await source(getRegister),financial=await source(()=>readHealthFinancial(register,{session:access.session,authorizeNow:check})),capacity=await source(getCapacity),backup=await source(getBackup),recovery=await source(getRecovery),trial=await source(getTrial),queue=await source(getQueue),savedStations=await source(getStations),billing=await source(getBilling),operations=await source(getOperations),release=await source(getRelease),settings=await source(getSettings),time=now();
 let today;try{today=new Intl.DateTimeFormat('en-CA',{timeZone:settings?.origin?.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(time);}catch{today=null;}
 let credits=missing(),overdue=missing();try{credits=billingHealthExceptions(billing);}catch{}try{overdue=overdueHealthExceptions(operations,{today});}catch{}
 const stations=(Array.isArray(savedStations)?savedStations:[]).slice(0,50).map(s=>{const proof=queue?.stations?.find(row=>row.stationId===s.id);return {name:s.name,role:s.main?'main':s.role||'register',available:proof?.available===true,observedAt:proof?.observedAt??null,local:s.id===access.station.stationId,queue:proof?.queue||{available:false}};});
 if(!stations.length)stations.push({name:access.station.stationName,role:'standalone',available:queue?.available===true,observedAt:queue?.checkedAt??null,local:true,queue:queue?.stations?.find(s=>s.stationId===access.station.stationId)?.queue||{available:false}});
 const devices=['scanner','zebra','receipt','drawer','scale'].map(kind=>{const profile=trial?.context?.profiles?.[kind],scenario=trial?.scenarios?.find(s=>s.id===kind),saved=scenario?.latest,printer=kind==='zebra'?queue?.device:null;return {kind,configured:printer?printer.configured===true:!!profile,matchingSavedTest:printer?printer.matchingSavedTest===true:scenario?.status==='owner_observed'&&saved?.evidenceClass==='owner_observed'&&saved?.result==='passed',testedAt:printer?.testedAt??saved?.at??null,dpi:printer?.dpi??null};});
 for(const guard of guards)checkNow(guard);check();
 return buildSupportHealth({release,stations,devices,capacity:capacity?{available:true,...capacity}:{available:false},backup:{available:backup?.available===true,configured:backup?.configured===true,savedAt:backup?.lastSuccessAt??null,recoveryTestedAt:recovery?.records?.[0]?.recordedAt??null,restoreReviewRequired:!!backup?.restorePending||!!backup?.restoreInProgress||settings?.restoreReviewRequired===true||settings?.rescueReviewRequired===true},exceptions:{paid_shipping:financial?.available?financial.paid_shipping:missing(),cash_difference:financial?.available?financial.cash_difference:missing(),carrier_credit:credits,overdue}},{now:time});
}
