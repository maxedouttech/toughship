import {overviewRange,shippingOverviewCsv,overviewFail,MAX_OVERVIEW_DAYS} from './shipping-overview.mjs';
import {readShippingOverview} from './shipping-overview-reader.mjs';
import {historyDay,historyHash} from './shipment-history.mjs';
import {bindRegisterReadAccess} from './register.mjs';
import {captureAccountingAuthority} from './accounting-capture-authority.mjs';
import {currentStation,assertStationCurrent} from './station-context.mjs';

const required=()=>overviewFail('SHIPPING_OVERVIEW_READER_REQUIRED','This view needs its supported original saved-record and shipment readers. No full register copy was substituted.',503);
const changed=()=>overviewFail('SHIPPING_OVERVIEW_SOURCE_CHANGED','Saved shipping records or store settings changed while this view was loading. View the latest figures before exporting.');
export function createShippingOverviewApi({store,security,getShipmentStore,getFinancialReader,now=Date.now,assertAvailable=()=>{}}={}){
 const available=()=>{if(store.read().maintenanceRestorePending)overviewFail('RESTORE_RESTART_REQUIRED','Restart ShipSimple to finish protected recovery before loading shipping figures.');const proof=assertAvailable();if(proof?.then){proof.catch(()=>{});changed();}};
 const owner=session=>{session?.privateOutputAssertNow?.(true);available();security.requireManager(session);if(typeof session?.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('owner');if(proof?.then){proof.catch(()=>{});overviewFail('SHIPPING_OVERVIEW_OWNER_REQUIRED','Unlock owner access again before reading shipping costs.',401);}if(proof?.kind!=='owner'||proof.authenticated!==true)overviewFail('SHIPPING_OVERVIEW_OWNER_REQUIRED','Unlock owner access again before reading shipping costs.',401);}else if(!Number.isFinite(session?.managerUntil)||session.managerUntil<=now())overviewFail('SHIPPING_OVERVIEW_OWNER_REQUIRED','Unlock owner access again before reading shipping costs.',401);return true;};
 const capture=async(session,query)=>{
  // Bind original identity, physical station and existing read-safe authority
  // before lazy dependency awaits. No lease is acquired or renewed here.
  owner(session);const access=bindRegisterReadAccess(session,'owner'),authority=captureAccountingAuthority(),physical=currentStation(),guards=[];
  const check=()=>{owner(session);access.check();authority.check();assertStationCurrent(physical);const current=currentStation();if(current.stationId!==physical.stationId||current.deviceId!==undefined&&current.deviceId!==physical.deviceId||current.deviceGeneration!==undefined&&current.deviceGeneration!==physical.deviceGeneration)changed();for(const g of guards){try{g.assertCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')changed();throw error;}}return true;};
  const load=async work=>{check();let result;try{result=await work();}catch(error){check();if(error.code==='SOURCE_SNAPSHOT_CHANGED')changed();throw error;}check();return result;};
  if(typeof store.captureShippingOverviewReadGuard!=='function'||typeof getFinancialReader!=='function')required();
  let settingsGuard;try{settingsGuard=store.captureShippingOverviewReadGuard();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')changed();throw error;}
  if(!settingsGuard||settingsGuard.then||!['assertCurrent','assertDeliveryCurrent'].every(k=>typeof settingsGuard[k]==='function'))required();guards.push(settingsGuard);
  const settings=store.read().settings||{},settingsFingerprint=historyHash(settings),range=overviewRange(query,settings,now());check();
  const reader=await load(()=>getFinancialReader({session:access.session,permission:'owner',authorizeNow:check})),jobs=await load(getShipmentStore);
  if(typeof jobs?.captureShippingHistoryReadGuard!=='function')required();const source=jobs.captureShippingHistoryReadGuard({authorizeNow:check});if(!source||source.then||!['assertCurrent','assertDeliveryCurrent','read','metadataPages'].every(k=>typeof source[k]==='function'))required();
  if(reader?.protocol!==1||!['get','scan','checkAccess','checkCurrent'].every(k=>typeof reader[k]==='function'))required();
  const assertCurrent=()=>{check();source.assertCurrent();reader.checkCurrent();if(historyHash(store.read().settings)!==settingsFingerprint)changed();return true;};
  const assertDeliveryCurrent=()=>{assertCurrent();try{settingsGuard.assertDeliveryCurrent();source.assertDeliveryCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')changed();throw error;}return assertCurrent();};
  const data=await load(()=>readShippingOverview({registerReader:reader,shipmentSource:source,settings,...range,generatedAt:now(),authorizeNow:check}));assertDeliveryCurrent();return {data,assertDeliveryCurrent};
 };
 return {async handle(req,res,url,session){
  if(!['/api/shipping-overview','/api/shipping-overview/export','/api/shipping-overview/options'].includes(url.pathname))return false;
  if(req.method!=='GET')overviewFail('SHIPPING_OVERVIEW_READ_ONLY','Shipping sales and costs are read-only.',405);owner(session);
  const query={};for(const[key,value]of url.searchParams){if(!['from','to','captureFingerprint'].includes(key)||Object.hasOwn(query,key))overviewFail('SHIPPING_OVERVIEW_INVALID_FILTER','Use each shipping report filter once.',400);query[key]=value;}
  let data,captured;
  if(url.pathname.endsWith('/options')){const settings=store.read().settings||{},range=overviewRange({},settings,now());data={today:historyDay(now(),range.timeZone),timeZone:range.timeZone,businessName:settings.businessName||'ShipSimple',maxDays:MAX_OVERVIEW_DAYS};}
  else{captured=await capture(session,query);data=captured.data;if(url.pathname.endsWith('/export')){if(!/^[a-f0-9]{64}$/.test(query.captureFingerprint||'')||query.captureFingerprint!==data.captureFingerprint)changed();data={filename:`ShipSimple-shipping-${data.from}-through-${data.to}.csv`,csv:shippingOverviewCsv(data),generatedAt:data.generatedAt,from:data.from,to:data.to,timeZone:data.timeZone,captureFingerprint:data.captureFingerprint};}}
  owner(session);captured?.assertDeliveryCurrent();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));return true;
 }};
}
