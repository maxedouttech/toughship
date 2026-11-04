import {createLocalAddressService} from './local-addresses.mjs';
import path from 'node:path';
import {createCounterData} from './counter-data.mjs';
import {createAddressAssist} from './address-assist.mjs';
import {createOfflinePostalLookup} from './offline-postal.mjs';
import {buildReport,reportToCsv,createReportStore,createMemoryReportStore} from './reports.mjs';
import {validatePackage} from '../dist/quote-core.mjs';
import {createBoxImport} from './box-import.mjs';
import {createBoxSync} from './box-sync.mjs';
import {createQuoteEntry} from './quote-entry.mjs';
import {currentStation} from './station-context.mjs';
import {bindRegisterReadAccess} from './register.mjs';

const STATION_ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const NORMAL_WEBSITE_PHASES=new Set(['review','ready_to_buy','purchased','printed']);
function shipmentBlocksHelper(record,stationId){
  if(['purchasing','purchase_unknown'].includes(record.status)||record.storageStatus==='incomplete')return true;
  if(record.status!=='website_in_progress')return false;
  const workflow=record.websiteWorkflow;
  // Only server-created receipt-backed lanes can coexist. Older or malformed
  // records and any unclear purchase keep the original store-wide stop.
  if(workflow?.canonicalPayment!==true||workflow.version!==1||!NORMAL_WEBSITE_PHASES.has(workflow.phase)||!STATION_ID.test(record.stationId||''))return true;
  return record.stationId.toLowerCase()===stationId;
}

export class CounterApiError extends Error{constructor(code,message,status=400){super(message);this.name='CounterApiError';this.code=code;this.status=status;}}
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));return true;};
const fail=(code,message,status)=>{throw new CounterApiError(code,message,status);};
export function createCounterApi({store,security,fetchImpl,now=Date.now,getShipmentStore,getIdentifierRegister,reportStore,reportCipher,restrictPermissions=true,localAddressDirectory,localAddressService}){
  const localAddresses=localAddressService||createLocalAddressService({directory:localAddressDirectory===undefined?(store.directory&&process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'ShipSimple-Address-Data'):null):localAddressDirectory,now});
  let identifierRegister;const counter=createCounterData({store,now,identifierAliasReserved:code=>identifierRegister?.identifierAliasReserved(code)===true}),addresses=createAddressAssist({fetchImpl,now}),offlinePostal=createOfflinePostalLookup(),boxImports=createBoxImport({now});let reportsPromise,helperPromise,helperModulePromise,helperInstance;
  const reports=check=>{check?.();if(reportStore)return reportStore;if(!reportsPromise){const pending=Promise.resolve().then(()=>{check?.();return store.directory?createReportStore({directory:path.join(store.directory,'reports'),cipher:reportCipher,restrictPermissions,now,authorizeNow:check}):createMemoryReportStore([],{now});});reportsPromise=pending;pending.catch(()=>{if(reportsPromise===pending)reportsPromise=undefined;});}return reportsPromise;};
  const helperModule=()=>helperModulePromise??=import('./browser-helper.mjs');
  const helper=()=>helperPromise??=helperModule().then(m=>helperInstance=m.createBrowserHelper({now}));
  // Customer return details become only a boolean in normalizeHelperShipment; physical origin always comes from store settings.
  const helperShipment=async payload=>{const origin=store.read().settings.origin||{};return(await helperModule()).normalizeHelperShipment({...payload,origin:origin.postalCode,originDetails:{streetLines:origin.streetLines,city:origin.city,state:origin.state,postalCode:origin.postalCode,countryCode:'US'}});};
  const publicState=async()=>({...await counter.preferences(),boxPresets:await counter.listPresets()});
  const makeReport=async(payload,check)=>{check();const jobs=await getShipmentStore();check();const records=typeof jobs.listAll==='function'?await jobs.listAll():await collect(jobs,check);check();const report=buildReport({records,from:payload.from,to:payload.to,carrier:payload.carrier,ticketQuery:payload.ticketQuery,status:payload.status,timeZone:store.read().settings.origin?.timeZone||'America/Los_Angeles'});check();return report;};
  async function collect(jobs,check){const records=[];for await(const record of jobs.iterate()){check();records.push(record);}check();return records;}
  function reportAccess(session){const access=bindRegisterReadAccess(session,'cost_view'),original=session?.privateOutputAssertNow;const check=()=>{access.check();security.requireManager(session);if(typeof original==='function'){const value=original.call(session);if(value===false||value?.then){value?.catch?.(()=>{});fail('REPORT_ACCESS_CHANGED','The employee or owner access changed. Reopen Shipment reports.',401);}}return true;};check();return check;}
  async function assertBoxImportAllowed(){
    if(store.read().shippingHold)fail('BOX_IMPORT_SHIPMENT_HELD','Finish or resolve the paid shipment before replacing any box details.',409);
    const jobs=await getShipmentStore(),records=await jobs.listAll();
    let blocked=false;
    for(const record of records){
      if(['purchasing','purchase_unknown'].includes(record.status)||record.storageStatus==='incomplete'){blocked=true;break;}
      if(record.status!=='website_in_progress')continue;
      // The history index deliberately omits private workflow and station data.
      // Verify the saved server record before granting another register a lane.
      let saved;try{saved=await jobs.get(record.id);}catch{blocked=true;break;}
      if(!saved||saved.id!==record.id||saved.status!==record.status||shipmentBlocksHelper(saved,currentStation().stationId)){blocked=true;break;}
    }
    currentStation();
    if(store.read().shippingHold||blocked)fail('BOX_IMPORT_SHIPMENT_HELD','Finish or resolve this register’s paid shipment and any store-wide carrier checks before replacing box details.',409);
  }
  const boxSync=createBoxSync({now,assertAllowed:assertBoxImportAllowed,isHeld:()=>{const data=store.read();return !!(data.shippingHold||data.restoreReviewRequired||data.maintenanceRestorePending);}});
  const assertQuoteEntryCurrent=(_session,prepared)=>{
    const data=store.read();if(!data.managerPinHash||!data.settings.configured)fail('QUOTE_ENTRY_SETUP_REQUIRED','Complete Store setup before filling carrier quote forms.',409);if(data.restoreReviewRequired)fail('RESTORE_REVIEW_REQUIRED','A manager must review restored records and carrier accounts before starting another carrier quote search.',409);if(data.maintenanceRestorePending)fail('RESTORE_RESTART_REQUIRED','Restart ShipSimple to complete recovery before starting a carrier quote search.',409);if(data.shippingHold)fail('BOX_IMPORT_SHIPMENT_HELD','Finish or resolve the paid shipment before filling another carrier quote form.',409);
    if(prepared){const current=helperInstance?.getPackage(_session);if(current?.snapshotId!==prepared.snapshotId)fail('QUOTE_ENTRY_PACKAGE_CHANGED','The prepared shipment changed. Start a new carrier quote search.',409);const origin=data.settings.origin||{},expected={streetLines:(origin.streetLines||[]).slice(0,2),city:origin.city||'',state:origin.state||'',postalCode:origin.postalCode||'',countryCode:'US'};if(prepared.shipment.origin!==origin.postalCode||JSON.stringify(prepared.shipment.originDetails)!==JSON.stringify(expected))fail('QUOTE_ENTRY_ORIGIN_CHANGED','The store shipping address changed. Start a new carrier quote search.',409);}
  };
  const assertQuoteEntryPolicy=async()=>{assertQuoteEntryCurrent();await assertBoxImportAllowed();assertQuoteEntryCurrent();};
  const quoteEntry=createQuoteEntry({now,getSyncStatus:session=>boxSync.status(session),getPreparedPackage:async session=>(await helper()).getPackage(session),assertAllowed:assertQuoteEntryPolicy,assertCurrent:assertQuoteEntryCurrent});
  return {publicState,localAddressStatus:()=>localAddresses.status(),invalidateLocalAddresses:()=>localAddresses.invalidate(),withLocalAddressReplacement:work=>localAddresses.withReplacement(work),close:()=>localAddresses.close(),async handle(req,res,url,session,payload){
    const reportCheck=url.pathname==='/api/reports'||url.pathname.startsWith('/api/reports/')?reportAccess(session):null;
    const route=url.pathname,method=req.method;if(method==='POST'&&route.startsWith('/api/counter/presets')&&typeof getIdentifierRegister==='function')identifierRegister=await getIdentifierRegister();
    if(method==='GET'&&route==='/api/counter')return send(res,200,await publicState());
    if(method==='GET'&&route==='/api/counter/presets/barcode'){
      security.rateLimit(session,'box-barcode',{limit:120,windowMs:60000});
      if([...url.searchParams.keys()].some(key=>key!=='value')||url.searchParams.getAll('value').length!==1)fail('INVALID_BOX_BARCODE','Scan or type one box barcode.',400);
      const value=await counter.findPresetByBarcode(url.searchParams.get('value'));if(!value)fail('BOX_BARCODE_NOT_FOUND','This barcode is not saved as a box size. Enter the outside measurements or ask the owner to save it.',404);
      return send(res,200,{preset:value});
    }
    const presetBarcode=route.match(/^\/api\/counter\/presets\/([a-f0-9-]{36})\/barcode$/);
    if(method==='POST'&&presetBarcode){security.requireManager(session);return send(res,200,{preset:await counter.savePresetBarcode(presetBarcode[1],payload,session)});}
    const contact=route.match(/^\/api\/counter\/contacts\/([a-f0-9-]{36})$/),preset=route.match(/^\/api\/counter\/presets\/([a-f0-9-]{36})$/);
    if(method==='GET'&&contact){const value=await counter.getContact(contact[1]);if(!value)fail('CONTACT_NOT_FOUND','This saved recipient was not found.',404);return send(res,200,{contact:value});}
    if(method==='POST'&&route==='/api/counter/suggest'){security.rateLimit(session,'saved-addresses',{limit:120,windowMs:60000});return send(res,200,{contacts:await counter.suggestContacts(payload.query||'',payload.country,payload)});}
    if(method==='POST'&&route==='/api/counter/contacts')return send(res,200,{contact:await counter.saveContact(payload)});
    if(method==='DELETE'&&contact){security.requireManager(session);return send(res,200,await counter.deleteContact(contact[1]));}
    if(method==='POST'&&route==='/api/counter/presets'){security.requireManager(session);return send(res,200,{preset:await counter.savePreset(payload,session)});}
    if(method==='DELETE'&&preset){security.requireManager(session);return send(res,200,await counter.deletePreset(preset[1]));}
    if(method==='POST'&&route==='/api/counter/preferences'){security.requireManager(session);await counter.setPreferences(payload);return send(res,200,await publicState());}
    if(method==='GET'&&route==='/api/address/local-status')return send(res,200,await localAddresses.status());
    if(method==='POST'&&route==='/api/address/local-suggest'){security.rateLimit(session,'offline-street',{limit:180,windowMs:60000});return send(res,200,await localAddresses.suggest(payload));}
    if(method==='POST'&&route==='/api/address/postal/local'){security.rateLimit(session,'offline-postal',{limit:120,windowMs:60000});return send(res,200,await offlinePostal.lookup(payload));}
    if(method==='POST'&&['/api/address/suggest','/api/address/postal'].includes(route)){
      const postal=route.endsWith('/postal');security.rateLimit(session,postal?'online-postal':'online-addresses',{limit:40,windowMs:60000});
      try{return send(res,200,await addresses[postal?'postal':'suggest'](payload,{enabled:(await counter.preferences()).onlineAddressSuggestions}));}
      catch(error){if(error?.code==='ADDRESS_LOOKUP_BUSY')return send(res,429,{error:error.message,code:error.code,retryAfterMs:error.retryAfterMs});throw error;}
    }
    if(method==='GET'&&route==='/api/helper/box-import')return send(res,200,boxImports.get(session));
    if(method==='POST'&&route==='/api/helper/box-import'){
      security.rateLimit(session,'helper-box-import',{limit:40,windowMs:60000});await assertBoxImportAllowed();return send(res,200,boxImports.set(session,payload));
    }
    if(method==='POST'&&route==='/api/helper/box-import/ack'){
      if(payload.intent!=='discard')await assertBoxImportAllowed();return send(res,200,boxImports.ack(session,payload));
    }
    if(method==='GET'&&route==='/api/helper/box-sync/status')return send(res,200,await boxSync.status(session));
    const syncAction=route.match(/^\/api\/helper\/box-sync\/(register|start|capture|ack|stop|ping)$/);
    if(method==='POST'&&syncAction){security.rateLimit(session,'helper-box-sync',{limit:360,windowMs:60000});return send(res,200,await boxSync[syncAction[1]](session,payload));}
    if(route==='/api/helper/quote-entry'){
      if(method==='POST'){security.rateLimit(session,'helper-quote-entry',{limit:40,windowMs:60000});return send(res,200,await quoteEntry.create(session,payload));}
      if(method==='GET'){
        const query=Object.create(null);for(const[key,value]of url.searchParams){if(Object.hasOwn(query,key))fail('INVALID_QUOTE_ENTRY','Use the current carrier quote search.',400);query[key]=value;}
        return send(res,200,await quoteEntry.get(session,query));
      }
    }
    if(method==='GET'&&route==='/api/reports'){const source=await reports(reportCheck);reportCheck();const value=await source.list({limit:50,authorizeNow:reportCheck});reportCheck();return send(res,200,{reports:value});}
    const report=route.match(/^\/api\/reports\/([a-f0-9-]{36})(\/csv)?$/);
    if(method==='GET'&&report){const source=await reports(reportCheck);reportCheck();const value=await source.get(report[1],{authorizeNow:reportCheck});reportCheck();if(!value)fail('REPORT_NOT_FOUND','This locally saved report was not found.',404);if(report[2]){const csv=reportToCsv(value);reportCheck();res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ShipSimple-report-${value.from||'all'}-${value.to||'dates'}-${value.id}.csv"`,'Cache-Control':'no-store'});res.end(csv);return true;}reportCheck();return send(res,200,value);}
    if(method==='POST'&&['/api/reports/preview','/api/reports/save'].includes(route)){security.rateLimit(session,'reports',{limit:20,windowMs:60000});const value=await makeReport(payload,reportCheck);reportCheck();if(!route.endsWith('/save'))return send(res,200,value);const source=await reports(reportCheck);reportCheck();const saved=await source.save(value,{authorizeNow:reportCheck});reportCheck();return send(res,200,saved);}
    if(method==='POST'&&route==='/api/helper/package'){
      const value=await helperShipment(payload.shipment||{}),basic=validatePackage(value);
      if(!store.read().settings.configured||!basic.valid)fail('INVALID_HELPER_PACKAGE','Complete the package, destination, ship date, weight and dimensions before sending it to the browser helper.');
      return send(res,200,(await helper()).setPackage(session,{shipment:value,reset:payload.reset===true}));
    }
    if(method==='GET'&&route==='/api/helper/package'){
      const prepared=(await helper()).getPackage(session);
      if(prepared.shipment.customReturnAddress===true&&url.searchParams.get('senderSafety')!=='separate-v1')fail('HELPER_UPDATE_REQUIRED','Reload or update ShipSimple Carrier Helper to version 0.2.1 or newer before using customer return details. Then open the helper and Fill package details again.',409);
      return send(res,200,prepared);
    }
    if(method==='POST'&&route==='/api/helper/capture'){security.rateLimit(session,'helper-capture',{limit:40,windowMs:60000});return send(res,200,(await helper()).capture(session,payload));}
    if(method==='GET'&&route==='/api/helper/captures')return send(res,200,(await helper()).list(session));
    if(method==='POST'&&route==='/api/helper/accept'){
      const current=(await helper()).getPackage(session),value=await helperShipment(payload.shipment||{});
      if(JSON.stringify(current.shipment)!==JSON.stringify(value))fail('STALE_HELPER_PACKAGE','The package changed. Send the current package to the helper and get fresh carrier prices.',409);
      return send(res,200,(await helper()).accept(session,payload));
    }
    return false;
  }};
}
