import {carrierForUrl} from './rate-parser.mjs';
import {readDhlPackageDetails} from './dhl-package-import.mjs';
import {readDhlQuoteDetails} from './dhl-quote-import.mjs';
import {readCarrierQuoteDetails} from './carrier-quote-import.mjs';

/** Each carrier's consent is memory-only and bound to one exact document and counter tab. */
export function createDhlAutoSync({requestAt,chromeApi=globalThis.chrome,now=Date.now}={}){
  const active=new Map(),starting=new Map();
  const names={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
  const base='/api/helper/box-sync/';
  const counterTab=async expected=>{const tabs=await chromeApi.tabs.query({url:'http://127.0.0.1:4173/*'});if(tabs.length!==1||expected!==undefined&&tabs[0].id!==expected)throw Error('Keep the same single ShipSimple counter tab open in this browser. Automatic filling has stopped.');return tabs[0].id;};
  const isActive=binding=>active.get(binding.carrier)===binding;
  const statusFor=tab=>{const carrier=carrierForUrl(tab?.url),binding=active.get(carrier);return {enabled:!!binding&&binding.tabId===tab.id,available:!!carrier,otherTabActive:!!binding&&binding.tabId!==tab.id,connectedCarriers:[...active.values()].filter(item=>item.expiresAt>now()&&item.includeRates).map(item=>item.carrier),...(binding?.tabId===tab.id?{expiresAt:binding.expiresAt,...(binding.includeRates?{includeRates:true}:{})}:{})};};
  const stop=async binding=>{
    if(!binding||binding.stopped)return;binding.stopped=true;if(isActive(binding))active.delete(binding.carrier);
    try{binding.port?.postMessage({type:'stop'});binding.port?.disconnect();}catch{}
    try{await counterTab(binding.counterTabId);await requestAt(binding.counterTabId,base+'stop',{leaseId:binding.leaseId,draftId:binding.draftId});}catch{}
  };
  const leaseFor=(state,binding)=>Array.isArray(state?.connections)?state.connections.find(item=>item.carrier===binding.carrier&&item.lease?.id===binding.leaseId)?.lease:binding.comparison?null:state?.lease;
  const validLease=(state,binding)=>{const lease=leaseFor(state,binding);return state?.draftId===binding.draftId&&(!binding.comparison||state.comparisonReady===true&&Number.isInteger(state.protocolVersion)&&state.protocolVersion>=2&&lease?.comparison===true)&&lease?.id===binding.leaseId&&lease.draftId===binding.draftId&&lease.carrier===binding.carrier&&lease.expiresAt>now()&&(!binding.includeRates||lease.includeRates===true);};
  const current=async binding=>{
    if(!isActive(binding)||binding.expiresAt<=now())throw Error('Automatic filling has stopped. Start it again if needed.');
    await counterTab(binding.counterTabId);
    const state=await requestAt(binding.counterTabId,base+'status');
    if(!validLease(state,binding))throw Error('This customer or shipment changed. Automatic filling has stopped.');
    return state;
  };
  const consume=async(binding,message)=>{
    if(!isActive(binding))return;
    if(message?.leaseId!==binding.leaseId||message?.draftId!==binding.draftId)throw Error('The automatic filling session does not match.');
    if(message.type==='stop'){await stop(binding);return;}
    await current(binding);
    if(message.type==='heartbeat'){
      const result=await requestAt(binding.counterTabId,base+'ping',{leaseId:binding.leaseId,draftId:binding.draftId});
      if(isActive(binding)&&!validLease(result,binding))throw Error('Automatic filling lost its local connection.');
      return;
    }
    if(message.type!=='capture'||!Number.isInteger(message.sequence)||message.sequence<=binding.sequence)return;
    const incomplete=message.state==='incomplete',quote=message.state==='quote';
    if(quote&&!binding.includeRates)throw Error('Automatic carrier prices were not turned on for this tab.');
    if(!incomplete&&(message.carrier!==binding.carrier||carrierForUrl(message.pageUrl)!==binding.carrier||!Array.isArray(message.packages)||message.packages.length<1||message.packages.length>20))throw Error('The automatic carrier box details were unclear.');
    binding.sequence=message.sequence;
    const payload={leaseId:binding.leaseId,draftId:binding.draftId,sequence:message.sequence,...(incomplete?{state:'incomplete',...(typeof message.reason==='string'&&message.reason.trim().length>0&&message.reason.length<=240&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(message.reason)?{reason:message.reason}:{})}:{carrier:binding.carrier,pageUrl:message.pageUrl,packages:message.packages,...(quote?{state:'quote',quote:message.quote}:{})})};
    // A second exact binding check prevents an already queued old-document update.
    if(!isActive(binding))return;
    const result=await requestAt(binding.counterTabId,base+'capture',payload);
    if(!isActive(binding))return;
    if(!validLease(result,binding))throw Error('Automatic filling was stopped by ShipSimple.');
    if(result.accepted!==false)binding.quoteReceipt=quote?{draftId:binding.draftId,sequence:message.sequence,packageCount:message.packages.length}:null;
  };
  chromeApi.runtime.onConnect.addListener(port=>{
    const sender=port.sender,binding=active.get(carrierForUrl(sender?.tab?.url));
    if(port.name!==(binding?.carrier==='dhl'?'shipsimple-dhl-box-sync-v1':'shipsimple-carrier-quote-sync-v1')||!binding||sender?.id!==chromeApi.runtime.id||sender.tab?.id!==binding.tabId||sender.documentId!==binding.documentId||carrierForUrl(sender.tab?.url)!==binding.carrier){try{port.disconnect();}catch{}return;}
    if(binding.port){try{port.disconnect();}catch{}return;}
    binding.port=port;
    port.onMessage.addListener(message=>{binding.queue=binding.queue.then(()=>consume(binding,message)).catch(()=>stop(binding));});
    port.onDisconnect.addListener(()=>{if(isActive(binding))void stop(binding);});
  });
  const approvedHashChange=(binding,url)=>{if(!binding?.includeRates||typeof url!=='string')return false;try{const changed=new URL(url);return changed.origin+changed.pathname===binding.source&&(binding.carrier==='dhl'?['#/rate-and-quote#shipment-type','#/rate-and-quote#delivery-options'].includes(changed.hash):changed.hash!==''&&!/(?:^|[\/#?=&._-])(?:login|logon|signin|checkout|payment|billing|purchase|confirmation|tracking)(?:[\/#?=&._-]|$)/i.test(changed.hash));}catch{return false;}};
  chromeApi.tabs.onUpdated?.addListener((tabId,change)=>{if(change.status==='loading'||change.url){for(const attempt of starting.values())if(attempt.tabId===tabId||attempt.counterTabId===tabId)attempt.cancelled=true;for(const binding of active.values())if((binding.tabId===tabId||binding.counterTabId===tabId)&&!(tabId===binding.tabId&&change.status!=='loading'&&approvedHashChange(binding,change.url)))void stop(binding);}});
  chromeApi.tabs.onRemoved.addListener(tabId=>{for(const attempt of starting.values())if(attempt.tabId===tabId||attempt.counterTabId===tabId)attempt.cancelled=true;for(const binding of active.values())if(binding.tabId===tabId||binding.counterTabId===tabId)void stop(binding);});
  return {
    async receipt(tab,{draftId}={}){const binding=active.get(carrierForUrl(tab?.url));if(!binding||binding.tabId!==tab?.id||binding.draftId!==draftId)return null;try{await current(binding);}catch{await stop(binding);return null;}return binding.quoteReceipt?{...binding.quoteReceipt}:null;},
    async status(tab){await Promise.all([...active.values()].map(async binding=>{try{await current(binding);}catch{await stop(binding);}}));return {ok:true,autoStatus:statusFor(tab)};},
    async start(tab,{includeRates=false}={}){
      if(typeof includeRates!=='boolean')throw Error('Choose whether to copy carrier price estimates using the helper checkbox.');
      const carrier=carrierForUrl(tab?.url),name=names[carrier];
      if(!carrier)throw Error('Open an official DHL, FedEx, UPS or USPS quote form first.');
      if(starting.has(carrier)||[...starting.values()].some(item=>!includeRates||!item.includeRates))throw Error('Automatic filling is already starting. Wait a moment and check the helper again.');
      const previous=active.get(carrier);
      if(previous){if(previous.tabId!==tab.id)throw Error('Automatic filling is already active in another '+names[previous.carrier]+' tab. Turn it off there first.');if(previous.includeRates===includeRates&&previous.carrier===carrier){try{await current(previous);}catch(error){await stop(previous);throw error;}return {ok:true,autoStatus:statusFor(tab)};}}
      if(!includeRates&&[...active.values()].some(item=>item!==previous))throw Error('Keep automatic prices on to compare carriers together. Turn off the other carrier connections before copying box measurements only.');
      const attempt={tabId:tab.id,cancelled:false,includeRates};starting.set(carrier,attempt);let binding;
      try{
      if(attempt.cancelled)throw Error('Automatic filling was stopped before the new connection started.');
      const localId=await counterTab();attempt.counterTabId=localId;
      const state=await requestAt(localId,base+'status');
      if(typeof state?.draftId!=='string'||!state.draftId)throw Error('Open or refresh ShipSimple first, then turn automatic filling on again.');
      if(includeRates&&(!Number.isInteger(state.protocolVersion)||state.protocolVersion<2||!Array.isArray(state.connections)))throw Error('Update the local ShipSimple app before using automatic carrier prices together.');
      if(includeRates&&state.comparisonReady!==true)throw Error('Reload the ShipSimple counter tab before comparing carriers together.');
      // Readiness must be confirmed before retiring any existing box writer.
      if(previous)await stop(previous);
      // Price comparison treats ShipSimple's boxes as the common shipment. Stop
      // any legacy box-only writer before connecting independent quote readers.
      if(includeRates)for(const legacy of [...active.values()])if(!legacy.includeRates)await stop(legacy);
      if(attempt.cancelled)throw Error('Automatic filling was stopped before the new connection started.');
      const started=await requestAt(localId,base+'start',{draftId:state.draftId,...(carrier!=='dhl'?{carrier}:{}),...(includeRates?{includeRates:true,comparison:true}:{})}),lease=Array.isArray(started?.connections)?started.connections.find(item=>item.carrier===carrier)?.lease:started?.lease;
      if(!lease||typeof lease.id!=='string'||lease.draftId!==state.draftId||lease.carrier!==carrier||!Number.isFinite(lease.expiresAt)||lease.expiresAt<=now())throw Error('ShipSimple could not start automatic filling.');
      const sourceUrl=new URL(tab.url);
      binding={carrier,tabId:tab.id,counterTabId:localId,leaseId:lease.id,draftId:state.draftId,expiresAt:lease.expiresAt,documentId:null,sequence:0,queue:Promise.resolve(),port:null,includeRates,comparison:includeRates,source:sourceUrl.origin+sourceUrl.pathname};
      if(includeRates&&started.comparisonReady!==true)throw Error('Reload the ShipSimple counter tab before comparing carriers together.');
      if(includeRates&&(lease.includeRates!==true||!validLease(started,binding)))throw Error('Update the local ShipSimple app before using automatic carrier prices together.');
      if(attempt.cancelled)throw Error('The carrier tab changed while starting. Turn automatic filling on again on the package form.');
      active.set(carrier,binding);
        const [checked]=await chromeApi.scripting.executeScript({target:{tabId:tab.id},world:'ISOLATED',func:carrier==='dhl'?readDhlPackageDetails:readCarrierQuoteDetails,...(carrier==='dhl'?(includeRates?{args:[{mode:'install'}]}:{}):{args:[{mode:'packages'}]})});
        if(!checked?.documentId)throw Error('The browser could not identify this carrier document. Reload the helper and try again.');
        // Quote mode can start before its supported fields/results are ready; the watcher stays paused.
        if(checked.result?.error&&!includeRates)throw Error(checked.result.error);
        if(!isActive(binding)||attempt.cancelled)throw Error('The carrier tab changed while starting automatic filling.');
        binding.documentId=checked.documentId;
        const [result]=await chromeApi.scripting.executeScript({target:{tabId:tab.id,documentIds:[binding.documentId]},world:'ISOLATED',func:carrier==='dhl'?(includeRates?readDhlQuoteDetails:readDhlPackageDetails):readCarrierQuoteDetails,args:[{mode:'watch',leaseId:binding.leaseId,draftId:binding.draftId,expiresAt:binding.expiresAt,...(carrier!=='dhl'?{includeRates}:{})}]});
        if(!isActive(binding)||!result?.result?.watching)throw Error(result?.result?.error||'Automatic filling did not start. Keep the carrier quote form visible and try again.');
        return {ok:true,autoStatus:statusFor(tab),message:includeRates?'Automatic '+name+' price comparison is on for this tab and current customer, for up to 10 minutes. Other connected carriers keep working. Keep a fresh quote for every box visible. ShipSimple compares matching shipment totals with your saved markup; incomplete pages wait.':'Automatic box copying is on for this '+name+' tab and current customer, for up to 10 minutes. Check the measurements in ShipSimple.'};
      }catch(error){if(binding)await stop(binding);throw error;}finally{if(starting.get(carrier)===attempt)starting.delete(carrier);}
    },
    async stop(tab){const carrier=carrierForUrl(tab?.url),attempt=starting.get(carrier),binding=active.get(carrier);if(attempt?.tabId===tab.id)attempt.cancelled=true;if(binding&&binding.tabId!==tab.id)throw Error('Turn off automatic filling in the carrier tab where it was started.');await stop(binding);return {ok:true,autoStatus:statusFor(tab),message:names[carrier]+' automatic copying is off. Other connected carriers keep working. Your ShipSimple box measurements remain.'};}
  };
}
