import {carrierForUrl} from './rate-parser.mjs';
import {readDhlPackageDetails} from './dhl-package-import.mjs';
import {readDhlQuoteDetails} from './dhl-quote-import.mjs';

/** Consent is deliberately memory-only and bound to one carrier document and counter tab. */
export function createDhlAutoSync({requestAt,chromeApi=globalThis.chrome,now=Date.now}={}){
  let active=null,starting=null;
  const base='/api/helper/box-sync/';
  const counterTab=async expected=>{const tabs=await chromeApi.tabs.query({url:'http://127.0.0.1:4173/*'});if(tabs.length!==1||expected!==undefined&&tabs[0].id!==expected)throw Error('Keep the same single ShipSimple counter tab open in this browser. Automatic filling has stopped.');return tabs[0].id;};
  const statusFor=tab=>({enabled:!!active&&active.tabId===tab.id,available:carrierForUrl(tab.url)==='dhl',otherTabActive:!!active&&active.tabId!==tab.id,...(active?.tabId===tab.id?{expiresAt:active.expiresAt,...(active.includeRates?{includeRates:true}:{})}:{})});
  const stop=async(binding=active)=>{
    if(!binding)return;if(active===binding)active=null;
    try{binding.port?.postMessage({type:'stop'});binding.port?.disconnect();}catch{}
    try{await counterTab(binding.counterTabId);await requestAt(binding.counterTabId,base+'stop',{leaseId:binding.leaseId,draftId:binding.draftId});}catch{}
  };
  const validLease=(state,binding)=>state?.draftId===binding.draftId&&state?.lease?.id===binding.leaseId&&state.lease.draftId===binding.draftId&&state.lease.carrier==='dhl'&&state.lease.expiresAt>now();
  const current=async binding=>{
    if(active!==binding||binding.expiresAt<=now())throw Error('Automatic filling has stopped. Start it again if needed.');
    await counterTab(binding.counterTabId);
    const state=await requestAt(binding.counterTabId,base+'status');
    if(!validLease(state,binding))throw Error('This customer or shipment changed. Automatic filling has stopped.');
    return state;
  };
  const consume=async(binding,message)=>{
    if(active!==binding)return;
    if(message?.leaseId!==binding.leaseId||message?.draftId!==binding.draftId)throw Error('The automatic filling session does not match.');
    if(message.type==='stop'){await stop(binding);return;}
    await current(binding);
    if(message.type==='heartbeat'){
      const result=await requestAt(binding.counterTabId,base+'ping',{leaseId:binding.leaseId,draftId:binding.draftId});
      if(active===binding&&!validLease(result,binding))throw Error('Automatic filling lost its local connection.');
      return;
    }
    if(message.type!=='capture'||!Number.isInteger(message.sequence)||message.sequence<=binding.sequence)return;
    const incomplete=message.state==='incomplete',quote=message.state==='quote';
    if(quote&&!binding.includeRates)throw Error('Automatic DHL prices were not turned on for this tab.');
    if(!incomplete&&(message.carrier!=='dhl'||carrierForUrl(message.pageUrl)!=='dhl'||!Array.isArray(message.packages)||message.packages.length<1||message.packages.length>20))throw Error('The automatic DHL box details were unclear.');
    binding.sequence=message.sequence;
    const payload={leaseId:binding.leaseId,draftId:binding.draftId,sequence:message.sequence,...(incomplete?{state:'incomplete'}:{carrier:'dhl',pageUrl:message.pageUrl,packages:message.packages,...(quote?{state:'quote',quote:message.quote}:{})})};
    // A second exact binding check prevents an already queued old-document update.
    if(active!==binding)return;
    const result=await requestAt(binding.counterTabId,base+'capture',payload);
    if(active!==binding)return;
    if(!validLease(result,binding))throw Error('Automatic filling was stopped by ShipSimple.');
  };
  chromeApi.runtime.onConnect.addListener(port=>{
    const binding=active,sender=port.sender;
    if(port.name!=='shipsimple-dhl-box-sync-v1'||!binding||sender?.id!==chromeApi.runtime.id||sender.tab?.id!==binding.tabId||sender.documentId!==binding.documentId||carrierForUrl(sender.tab?.url)!=='dhl'){try{port.disconnect();}catch{}return;}
    if(binding.port){try{port.disconnect();}catch{}return;}
    binding.port=port;
    port.onMessage.addListener(message=>{binding.queue=binding.queue.then(()=>consume(binding,message)).catch(()=>stop(binding));});
    port.onDisconnect.addListener(()=>{if(active===binding)void stop(binding);});
  });
  const approvedHashChange=(binding,url)=>{if(!binding?.includeRates||typeof url!=='string')return false;try{const changed=new URL(url);return changed.origin+changed.pathname===binding.source&&['#/rate-and-quote#shipment-type','#/rate-and-quote#delivery-options'].includes(changed.hash);}catch{return false;}};
  chromeApi.tabs.onUpdated?.addListener((tabId,change)=>{if(change.status==='loading'||change.url){if(starting&&(starting.tabId===tabId||starting.counterTabId===tabId))starting.cancelled=true;if(active&&(active.tabId===tabId||active.counterTabId===tabId)&&!(tabId===active.tabId&&change.status!=='loading'&&approvedHashChange(active,change.url)))void stop(active);}});
  chromeApi.tabs.onRemoved.addListener(tabId=>{if(starting?.tabId===tabId)starting.cancelled=true;if(active&&(active.tabId===tabId||active.counterTabId===tabId))void stop(active);});
  return {
    async status(tab){const binding=active;if(binding)try{await current(binding);}catch{await stop(binding);}return {ok:true,autoStatus:statusFor(tab)};},
    async start(tab,{includeRates=false}={}){
      if(typeof includeRates!=='boolean')throw Error('Choose whether to copy DHL price estimates using the helper checkbox.');
      if(carrierForUrl(tab?.url)!=='dhl')throw Error('Open the official MyDHL Express package form first.');
      if(starting)throw Error('Automatic filling is already starting. Wait a moment and check the helper again.');
      const previous=active;
      if(previous){if(previous.tabId!==tab.id)throw Error('Automatic filling is already active in another DHL tab. Turn it off there first.');if(previous.includeRates===includeRates)return {ok:true,autoStatus:statusFor(tab)};}
      const attempt={tabId:tab.id,cancelled:false};starting=attempt;let binding;
      try{
      if(previous)await stop(previous);
      if(attempt.cancelled)throw Error('Automatic filling was stopped before the new connection started.');
      const localId=await counterTab(),state=await requestAt(localId,base+'status');
      attempt.counterTabId=localId;
      if(typeof state?.draftId!=='string'||!state.draftId)throw Error('Open or refresh ShipSimple first, then turn automatic filling on again.');
      const started=await requestAt(localId,base+'start',{draftId:state.draftId,...(includeRates?{includeRates:true}:{})}),lease=started?.lease;
      if(!lease||typeof lease.id!=='string'||lease.draftId!==state.draftId||lease.carrier!=='dhl'||!Number.isFinite(lease.expiresAt)||lease.expiresAt<=now())throw Error('ShipSimple could not start automatic filling.');
      const sourceUrl=new URL(tab.url);
      binding={tabId:tab.id,counterTabId:localId,leaseId:lease.id,draftId:state.draftId,expiresAt:lease.expiresAt,documentId:null,sequence:0,queue:Promise.resolve(),port:null,includeRates,source:sourceUrl.origin+sourceUrl.pathname};
      if(includeRates&&lease.includeRates!==true)throw Error('Update the local ShipSimple app before using automatic DHL prices.');
      if(attempt.cancelled)throw Error('The DHL tab changed while starting. Turn automatic filling on again on the package form.');
      active=binding;
        const [checked]=await chromeApi.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:readDhlPackageDetails,...(includeRates?{args:[{mode:'install'}]}:{})});
        if(!checked?.documentId)throw Error('The browser could not identify this DHL document. Reload the helper and try again.');
        if(checked.result?.error)throw Error(checked.result.error);
        if(active!==binding||attempt.cancelled)throw Error('The DHL tab changed while starting automatic filling.');
        binding.documentId=checked.documentId;
        const [result]=await chromeApi.scripting.executeScript({target:{tabId:tab.id,documentIds:[binding.documentId]},world:'ISOLATED',func:includeRates?readDhlQuoteDetails:readDhlPackageDetails,args:[{mode:'watch',leaseId:binding.leaseId,draftId:binding.draftId,expiresAt:binding.expiresAt}]});
        if(active!==binding||!result?.result?.watching)throw Error(result?.result?.error||'Automatic filling did not start. Keep the DHL package form visible and try again.');
        return {ok:true,autoStatus:statusFor(tab),message:includeRates?'Automatic DHL box details and USD rate estimates are on for this tab and current customer, for up to 10 minutes. Check the shipping details and customer price in ShipSimple.':'Automatic filling is on for this DHL tab and current customer, for up to 10 minutes. Check the measurements in ShipSimple.'};
      }catch(error){if(binding)await stop(binding);throw error;}finally{if(starting===attempt)starting=null;}
    },
    async stop(tab){if(starting?.tabId===tab.id)starting.cancelled=true;if(active&&active.tabId!==tab.id)throw Error('Turn off automatic filling in the DHL tab where it was started.');await stop(active);return {ok:true,autoStatus:statusFor(tab),message:'Automatic filling is off. Your last applied box measurements remain in ShipSimple.'};}
  };
}
