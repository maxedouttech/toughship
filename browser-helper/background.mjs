import {carrierForUrl,parseRateBlocks} from './rate-parser.mjs';
import {fillQuoteFields,collectVisibleRateBlocks} from './page-tools.mjs';
import {createTabBindings} from './tab-bindings.mjs';
import {websiteWorkflowStatus,checkWebsiteFillPage,fillWebsiteAddressFields,readPurchasedConfirmation} from './website-tools.mjs';
import {readDhlPackageDetails} from './dhl-package-import.mjs';
import {createDhlAutoSync} from './dhl-auto-sync.mjs';
import {createQuoteRunner} from './quote-runner.mjs';
import {isCounterUrl,validQuoteEntryAction,validQuoteRunnerCheck} from './quote-entry-protocol.mjs';
const APP='http://127.0.0.1:4173';
const bindings=createTabBindings();
const websiteBindings=new Map();
const autoSync=createDhlAutoSync({requestAt:appRequestAt});
const quoteRunner=createQuoteRunner({requestAt:appRequestAt,autoSync});

// Runs only in the exact local counter's MAIN world. Its CSRF token remains there.
async function localRequest(path,body){
  if(location.origin!=='http://127.0.0.1:4173')throw Error('Open the local ShipSimple counter.');
  const allowed=['/api/helper/package','/api/helper/capture','/api/helper/box-import'];
  const websiteRead=/^\/api\/website-workflows\/helper\?carrier=(?:dhl|fedex|ups|usps)&capability=website-label-v1$/.test(path)&&body===undefined;
  const websiteCapture=/^\/api\/website-workflows\/[a-zA-Z0-9_-]{1,100}\/capture$/.test(path)&&body!==undefined;
  const autoRequest=path==='/api/helper/box-sync/status'&&body===undefined||/^\/api\/helper\/box-sync\/(?:start|capture|stop|ping)$/.test(path)&&body!==undefined;
  const quoteEntryRead=/^\/api\/helper\/quote-entry\?planId=[a-f0-9]{48}&capability=enter-once-v1$/.test(path)&&body===undefined;
  if(!allowed.includes(path)&&!websiteRead&&!websiteCapture&&!autoRequest&&!quoteEntryRead)throw Error('Unsupported helper action.');
  const endpoint=path==='/api/helper/package'&&body===undefined?path+'?senderSafety=separate-v1':path;
  const sessionResponse=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});if(!sessionResponse.ok)throw Error('Open ShipSimple and refresh its session.');
  const session=await sessionResponse.json();
  const response=await fetch(endpoint,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken,'X-ShipSimple-Browser-Release':document.querySelector('meta[name="shipsimple-release"]')?.content||'','X-ShipSimple-Helper-Protocol':'1'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const result=await response.json();if(!response.ok){if(path==='/api/helper/box-import'&&response.status===404)throw Error('Update the local ShipSimple Windows app to version 1.9.0, then reopen it and try copying the DHL boxes again.');throw Error(result.error||'ShipSimple could not confirm this helper action.');}return result;
}
async function appRequest(path,body){const tabs=await chrome.tabs.query({url:APP+'/*'});if(!tabs.length)throw Error('Keep ShipSimple open at http://127.0.0.1:4173 in one tab in this browser, then try again.');if(tabs.length!==1)throw Error('Keep one ShipSimple counter tab open so the shipment cannot be confused.');const [result]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},world:'MAIN',func:localRequest,args:body===undefined?[path]:[path,body]});if(result?.error)throw Error('ShipSimple could not confirm this helper action.');return result.result;}
async function appRequestAt(tabId,path,body){const tabs=await chrome.tabs.query({url:APP+'/*'});if(tabs.length!==1||tabs[0].id!==tabId)throw Error('Keep the same single ShipSimple counter tab open. Automatic filling has stopped.');const [result]=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:localRequest,args:body===undefined?[path]:[path,body]});if(result?.error)throw Error('ShipSimple could not confirm automatic filling.');return result.result;}
async function runWebsite(message,tab,carrier){
  const workflow=await appRequest('/api/website-workflows/helper?carrier='+carrier+'&capability=website-label-v1');
  const status=websiteWorkflowStatus(workflow,carrier),binding=websiteBindings.get(tab.id);
  const sameTarget=(left,right)=>!!left&&!!right&&left.scope===right.scope&&(left.scope==='shipment'||left.packageSequenceNumber===right.packageSequenceNumber);
  const paired=binding&&binding.workflowId===workflow.workflowId&&binding.carrier===carrier&&binding.revision===workflow.revision;
  if(!paired)websiteBindings.delete(tab.id);
  if(message.action==='website-status')return {ok:true,status:{...status,activeTarget:paired?binding.target:null}};
  const target={scope:message.scope||'shipment',...(message.scope==='box'?{packageSequenceNumber:message.packageSequenceNumber}:{})};
  if(!status.targets.some(item=>sameTarget(item,target)))throw Error('Choose one of the remaining paid shipment boxes. Already purchased boxes cannot be filled again.');
  if(message.action==='website-fill'){
    websiteBindings.delete(tab.id);
    const [safety]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:checkWebsiteFillPage});
    if(!safety.result?.ok)throw Error(safety.result?.error||'Use the carrier shipment details page.');
    // Quote filling is forced to leave all origin/sender fields alone. The bounded address
    // filler below handles only explicit physical ship-from / separate return sections.
    const [boxes]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:fillQuoteFields,args:[{...workflow.shipment,customReturnAddress:true},target]});
    if(boxes.result?.error)throw Error(boxes.result.error);
    if(status.packageCount>1&&!boxes.result?.complete)throw Error('Every selected box needs clear numbered fields and explicit pounds and inches. Enter this carrier form manually if it is unsupported.');
    const [addresses]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:fillWebsiteAddressFields,args:[workflow.shipment]});
    if(addresses.result?.error)throw Error(addresses.result.error);
    if(!boxes.result?.filled?.length&&!addresses.result?.filled?.length)throw Error('No supported fields were filled. Follow the Buy & print steps and enter tracking manually in ShipSimple.');
    // A fresh local read catches payment/workflow changes while the carrier script ran.
    const latest=await appRequest('/api/website-workflows/helper?carrier='+carrier+'&capability=website-label-v1');
    if(latest.workflowId!==workflow.workflowId||latest.revision!==workflow.revision)throw Error('The paid shipment changed while filling. Check ShipSimple before continuing on the carrier page.');
    websiteBindings.delete(tab.id);while(websiteBindings.size>=100)websiteBindings.delete(websiteBindings.keys().next().value);
    websiteBindings.set(tab.id,{workflowId:workflow.workflowId,revision:workflow.revision,carrier,target});
    return {ok:true,message:'Supported details filled for '+(target.scope==='box'?'Box '+target.packageSequenceNumber:'the paid shipment')+'. Check every address, every box, service, extras and final cost. Use the carrier’s own purchase button once. Nothing was submitted. '+(addresses.result?.message||'')};
  }
  if(!paired||!sameTarget(binding.target,target))throw Error('Fill this paid shipment in this same carrier tab first. If its form is unsupported, enter tracking manually in ShipSimple.');
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:readPurchasedConfirmation,args:[{carrier,packageCount:status.packageCount,target}]});
  if(result.result?.error)throw Error(result.result.error);
  if(!Array.isArray(result.result?.trackingNumbers)||!result.result.trackingNumbers.length)throw Error('No clear tracking candidates were found. Enter them manually in ShipSimple.');
  const capture=await appRequest('/api/website-workflows/'+workflow.workflowId+'/capture',{expectedRevision:workflow.revision,carrier,...target,pageUrl:result.result.pageUrl,trackingNumbers:result.result.trackingNumbers,...(result.result.totalUSD?{totalUSD:result.result.totalUSD}:{}),evidenceText:result.result.evidenceText});
  if(capture.workflow?.revision)websiteBindings.set(tab.id,{...binding,revision:capture.workflow.revision});
  return {ok:true,message:result.result.message||'Return to ShipSimple to review the captured tracking numbers and actual cost. Nothing was marked purchased or printed.'};
}
async function run(message){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true}),carrier=carrierForUrl(tab?.url);if(!carrier)throw Error('Open an official DHL Express, FedEx, UPS or USPS quote tab, then click the helper again.');
  if(message.action==='auto-status')return autoSync.status(tab);
  if(message.action==='auto-start')return autoSync.start(tab,{includeRates:message.includeRates??false});
  if(message.action==='auto-stop')return autoSync.stop(tab);
  if(message.action==='package-status')return {ok:true,packageStatus:{carrier,canImport:carrier==='dhl',canAuto:true}};
  if(message.action==='read-package'){
    if(carrier!=='dhl')throw Error('Box copying currently supports the official MyDHL Express package form. Other carriers stay manual.');
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:readDhlPackageDetails});
    if(result.result?.error)throw Error(result.result.error);
    if(!Array.isArray(result.result?.packages)||!result.result.packages.length)throw Error('No complete DHL box details were found. Keep the package form visible and try again.');
    const imported=await appRequest('/api/helper/box-import',{carrier:'dhl',pageUrl:result.result.pageUrl,packages:result.result.packages});
    return {ok:true,message:imported.message||'DHL box details copied. Return to ShipSimple to check and use the copied weights and sizes. No addresses or prices were copied.'};
  }
  if(message.action.startsWith('website-'))return runWebsite(message,tab,carrier);
  const snapshot=await appRequest('/api/helper/package');if(!snapshot?.snapshotId||Date.now()>=snapshot.expiresAt)throw Error('Prepare the current shipment in ShipSimple again.');
  const packageCount=Array.isArray(snapshot.shipment?.packages)?snapshot.shipment.packages.length:1;
  if(!Number.isInteger(packageCount)||packageCount<1||packageCount>20)throw Error('Prepare between one and twenty boxes in ShipSimple.');
  if(message.action==='status'){
    const targets=[{scope:'shipment',label:packageCount>1?'All '+packageCount+' boxes together':'This box'}];
    if(packageCount>1)for(let index=1;index<=packageCount;index++)targets.push({scope:'box',packageSequenceNumber:index,label:'Box '+index+' of '+packageCount+' (quote separately)'});
    return {ok:true,status:{carrier,packageCount,targets,expiresAt:snapshot.expiresAt,activeTarget:bindings.current(tab.id,carrier,snapshot)}};
  }
  const target={scope:message.scope||'shipment',...(message.scope==='box'?{packageSequenceNumber:message.packageSequenceNumber}:{})};
  if(!['shipment','box'].includes(target.scope)||target.scope==='box'&&(!Number.isInteger(target.packageSequenceNumber)||target.packageSequenceNumber<1||target.packageSequenceNumber>packageCount))throw Error('Choose all boxes together or a valid numbered box.');
  if(message.action==='fill'){
    bindings.clear(tab.id);
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:fillQuoteFields,args:[snapshot.shipment,target]});
    if(result.result?.error)throw Error(result.result.error);
    if(!result.result?.filled?.length)throw Error('No supported fields were filled. Use this carrier form and price manually.');
    if(packageCount>1&&!result.result.complete)throw Error('Every selected box must be filled with explicit pounds and inch units before reading prices.');
    bindings.bind(tab.id,carrier,snapshot,target);return {ok:true,message:result.result.message};
  }
  bindings.require(tab.id,carrier,snapshot,target);
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:collectVisibleRateBlocks,args:[snapshot.shipment,target]});
  if(result.result?.error)throw Error(result.result.error);
  if(packageCount>1&&!result.result?.complete)throw Error('Keep the selected package weights and sizes visible and unchanged when reading prices. Fill again if the form changed.');
  const candidates=parseRateBlocks(result.result?.blocks,carrier,{...target,packageCount});
  if(!candidates.length)throw Error(packageCount>1&&target.scope==='shipment'?'No clear whole-shipment USD total with exactly '+packageCount+' boxes was found. Use separate Box 1, Box 2 quotes, or enter the final combined carrier price manually. The helper will not use a first-box price.':'No unambiguous visible service and USD price was found. The helper will not guess a currency or choose between different prices.');
  const capture=await appRequest('/api/helper/capture',{snapshotId:snapshot.snapshotId,carrier,candidates,pageUrl:result.result.pageUrl,...target,coverage:result.result.coverage});
  return {ok:true,message:(capture.message||candidates.length+' price option(s) sent to ShipSimple. Open Browser helper there to review each selected box, service and final total.')+(result.result.message?' '+result.result.message:'')};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return false;
  if(validQuoteRunnerCheck(message)){
    quoteRunner.authorizeMutation(message,sender).then(respond,()=>respond({ok:false}));return true;
  }
  if(validQuoteEntryAction(message)){
    if(!sender.tab||!Number.isInteger(sender.tab.id)||!isCounterUrl(sender.tab.url)||!isCounterUrl(sender.url)||sender.frameId!==0)return false;
    const action=message.action==='quote-all-start'?quoteRunner.start(message,sender.tab.id):message.action==='quote-all-stop'?quoteRunner.stop(sender.tab.id):quoteRunner.status(sender.tab.id,message.carrier);
    action.then(respond,()=>respond({ok:false,message:'The carrier quote check stopped. Return to ShipSimple and try again.'}));return true;
  }
  if(sender.tab||!['status','fill','read','website-status','website-fill','website-read','package-status','read-package','auto-status','auto-start','auto-stop'].includes(message?.action))return false;
  run(message).then(respond,error=>respond({ok:false,message:error?.message||'The helper could not confirm that action.'}));return true;
});
chrome.tabs.onRemoved.addListener(tabId=>{bindings.clear(tabId);websiteBindings.delete(tabId);});
