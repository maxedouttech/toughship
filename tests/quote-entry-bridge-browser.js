// Real unpacked helper in a clean Chromium profile. Loopback is routed to an
// inert fixture before navigation: no installed ShipSimple API is contacted.
async page=>{
  const checks=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);},apiRequests=[];
  await page.context().route('http://127.0.0.1:4173/**',async route=>{const url=new URL(route.request().url());if(url.pathname.startsWith('/api/'))apiRequests.push(url.pathname);await route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Offline counter bridge fixture</title><h1>Offline fixture: no installed app requests</h1>'});});
  const beforePages=page.context().pages().length;
  await page.goto('http://127.0.0.1:4173/');
  const request=async message=>page.evaluate(async message=>{
    return await new Promise(resolve=>{let done=false;const listen=event=>{if(event.source===window&&event.origin===location.origin&&event.data?.source==='shipsimple-helper'&&event.data.requestId===message.requestId){done=true;window.removeEventListener('message',listen);resolve(event.data);}};window.addEventListener('message',listen);window.postMessage(message,location.origin);setTimeout(()=>{if(!done){window.removeEventListener('message',listen);resolve(null);}},1800);});
  },message);
  const ping={source:'shipsimple-counter',type:'quote-entry-ping',requestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},response=await request(ping);
  assert(response?.ok===true&&response.type==='quote-entry-response','The actual local content script reaches its own MV3 background worker');
  assert(response.status.helperVersion==='0.8.0'&&response.status.permissionsReady===false&&response.status.phase==='setup_needed','A clean helper reports its version and missing optional access before any shipment work');
  assert(response.status.carriers.length===4&&response.status.carriers.every(item=>item.state==='waiting'),'Actual helper progress includes all four carrier states');
  assert(!/shipment|csrf|token|password|pageUrl|baseAmount|originPostalCode/i.test(JSON.stringify(response)),'Real bridge response contains only public progress');
  const bad=await request({...ping,requestId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',shipment:{private:'PRIVATE'}});assert(bad===null,'Unexpected shipment payloads cannot cross the real bridge');
  const start=await request({source:'shipsimple-counter',type:'quote-entry-start',requestId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',planId:'a'.repeat(48),draftId:'ffffffff-ffff-4fff-8fff-ffffffffffff'});
  assert(start?.ok===false&&start.status.phase==='setup_needed','Actual background refuses enter-once start until the human grants optional website access');
  assert(page.context().pages().length===beforePages,'Missing website permission opens no carrier tabs');
  assert(apiRequests.length===0,'Permission checks and missing-permission start contact no installed-app API');
  return {passed:checks.length,checks};
}
