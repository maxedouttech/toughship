import {randomUUID} from 'node:crypto';
import {createPracticeLessons} from './practice-lessons.mjs';
import {createMemoryStore} from './store.mjs';
import {createSecurity,hashPin,SecurityError} from './security.mjs';
import {createMemoryShipmentStore} from './shipment-store.mjs';
import {createMemoryReportStore} from './reports.mjs';
import {createStaffStore} from './staff-store.mjs';
import {createStaffService} from './staff.mjs';
import {createPracticeProvider,PRACTICE_PIN,PRACTICE_PRINTER,PRACTICE_ACCOUNTS,practicePdfPages} from './practice-provider.mjs';

const workspaces=new WeakMap();
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export async function stopPractice(store){const pending=workspaces.get(store);if(!pending)return;workspaces.delete(store);try{await(await pending).close();}catch{}}
function acquirePractice({ownerStore,returnUrl}={}){
  if(!ownerStore||!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(returnUrl||''))throw Error('Practice requires the local counter that opened it.');
  if(!workspaces.has(ownerStore)){let pending;pending=createWorkspace(returnUrl,()=>{if(workspaces.get(ownerStore)===pending)workspaces.delete(ownerStore);}).catch(error=>{if(workspaces.get(ownerStore)===pending)workspaces.delete(ownerStore);throw error;});workspaces.set(ownerStore,pending);}return workspaces.get(ownerStore);
}

const returnedWorkspaces=new WeakSet(),launchClaims=new WeakMap();
export function startPractice(options){const pending=acquirePractice(options);pending.then(workspace=>returnedWorkspaces.add(workspace)).catch(()=>{});return pending;}
export async function startPracticeForLaunch(options){
 const pending=acquirePractice(options);let ownership=launchClaims.get(pending);if(!ownership){ownership={claims:new Set()};launchClaims.set(pending,ownership);}if(ownership.claims.size>=128)throw new SecurityError(429,'Other Practice windows are opening. Wait a moment and try again.','PRACTICE_LAUNCH_BUSY');
 const claim=Symbol('original-practice-launch');ownership.claims.add(claim);let workspace;try{workspace=await pending;}catch(error){ownership.claims.delete(claim);throw error;}
 return {workspace,markReturned(){if(!ownership.claims.delete(claim))return;returnedWorkspaces.add(workspace);},async releaseUnreturned(){if(!ownership.claims.delete(claim))return false;if(!ownership.claims.size&&!returnedWorkspaces.has(workspace)&&workspaces.get(options.ownerStore)===pending){workspaces.delete(options.ownerStore);await workspace.close();return true;}return false;}};
}
async function createWorkspace(returnUrl,onClosed){
  const {createAppServer}=await import('../server.mjs'),{createApi}=await import('./api.mjs'),provider=createPracticeProvider(),now=Date.now(),settings={configured:true,businessName:'PRACTICE - NOT A REAL SALE',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['1 Sample Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Practice counter',company:'Practice store',phone:'2095550100',email:'practice@example.test'}}};
  const store=createMemoryStore({settings,managerPinHash:await hashPin(PRACTICE_PIN),carriers:{},easypost:{apiKey:'EZAK_PRACTICE_ONLY_NEVER_LIVE_000000',environment:'production',carrierAccounts:PRACTICE_ACCOUNTS,resaleConfirmed:true},counterData:{version:1,contacts:[],presets:[],preferences:{rememberSafeInputs:false,onlineAddressSuggestions:false,lastCountry:'US',lastAddressType:'residential',lastPackaging:'own'}},packingCatalog:{revision:1,items:[{id:'practice-small-box',name:'Practice small box',unitPriceCents:350,unitCostCents:120,enabled:true}]},shipping:{printerName:PRACTICE_PRINTER,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['fedex','ups'],verifiedAt:new Date(now).toISOString(),dhl4x6Validated:false,test:{id:'PRACTICE-ONLY-NO-DEVICE',windowsJobId:10000,at:new Date(now).toISOString()}}});
  const security=createSecurity({store,cookieName:'shipsimple_practice_session'}),shipments=createMemoryShipmentStore(),reports=createMemoryReportStore(),practice={returnUrl,pin:PRACTICE_PIN,example:{'counter-sender-name':'Sample Customer','counter-sender-phone':'2095550111','counter-sender-street':'10 Sample Lane','counter-sender-city':'Modesto','counter-sender-state':'CA','counter-sender-zip':'95354','counter-recipient-name':'Sample Recipient','counter-recipient-phone':'2125550111','destinationStreet':'20 Sample Street','destinationCity':'New York','destinationState':'NY','destination':'10001'}};
  const samples={itemIds:[randomUUID(),randomUUID()],trackingNumber:'PRACTICE-INCOMING-001',mailboxId:null,planId:null};practice.lessonSamples=samples;
  const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),practiceOwner={managerUnlocked:true};
  const employee=await staff.savePerson(practiceOwner,{requestId:randomUUID(),name:'Practice employee',pin:PRACTICE_PIN,role:'supervisor',active:true});
  await staff.configure(practiceOwner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
  const lessons=createPracticeLessons({security,samples});
  const handler=createApi({store,security,practice,staffStore,requireStaffIdentity:true,shipmentStore:shipments,reportStore:reports,fetchImpl:provider.fetchImpl,printer:provider.printer});let server,url,idle,closed=false;
  const apiHandler=async(req,res,requestUrl,context)=>{
    if(closed)return send(res,410,{error:'Practice has ended. Return to the real counter.'});
    if(await lessons.handle(req,res,requestUrl,context.session))return true;
    if(requestUrl.pathname==='/api/practice/end'&&req.method==='POST'){security.assertMutation(req,context.session);send(res,200,{returnUrl});setTimeout(()=>close().catch(()=>{}),20).unref?.();return true;}
    if(requestUrl.pathname==='/api/practice/labels'&&req.method==='GET'){
      const list=await shipments.listAll(),latest=list.filter(row=>row.status==='purchased').sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];if(!latest)return send(res,404,{error:'Finish a practice label purchase first.'});const job=await shipments.get(latest.id),count=job.packageCount||1,pdf=practicePdfPages(Array.from({length:count},(_,index)=>['PRACTICE ONLY','NOT VALID POSTAGE','Do not use on a real package.',`Box ${index+1} of ${count}`,`Sample reference: ${job.trackingNumbers?.[index]||job.trackingNumber||'None'}`,'No payment, purchase or print occurred.']));res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="PRACTICE-NOT-POSTAGE.pdf"','Content-Security-Policy':"sandbox; default-src 'none'",'Cache-Control':'no-store'});res.end(pdf);return true;
    }
    if(req.method!=='GET'&&(/^\/api\/(?:providers|carriers|notifications|carrier-closeout|mailbox-forms|backups|helper|website-workflows)(?:\/|$)/.test(requestUrl.pathname)||requestUrl.pathname==='/api/practice/start')){security.assertMutation(req,context.session);return send(res,409,{error:'This is practice only. Real account connections, email, carrier paperwork and protected backups are unavailable here.',code:'PRACTICE_CONNECTION_BLOCKED'});}
    lessons.observe(req,res,requestUrl,context.session);return handler(req,res,requestUrl,context);
  };
  apiHandler.close=()=>handler.close?.();
  server=await createAppServer({store,security,apiHandler,fetchImpl:provider.fetchImpl});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});url=`http://127.0.0.1:${server.address().port}/`;if(url===returnUrl){await close();throw Error('Practice could not get a separate local port.');}
  async function close(){if(closed)return;closed=true;clearTimeout(idle);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await handler.close?.();onClosed?.();}
  try{
    let cookie='',csrf='';const local=async(route,body)=>{const target=new URL(route,url);if(target.origin!==new URL(url).origin)throw Error('Practice setup cannot leave its own local server.');const response=await fetch(target,{method:body===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:new URL(url).origin,'X-CSRF-Token':csrf}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const result=await response.json();if(result.csrfToken)csrf=result.csrfToken;if(!response.ok)throw Error('Practice setup did not complete. '+(result.code||''));return result;};
    await local('/api/session');await local('/api/unlock',{pin:PRACTICE_PIN});await local('/api/staff/sign-in',{staffId:employee.id,pin:PRACTICE_PIN});await local('/api/register/settings',{requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}])),acceptChecks:true,receiptFooter:'PRACTICE ONLY - NO PAYMENT OR SALE OCCURRED'});await local('/api/register/catalog',{requestId:randomUUID(),expectedRevision:0,items:[{id:samples.itemIds[0],name:'Practice tape',category:'products',unitPriceCents:100,barcode:'PRACTICE-TAPE',trackStock:true,stockQuantity:20,reorderPoint:2,active:true},{id:samples.itemIds[1],name:'Practice marker',category:'products',unitPriceCents:200,barcode:'PRACTICE-MARKER',trackStock:true,stockQuantity:20,reorderPoint:2,active:true}]});
    await local('/api/mail-services/settings',{staff:'Practice setup',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false,typedSignatureAllowed:false});const box=await local('/api/mail-services/mailboxes',{staff:'Practice setup',number:'101',size:'Small',active:true}),plan=await local('/api/mail-services/rate-plans',{staff:'Practice setup',name:'Practice monthly - $5.00',size:'Small',periodUnit:'months',periodCount:1,amountCents:500,enabled:true});samples.mailboxId=box.mailbox.id;samples.planId=plan.ratePlan.id;await local('/api/staff/sign-out',{});await local('/api/lock',{});
    idle=setTimeout(()=>close().catch(()=>{}),2*60*60*1000);idle.unref?.();return {url,store,shipments,telemetry:provider.telemetry,close,public(){return {url,practice:true,memoryOnly:true,realConnections:false,physicalPrinter:false};}};
  }catch(error){await close();throw error;}
}
