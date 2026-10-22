import {carrierForUrl} from './rate-parser.mjs';
import {advanceCarrierQuote} from './quote-form-tools.mjs';
import {advanceDhlQuickQuote} from './dhl-quote-form.mjs';
import {readDhlQuoteDetails} from './dhl-quote-import.mjs';
import {readCarrierQuoteDetails} from './carrier-quote-import.mjs';
import {COUNTER_ORIGIN,ENTER_ONCE_ORIGINS,quoteEntryOrigins,isCounterUrl,publicQuoteEntryStatus} from './quote-entry-protocol.mjs';

const CARRIERS=['dhl','fedex','ups','usps'],NAMES={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const adapterMessage=(value,fallback)=>{const message=typeof value==='string'?value.normalize('NFKC').trim():'';return message.length>0&&message.length<=240&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(message)?message:fallback;};
const URLS={dhl:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote#shipment-type',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/us/en/shipping/quote',usps:'https://cns.usps.com/'};
export function safeQuoteUrl(value,carrier){
  if(carrierForUrl(value)!==carrier)return false;
  const url=new URL(value),path=url.pathname+url.search+url.hash;
  if(/(?:^|[\/#!?=&._-])(?:login|logon|signin|sign-in|register|captcha|checkout|payment|billing|purchase|confirmation|tracking|history|print|cancel|void|refund)(?:[\/#!?=&._-]|$)/i.test(path))return false;
  return carrier==='dhl'?/^\/[a-z]{2}\/[a-z]{2}\/(?:ship|shipment|home)\.html$/i.test(url.pathname)&&/rate-and-quote/.test(url.hash):carrier==='fedex'?/^\/en-us\/online\/rating\.html$/i.test(url.pathname):carrier==='ups'?/^\/(?:ship\/(?:guest|basic)(?:\/|$)|us\/en\/shipping\/quote\/?$)/i.test(url.pathname):/^\/(?:labelInformation|createLabel|shipping|label|label-manager|ship|m\.action)(?:\.shtml|\.action|\/|$)/i.test(url.pathname);
}

/** Memory-only, bounded quote entry. All mutations follow a fresh exact local plan check. */
export function createQuoteRunner({requestAt,autoSync,chromeApi=globalThis.chrome,advance=advanceCarrierQuote,advanceDhl=advanceDhlQuickQuote,now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),uuid=()=>crypto.randomUUID(),maxWaitMs=60000,stepDelay=750}={}){
  let run=null,starting=false,startGeneration=0,startingCounterTabId=null;
  const managed=new Map();
  const permissionsReady=async carrier=>{try{const origins=quoteEntryOrigins(carrier);return origins.length>0&&await chromeApi.permissions.contains({origins});}catch{return false;}};
  const blank=(phase,ready,selected)=>publicQuoteEntryStatus({phase,permissionsReady:ready,runId:null,expiresAt:null,carriers:CARRIERS.map(carrier=>({carrier,state:selected&&selected!==carrier?'stopped':'waiting',message:selected&&selected!==carrier?'Not selected for this request.':ready?'Ready when you choose Fill carrier forms & get quotes in ShipSimple.':'Enable enter-once quotes using the helper button.'}))});
  const snapshot=(ready,selected)=>run?publicQuoteEntryStatus({...run,permissionsReady:ready,carriers:CARRIERS.map(carrier=>({carrier,...run.states.get(carrier)}))}):blank(ready?'idle':'setup_needed',ready,selected);
  const set=(binding,state,message)=>{if(run===binding.run&&!binding.stopped)binding.run.states.set(binding.carrier,{state,message});};
  const stopBinding=async(binding,message='This carrier stopped. Check its quote page before trying again.')=>{
    if(!binding||binding.stopped)return;binding.stopped=true;
    if(run===binding.run)binding.run.states.set(binding.carrier,{state:'stopped',message});
    try{if(binding.tabId!==undefined)await autoSync.stop({id:binding.tabId,url:binding.url||URLS[binding.carrier]});}catch{}
  };
  const stopRun=async(current=run,message='Automatic quote entry stopped. Your shipment stays in ShipSimple.')=>{
    if(!current||current.stopped)return;current.stopped=true;current.phase='stopped';
    for(const carrier of current.selectedCarriers)current.states.set(carrier,{state:'stopped',message});
    await Promise.allSettled([...current.bindings.values()].map(binding=>stopBinding(binding,message)));
  };
  const counter=async expected=>{const tabs=await chromeApi.tabs.query({url:COUNTER_ORIGIN+'/*'});if(tabs.length!==1||tabs[0].id!==expected||tabs[0].url&&!isCounterUrl(tabs[0].url))throw Error('counter');return expected;};
  const fetchPlan=async current=>{
    if(run!==current||current.stopped||current.expiresAt<=now())throw Error('stopped');
    await counter(current.counterTabId);
    const plan=await requestAt(current.counterTabId,'/api/helper/quote-entry?planId='+current.planId+'&capability=enter-once-v1');
    if(run!==current||current.stopped||plan?.id!==current.planId||plan.draftId!==current.draftId||plan.snapshotId!==current.snapshotId||plan.packageCount!==current.packageCount||!Number.isFinite(plan.expiresAt)||plan.expiresAt<=now()||plan.expiresAt!==current.expiresAt||!plan.shipment)throw Error('changed');
    return plan;
  };
  const current=async(binding,{mutation=false}={})=>{
    if(binding.stopped||run!==binding.run)throw Error('stopped');
    if(binding.deadline<=now())throw Error('timeout');
    const plan=await fetchPlan(binding.run);
    if(mutation&&!await permissionsReady(binding.run.selectedCarrier))throw Error('permission');
    if(binding.stopped||run!==binding.run)throw Error('stopped');
    if(binding.deadline<=now())throw Error('timeout');
    if(binding.tabId!==undefined){const tab=await chromeApi.tabs.get(binding.tabId);if(!tab||!safeQuoteUrl(tab.url,binding.carrier))throw Error('page');binding.url=tab.url;}
    return plan;
  };
  const attention=async(binding,message)=>{
    if(run!==binding.run||binding.stopped)return;
    set(binding,'needs_attention',message);binding.finished=true;
  };
  const waitPage=async binding=>{
    const deadline=Math.min(now()+maxWaitMs,binding.deadline,binding.run.expiresAt);let iterations=0;
    while(now()<deadline&&iterations++<90){await current(binding);const tab=await chromeApi.tabs.get(binding.tabId);if(tab.status!=='loading')return tab;binding.documentId=null;await sleep(stepDelay);}
    throw Error('timeout');
  };
  const script=async(binding,func,args,{mutation=false}={})=>{
    if(mutation&&!binding.documentId)await script(binding,function quoteEntryDocument(){return true;},[]);
    let plan=await current(binding,{mutation});
    if(mutation&&++binding.steps>(binding.carrier==='dhl'?24:12))throw Error('limit');
    if(mutation)plan=await fetchPlan(binding.run);
    if(binding.deadline<=now())throw Error('timeout');
    const expectedDocument=binding.documentId,navigationVersion=binding.navigationVersion;
    const checked=await chromeApi.scripting.executeScript({target:{tabId:binding.tabId,...(expectedDocument?{documentIds:[expectedDocument]}:{})},world:'ISOLATED',func,args:typeof args==='function'?args(plan):args});
    if(binding.stopped||run!==binding.run)throw Error('stopped');
    if(checked.length!==1||!checked[0]?.documentId)throw Error('document');
    if(expectedDocument&&checked[0].documentId!==expectedDocument)throw Error('document');
    if(binding.navigationVersion===navigationVersion)binding.documentId=checked[0].documentId;
    else if(binding.allowQuoteNavigation)binding.documentId=null;
    else throw Error('document');
    await current(binding);
    return checked[0].result;
  };
  const readQuote=binding=>script(binding,binding.carrier==='dhl'?readDhlQuoteDetails:readCarrierQuoteDetails,[{mode:'read'}]);
  const quoteComplete=result=>!result?.error&&result?.carrier&&Array.isArray(result.packages)&&result.packages.length>0&&result.quote&&Array.isArray(result.quote.candidates)&&result.quote.candidates.length>0;
  const pickTab=async binding=>{
    await current(binding,{mutation:true});
    const tabs=await chromeApi.tabs.query({url:ENTER_ONCE_ORIGINS.filter(pattern=>carrierForUrl(pattern.replace('*',''))===binding.carrier)});
    const own=managed.get(binding.carrier),existing=tabs.filter(tab=>carrierForUrl(tab.url)===binding.carrier);
    if(existing.length>1){await attention(binding,'More than one '+NAMES[binding.carrier]+' tab is open. Keep one quote tab and try again.');return false;}
    let tab=existing[0];
    if(own&&tab?.id!==own)managed.delete(binding.carrier);
    if(tab&&!safeQuoteUrl(tab.url,binding.carrier)){await attention(binding,'Open the '+NAMES[binding.carrier]+' quote form and sign in there, then try again in ShipSimple.');return false;}
    if(!tab){await current(binding,{mutation:true});binding.allowQuoteNavigation=true;tab=await chromeApi.tabs.create({url:URLS[binding.carrier],active:false});managed.set(binding.carrier,tab.id);}
    if(binding.stopped||run!==binding.run)return false;
    binding.tabId=tab.id;binding.url=tab.url||URLS[binding.carrier];
    if(!safeQuoteUrl(binding.url,binding.carrier))throw Error('page');
    return true;
  };
  const worker=async binding=>{
    try{
      if(!await pickTab(binding))return;
      await waitPage(binding);
      binding.allowQuoteNavigation=false;
      await current(binding,{mutation:true});
      await autoSync.stop({id:binding.tabId,url:binding.url});
      // Bind the exact document before the first mutating adapter is injected.
      await script(binding,function quoteEntryDocument(){return true;},[]);
      set(binding,'filling','Filling the route and every supported box. No label is being bought.');
      const adapter=binding.carrier==='dhl'?advanceDhl:advance;
      let filled,fillAttempts=0;const fillDeadline=Math.min(now()+maxWaitMs,binding.deadline,binding.run.expiresAt);
      do{
        binding.allowQuoteNavigation=binding.carrier==='dhl';
        filled=await script(binding,adapter,plan=>[plan.shipment,{carrier:binding.carrier,scope:'shipment',phase:'fill',runId:binding.run.runId}],{mutation:true});
        if(binding.carrier!=='dhl'||!['progress','waiting'].includes(filled?.state))break;
        if(filled.state==='progress'&&!['address-details','shipment-type','delivery-options'].includes(filled.stage))throw Error('stage');
        await sleep(stepDelay);await waitPage(binding);
      }while(++fillAttempts<8&&now()<fillDeadline);
      binding.allowQuoteNavigation=false;
      if(filled?.state!=='filled'||filled.complete!==true){await attention(binding,adapterMessage(filled?.message,'This '+NAMES[binding.carrier]+' form needs a check. Open its tab and finish any sign-in or unsupported fields.'));return;}
      // A rate still visible before submission could belong to an older request.
      // Require its removal before asking the exact quote button for fresh rates.
      if(quoteComplete(await readQuote(binding))){await attention(binding,'The carrier still shows an earlier quote. Clear its old quote, then try again.');return;}
      set(binding,'getting_quote','Requesting a fresh quote for the complete shipment.');
      binding.allowQuoteNavigation=true;
      const submitted=await script(binding,adapter,plan=>[plan.shipment,{carrier:binding.carrier,scope:'shipment',phase:'submit',runId:binding.run.runId}],{mutation:true});
      if(submitted?.submitted!==true||submitted.complete!==true){await attention(binding,adapterMessage(submitted?.message,'Check the '+NAMES[binding.carrier]+' form. Its supported quote button was not ready.'));return;}
      await waitPage(binding);
      const deadline=Math.min(now()+maxWaitMs,binding.deadline,binding.run.expiresAt);let attempts=0,ready=false;
      if(binding.carrier==='dhl'){
        let finalized,finalizeAttempts=0;
        do{
          finalized=await script(binding,adapter,plan=>[plan.shipment,{carrier:'dhl',scope:'shipment',phase:'finalize',runId:binding.run.runId}],{mutation:true});
          if(finalized?.state==='filled'&&finalized.complete===true)break;
          if(!['progress','waiting'].includes(finalized?.state)){await attention(binding,adapterMessage(finalized?.message,'Check the DHL shipping date before receiving its quote.'));return;}
          await sleep(stepDelay);await waitPage(binding);
        }while(++finalizeAttempts<14&&now()<deadline);
        if(finalized?.state!=='filled'||finalized.complete!==true){await attention(binding,'The DHL shipping date is not ready yet. Open its quote tab and check the selected date.');return;}
      }
      while(now()<deadline&&attempts++<90){
        const quote=await readQuote(binding);
        if(quoteComplete(quote)&&quote.carrier===binding.carrier&&quote.packages.length===binding.run.packageCount){ready=true;break;}
        await sleep(stepDelay);
      }
      if(!ready){await attention(binding,'A complete matching USD quote is not visible yet. Open this carrier tab and check its form.');return;}
      await current(binding,{mutation:true});
      const tab=await chromeApi.tabs.get(binding.tabId),started=await autoSync.start(tab,{includeRates:true});
      if(!started?.ok||started.autoStatus?.enabled!==true)throw Error('reader');
      binding.readerStarted=true;
      // Report copied only after the normal strict importer accepted a matching
      // pending quote. Merely attaching a watcher is not successful collection.
      const captureDeadline=Math.min(now()+15000,binding.deadline,binding.run.expiresAt);let captured=false,checks=0;
      while(now()<captureDeadline&&checks++<24){
        await current(binding);
        const state=await requestAt(binding.run.counterTabId,'/api/helper/box-sync/status');
        const connection=state?.connections?.find(item=>item.carrier===binding.carrier);
        if(state?.draftId!==binding.run.draftId||state?.comparisonReady!==true)throw Error('changed');
        if(connection?.pending?.state==='quote'&&connection.pending.carrier===binding.carrier&&connection.pending.packageCount===binding.run.packageCount){captured=true;break;}
        // The counter can acknowledge before this poll. A memory-only receipt
        // proves that the normal strict backend accepted this reader's quote.
        const receipt=await autoSync.receipt?.(tab,{draftId:binding.run.draftId});
        if(receipt?.sequence>0&&receipt.packageCount===binding.run.packageCount){captured=true;break;}
        await sleep(stepDelay);
      }
      if(captured)set(binding,'copied','Carrier quote received. Check the service and shipment in ShipSimple.');
      else await attention(binding,'The quote is visible. Check its price in ShipSimple; the normal comparison reader is connected.');
      binding.finished=true;
    }catch{
      if(run!==binding.run||binding.stopped)return;
      // Never expose a page error, URL, shipment field or backend error text.
      try{await fetchPlan(binding.run);}catch{await stopRun(binding.run,'The shipment changed or is no longer ready. Start again in ShipSimple.');return;}
      await attention(binding,'This carrier paused safely. Open its tab, check the quote form, then try again.');
    }finally{binding.allowQuoteNavigation=false;}
  };
  chromeApi.tabs.onRemoved.addListener(tabId=>{if(startingCounterTabId===tabId)startGeneration++;for(const [carrier,id]of managed)if(id===tabId)managed.delete(carrier);if(!run)return;if(run.counterTabId===tabId){void stopRun();return;}for(const binding of run.bindings.values())if(binding.tabId===tabId)void stopBinding(binding,'This carrier tab closed. Start again if you need its quote.');});
  chromeApi.tabs.onUpdated?.addListener((tabId,change)=>{
    if(change.status!=='loading'&&!change.url)return;
    if(startingCounterTabId===tabId)startGeneration++;
    if(!run||run.stopped)return;
    if(tabId===run.counterTabId){void stopRun();return;}
    for(const binding of run.bindings.values())if(binding.tabId===tabId){
      if(change.url&&!safeQuoteUrl(change.url,binding.carrier)||change.status==='loading'&&!binding.allowQuoteNavigation)void stopBinding(binding,'This carrier page changed. Check its quote form and start again.');
      else if(change.status==='loading'){binding.documentId=null;binding.navigationVersion++;}
    }
  });
  return {
    async authorizeMutation(message,sender){
      const currentRun=run,binding=currentRun?.bindings.get(message.carrier);
      if(!currentRun||currentRun.stopped||currentRun.phase!=='running'||message.runId!==currentRun.runId||!binding||binding.stopped||binding.finished||sender?.frameId!==0||sender.tab?.id!==binding.tabId||sender.documentId!==binding.documentId||!binding.documentId||!safeQuoteUrl(sender.url,binding.carrier)||!safeQuoteUrl(sender.tab?.url,binding.carrier))return {ok:false};
      try{
        await current(binding,{mutation:true});
        await fetchPlan(currentRun);
        return {ok:run===currentRun&&!currentRun.stopped&&!binding.stopped&&!binding.finished&&sender.documentId===binding.documentId};
      }catch{await stopRun(currentRun,'The shipment changed or quote entry stopped. Start again in ShipSimple.');return {ok:false};}
    },
    async start(message,counterTabId){
      if(message.carrier!==undefined&&!CARRIERS.includes(message.carrier))return {ok:false,status:blank('idle',false),message:'Choose a listed carrier in ShipSimple.'};
      if(starting)return {ok:false,status:snapshot(true),message:'Quote entry is already starting. Wait a moment.'};
      starting=true;startingCounterTabId=counterTabId;const generation=++startGeneration,ensureStarting=()=>{if(generation!==startGeneration)throw Error('start-cancelled');};
      try{
        const ready=await permissionsReady(message.carrier);ensureStarting();if(!ready)return {ok:false,status:blank('setup_needed',false,message.carrier),message:'Open the helper and enable enter-once quotes for the selected carrier websites first.'};
        await counter(counterTabId);
        ensureStarting();
        const plan=await requestAt(counterTabId,'/api/helper/quote-entry?planId='+message.planId+'&capability=enter-once-v1');
        ensureStarting();
        if(plan?.id!==message.planId||plan.draftId!==message.draftId||typeof plan.snapshotId!=='string'||!Number.isInteger(plan.packageCount)||plan.packageCount<1||plan.packageCount>20||!Number.isFinite(plan.expiresAt)||plan.expiresAt<=now()||plan.expiresAt>now()+600000||!plan.shipment)throw Error('plan');
        const state=await requestAt(counterTabId,'/api/helper/box-sync/status');
        ensureStarting();
        if(state?.draftId!==plan.draftId||state?.comparisonReady!==true||!Number.isInteger(state.protocolVersion)||state.protocolVersion<2||!Array.isArray(state.connections))throw Error('comparison');
        if(run)await stopRun();
        ensureStarting();
        const selectedCarriers=message.carrier?[message.carrier]:CARRIERS;
        const next={runId:uuid(),planId:plan.id,draftId:plan.draftId,snapshotId:plan.snapshotId,packageCount:plan.packageCount,expiresAt:plan.expiresAt,counterTabId,selectedCarrier:message.carrier,selectedCarriers,phase:'running',stopped:false,states:new Map(CARRIERS.map(carrier=>[carrier,{state:selectedCarriers.includes(carrier)?'waiting':'stopped',message:selectedCarriers.includes(carrier)?'Waiting for its quote form.':'Not selected for this request.'}])),bindings:new Map()};
        run=next;
        for(const carrier of selectedCarriers)next.bindings.set(carrier,{run:next,carrier,steps:0,deadline:Math.min(now()+120000,next.expiresAt),stopped:false,documentId:null,navigationVersion:0,finished:false,readerStarted:false});
        void Promise.allSettled([...next.bindings.values()].map(worker)).then(()=>{if(run===next&&!next.stopped)next.phase='finished';});
        return {ok:true,status:snapshot(true),message:'Checking '+(message.carrier?NAMES[message.carrier]:'all four carrier forms')+'. Sign-in and unsupported screens pause for your review.'};
      }catch{return {ok:false,status:snapshot(true),message:'The shipment is not ready. Check ShipSimple and try again.'};}
      finally{starting=false;startingCounterTabId=null;}
    },
    async status(counterTabId,selected){
      const ready=await permissionsReady(selected);
      if(run&&run.counterTabId!==counterTabId)return {ok:false,status:blank(ready?'idle':'setup_needed',ready,selected),message:'Keep the same ShipSimple counter tab open.'};
      if(run&&!run.stopped)try{await fetchPlan(run);if(!await permissionsReady(run.selectedCarrier))await stopRun(run,'Carrier website access was removed. Enable it again using the helper.');}catch{await stopRun(run,'The shipment changed or is no longer ready. Start again in ShipSimple.');}
      return {ok:true,status:snapshot(ready,selected),message:'Carrier quote progress is ready.'};
    },
    async stop(counterTabId){if(run&&run.counterTabId!==counterTabId||startingCounterTabId!==null&&startingCounterTabId!==counterTabId)return {ok:false,status:blank('idle',await permissionsReady()),message:'Keep the same ShipSimple counter tab open.'};startGeneration++;await stopRun();return {ok:true,status:snapshot(await permissionsReady()),message:'Automatic quote entry stopped.'};}
  };
}
