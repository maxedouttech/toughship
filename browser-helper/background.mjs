import {carrierForUrl,parseRateBlocks} from './rate-parser.mjs';
import {fillQuoteFields,collectVisibleRateBlocks} from './page-tools.mjs';
import {createTabBindings} from './tab-bindings.mjs';
const APP='http://127.0.0.1:4173';
const bindings=createTabBindings();

// Runs only in the exact local counter's MAIN world. Its CSRF token remains there.
async function localRequest(path,body){
  if(location.origin!=='http://127.0.0.1:4173')throw Error('Open the local ShipSimple counter.');
  const allowed=['/api/helper/package','/api/helper/capture'];if(!allowed.includes(path))throw Error('Unsupported helper action.');
  const endpoint=path==='/api/helper/package'&&body===undefined?path+'?senderSafety=separate-v1':path;
  const sessionResponse=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});if(!sessionResponse.ok)throw Error('Open ShipSimple and refresh its session.');
  const session=await sessionResponse.json();
  const response=await fetch(endpoint,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'ShipSimple could not confirm this helper action.');return result;
}
async function appRequest(path,body){const tabs=await chrome.tabs.query({url:APP+'/*'});if(!tabs.length)throw Error('Keep ShipSimple open at http://127.0.0.1:4173, and prepare the boxes in Browser helper.');if(tabs.length!==1)throw Error('Keep one ShipSimple counter tab open so the shipment cannot be confused.');const [result]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},world:'MAIN',func:localRequest,args:body===undefined?[path]:[path,body]});if(result?.error)throw Error('ShipSimple could not confirm this helper action.');return result.result;}
async function run(message){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true}),carrier=carrierForUrl(tab?.url);if(!carrier)throw Error('Open an official DHL Express, FedEx, UPS or USPS quote tab, then click the helper again.');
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
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||sender.tab||!['status','fill','read'].includes(message?.action))return false;run(message).then(respond,error=>respond({ok:false,message:error?.message||'The helper could not confirm that action.'}));return true;});
chrome.tabs.onRemoved.addListener(tabId=>bindings.clear(tabId));
