export const COUNTER_ORIGIN='http://127.0.0.1:4173';
export const ENTER_ONCE_ORIGINS=Object.freeze(['https://mydhl.express.dhl/*','https://www.fedex.com/*','https://www.ups.com/*','https://wwwapps.ups.com/*','https://cns.usps.com/*','https://cnsb.usps.com/*']);
const carrierOrigins=Object.freeze({dhl:Object.freeze(ENTER_ONCE_ORIGINS.slice(0,1)),fedex:Object.freeze(ENTER_ONCE_ORIGINS.slice(1,2)),ups:Object.freeze(ENTER_ONCE_ORIGINS.slice(2,4)),usps:Object.freeze(ENTER_ONCE_ORIGINS.slice(4,6))});
export function quoteEntryOrigins(carrier){return carrier===undefined?[...ENTER_ONCE_ORIGINS]:Object.hasOwn(carrierOrigins,carrier)?[...carrierOrigins[carrier]]:[];}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,plan=/^[a-f0-9]{48}$/;
export function isCounterUrl(value){try{const url=new URL(value);return url.origin===COUNTER_ORIGIN&&!url.username&&!url.password&&['/','/index.html'].includes(url.pathname);}catch{return false;}}
export async function requireCounterTab(tabs, expectedId) {
  const localTabs = await tabs.query({url: COUNTER_ORIGIN + '/*'});
  const registers = localTabs.filter(tab => isCounterUrl(tab.url));
  if (!registers.length) throw Error('Open the ToughShip register at ' + COUNTER_ORIGIN + ' in this browser.');
  if (registers.length > 1) throw Error('Keep one ToughShip register tab open. You can leave the kiosk and customer display open.');
  const tabId = registers[0].id;
  if (!Number.isInteger(tabId) || (expectedId !== undefined && expectedId !== tabId)) {
    throw Error('The original register tab changed. Open the shipment there and try again.');
  }
  return tabId;
}
export function validQuoteEntryAction(message){
  if(!message||typeof message!=='object'||Array.isArray(message)||!['quote-all-start','quote-all-status','quote-all-stop','quote-all-ping'].includes(message.action)||!uuid.test(message.requestId))return false;
  const scoped=Object.hasOwn(message,'carrier');
  if(scoped&&(message.action==='quote-all-stop'||!Object.hasOwn(carrierOrigins,message.carrier)))return false;
  const keys=[...(message.action==='quote-all-start'?['action','requestId','planId','draftId']:['action','requestId']),...(scoped?['carrier']:[])];
  return Object.keys(message).length===keys.length&&Object.keys(message).every(key=>keys.includes(key))&&(message.action!=='quote-all-start'||plan.test(message.planId)&&uuid.test(message.draftId));
}
export function validQuoteRunnerCheck(message){return !!message&&typeof message==='object'&&!Array.isArray(message)&&message.action==='quote-runner-check'&&uuid.test(message.runId)&&['dhl','fedex','ups','usps'].includes(message.carrier)&&Object.keys(message).length===3&&Object.keys(message).every(key=>['action','runId','carrier'].includes(key));}
export function publicQuoteEntryStatus(value){
  const carriers=['dhl','fedex','ups','usps'],states=['waiting','filling','getting_quote','copied','needs_attention','stopped'],phases=['idle','running','finished','stopped','setup_needed'];
  if(!value||!phases.includes(value.phase)||!Array.isArray(value.carriers)||value.carriers.length!==4)return null;
  if(!value.carriers.every((item,index)=>item?.carrier===carriers[index]&&states.includes(item.state)&&typeof item.message==='string'&&item.message.length<=240&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(item.message)))return null;
  return {helperVersion:'0.9.1',permissionsReady:value.permissionsReady===true,runId:typeof value.runId==='string'&&uuid.test(value.runId)?value.runId:null,phase:value.phase,carriers:value.carriers.map(({carrier,state,message})=>({carrier,state,message})),expiresAt:Number.isFinite(value.expiresAt)?value.expiresAt:null};
}
