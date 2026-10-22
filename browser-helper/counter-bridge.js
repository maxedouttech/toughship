// Exact-loopback bridge. Only small operation identifiers and public progress cross it.
(()=>{
  if(location.origin!=='http://127.0.0.1:4173'||!['/','/index.html'].includes(location.pathname))return;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,plan=/^[a-f0-9]{48}$/;
  const actions={'quote-entry-start':'quote-all-start','quote-entry-status':'quote-all-status','quote-entry-stop':'quote-all-stop','quote-entry-ping':'quote-all-ping'},seen=new Set();let inFlight=0;
  const cleanStatus=value=>{
    const carriers=['dhl','fedex','ups','usps'],states=['waiting','filling','getting_quote','copied','needs_attention','stopped'];
    if(!value||value.helperVersion!=='0.9.0'||!['idle','running','finished','stopped','setup_needed'].includes(value.phase)||!Array.isArray(value.carriers)||value.carriers.length!==4||!value.carriers.every((item,index)=>item?.carrier===carriers[index]&&states.includes(item.state)&&typeof item.message==='string'&&item.message.length<=240&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(item.message)))return undefined;
    return {helperVersion:'0.9.0',permissionsReady:value.permissionsReady===true,runId:typeof value.runId==='string'&&uuid.test(value.runId)?value.runId:null,phase:value.phase,carriers:value.carriers.map(({carrier,state,message})=>({carrier,state,message})),expiresAt:Number.isFinite(value.expiresAt)?value.expiresAt:null};
  };
  window.addEventListener('message',async event=>{
    const message=event.data;
    if(event.source!==window||event.origin!=='http://127.0.0.1:4173'||!message||typeof message!=='object'||Array.isArray(message)||message.source!=='shipsimple-counter'||!Object.hasOwn(actions,message.type)||!uuid.test(message.requestId)||seen.has(message.requestId)||inFlight>=4)return;
    const start=message.type==='quote-entry-start',scoped=Object.hasOwn(message,'carrier'),keys=[...(start?['source','type','requestId','planId','draftId']:['source','type','requestId']),...(scoped?['carrier']:[])];
    if(scoped&&(message.type==='quote-entry-stop'||!['dhl','fedex','ups','usps'].includes(message.carrier)))return;
    if(Object.keys(message).length!==keys.length||Object.keys(message).some(key=>!keys.includes(key))||start&&(!plan.test(message.planId)||!uuid.test(message.draftId)))return;
    seen.add(message.requestId);if(seen.size>500)seen.delete(seen.values().next().value);inFlight++;
    let response;
    try{
      const result=await chrome.runtime.sendMessage({action:actions[message.type],requestId:message.requestId,...(start?{planId:message.planId,draftId:message.draftId}:{}),...(scoped?{carrier:message.carrier}:{})}),status=cleanStatus(result?.status);
      response={ok:result?.ok===true,...(status?{status}:{}),message:typeof result?.message==='string'&&result.message.length<=240&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(result.message)?result.message:'Check the carrier progress in ShipSimple.'};
    }catch{response={ok:false,message:'Reload the ShipSimple helper and this counter tab, then try again.'};}
    finally{inFlight--;}
    window.postMessage({source:'shipsimple-helper',type:'quote-entry-response',requestId:message.requestId,...response},'http://127.0.0.1:4173');
  });
})();
