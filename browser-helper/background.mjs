import {carrierForUrl,parseRateBlocks} from './rate-parser.mjs';
import {fillQuoteFields,collectVisibleRateBlocks} from './page-tools.mjs';
import {createTabBindings} from './tab-bindings.mjs';
const APP='http://127.0.0.1:4173';
const bindings=createTabBindings();

// Runs only in the exact local counter's MAIN world. The CSRF token stays in that
// page; carrier pages and the extension never receive session cookies or tokens.
async function localRequest(path,body){
  if(location.origin!=='http://127.0.0.1:4173')throw Error('Open the local ShipSimple counter.');
  const allowed=['/api/helper/package','/api/helper/capture'];if(!allowed.includes(path))throw Error('Unsupported helper action.');
  const sessionResponse=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});if(!sessionResponse.ok)throw Error('Open ShipSimple and refresh its session.');
  const session=await sessionResponse.json();
  const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'ShipSimple could not confirm this helper action.');return result;
}
async function appRequest(path,body){const tabs=await chrome.tabs.query({url:APP+'/*'});if(!tabs.length)throw Error('Keep ShipSimple open at http://127.0.0.1:4173, and prepare the package in Browser helper.');if(tabs.length!==1)throw Error('Keep one ShipSimple counter tab open so the package cannot be confused.');const [result]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},world:'MAIN',func:localRequest,args:body===undefined?[path]:[path,body]});if(result?.error)throw Error('ShipSimple could not confirm this helper action.');return result.result;}
async function run(action){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});const carrier=carrierForUrl(tab?.url);if(!carrier)throw Error('Open an official DHL Express, FedEx, UPS or USPS quote tab, then click the helper again.');
  const snapshot=await appRequest('/api/helper/package');if(!snapshot?.snapshotId||Date.now()>=snapshot.expiresAt)throw Error('Prepare the current package in ShipSimple again.');
  if(action==='fill'){bindings.clear(tab.id);const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:fillQuoteFields,args:[snapshot.shipment]});if(result.result?.error)throw Error(result.result.error);if(!result.result?.filled?.length)throw Error('No supported fields were filled. Use this carrier form and price manually.');bindings.bind(tab.id,carrier,snapshot);return {message:result.result.message};}
  bindings.require(tab.id,carrier,snapshot);
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:collectVisibleRateBlocks,args:[snapshot.shipment]});if(result.result?.error)throw Error(result.result.error);
  const candidates=parseRateBlocks(result.result?.blocks,carrier);if(!candidates.length)throw Error('No unambiguous visible service + USD price was found. Use the carrier results manually. The helper will not guess a currency or choose between multiple prices.');
  const capture=await appRequest('/api/helper/capture',{snapshotId:snapshot.snapshotId,carrier,candidates,pageUrl:result.result.pageUrl});return {message:capture.message||`${candidates.length} price option(s) sent to ShipSimple. Open Browser helper there to review the service, exact package and final total.`};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||sender.tab||!['fill','read'].includes(message?.action))return false;run(message.action).then(respond,error=>respond({message:error?.message||'The helper could not confirm that action.'}));return true;});
chrome.tabs.onRemoved.addListener(tabId=>bindings.clear(tabId));
