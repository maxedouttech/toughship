import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const packages=[{weightLb:2.5,weightOz:0,length:10.08,width:5.55,height:5.47},{weightLb:2.5,weightOz:0,length:10.08,width:5.55,height:5.47}];
async function fixture({carrierUrl='https://mydhl.express.dhl/us/en/home.html#/shipment-type',readError,registerUrls=['http://127.0.0.1:4173/']}={}){
  const calls=[],listeners=[];
  globalThis.chrome={tabs:{query:async query=>query.url?registerUrls.map((url,index)=>({id:index+10,url})):[{id:1,url:carrierUrl}],onRemoved:{addListener(){}}},scripting:{executeScript:async request=>{
    calls.push(request);
    if(request.world==='ISOLATED')return [{result:readError?{error:readError,packages:[]}:{carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/home.html',packages}}];
    if(request.args[0]==='/api/helper/package')throw Error('No prepared shipment.');
    return [{result:{message:'Check the two copied boxes in ShipSimple.'}}];
  }},runtime:{id:'dhl-import-test',onConnect:{addListener(){}},onMessage:{addListener(listener){listeners.push(listener);}}}};
  await import('../browser-helper/background.mjs?dhl-import='+Date.now()+Math.random());
  return {calls,send:message=>new Promise(resolve=>listeners[0](message,{id:'dhl-import-test'},resolve)),finish:()=>{delete globalThis.chrome;}};
}

test('DHL import availability is independent of an absent prepared shipment',async()=>{
  const run=await fixture();try{
    const status=await run.send({action:'package-status'});assert.deepEqual(status,{ok:true,packageStatus:{carrier:'dhl',canImport:true,canAuto:true}});assert.equal(run.calls.length,0);
    assert.equal((await run.send({action:'status'})).ok,false);
    const copied=await run.send({action:'read-package'});assert.equal(copied.ok,true);assert.match(copied.message,/copied boxes/);
    const capture=run.calls.find(call=>call.world==='MAIN'&&call.args[0]==='/api/helper/box-import');assert.deepEqual(capture.args[1],{carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/home.html',packages});
    assert.equal(run.calls.filter(call=>call.world==='ISOLATED').length,1);
  }finally{run.finish();}
});

test('box import does not bind price reading or bypass prepared package checks',async()=>{
  const run=await fixture();try{assert.equal((await run.send({action:'read-package'})).ok,true);const read=await run.send({action:'read',scope:'shipment'});assert.equal(read.ok,false);assert.match(read.message,/No prepared shipment/);assert.equal(run.calls.filter(call=>call.func.name==='collectVisibleRateBlocks').length,0);}finally{run.finish();}
});

test('other carriers cannot invoke DHL import and no external data is captured on parsing failure',async()=>{
  const wrong=await fixture({carrierUrl:'https://www.fedex.com/shipping'});try{assert.deepEqual((await wrong.send({action:'package-status'})).packageStatus,{carrier:'fedex',canImport:false,canAuto:true});assert.equal((await wrong.send({action:'read-package'})).ok,false);assert.equal(wrong.calls.length,0);}finally{wrong.finish();}
  const bad=await fixture({readError:'Package row 2 has incomplete dimensions.'});try{const result=await bad.send({action:'read-package'});assert.equal(result.ok,false);assert.match(result.message,/incomplete dimensions/);assert.equal(bad.calls.filter(call=>call.world==='MAIN').length,0);}finally{bad.finish();}
});

test('a single local counter tab is required and import errors do not claim success',async()=>{
  const local = 'http://127.0.0.1:4173';
  const display = local + '/customer-display.html';
  const kiosk = local + '/kiosk.html';
  const outside = ['http://localhost:4173/', 'http://127.0.0.1:4215/', 'https://www.ups.com/', undefined];
  for (const [registerUrls, error] of [
    [[], /Open the ToughShip register/],
    [[display, kiosk, ...outside], /Open the ToughShip register/],
    [[local + '/', display, local + '/index.html'], /one ToughShip register/]
  ]) {
    const run = await fixture({registerUrls});
    try {
      const result = await run.send({action:'read-package'});
      assert.equal(result.ok, false);
      assert.match(result.message, error);
      assert.equal(run.calls.filter(call => call.world === 'MAIN').length, 0);
    } finally { run.finish(); }
  }
  const run = await fixture({registerUrls:[display, local + '/index.html?release=3.7.1', kiosk, ...outside]});
  try {
    assert.equal((await run.send({action:'read-package'})).ok, true);
    const localCalls = run.calls.filter(call => call.world === 'MAIN');
    assert.deepEqual(localCalls.map(call => call.target.tabId), [11]);
  } finally { run.finish(); }
});

test('DHL measurement reader is self-contained, read-only, bounded and excludes address/credential reads',async()=>{
  const source=await readFile(new URL('../browser-helper/dhl-package-import.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/^\s*import /m);assert.doesNotMatch(source,/\.click\(|\.submit\(|requestSubmit\(|\bfetch\(|dispatchEvent\(|\.cookie\b|localStorage|sessionStorage|angular\.|\.scope\(|\.value\s*=/);
  assert.doesNotMatch(source,/destination|recipient|sender|street|postal|\.innerHTML|outerHTML|document\.body/);
  const manifest=JSON.parse(await readFile(new URL('../browser-helper/manifest.json',import.meta.url),'utf8'));assert.equal(manifest.version,'0.9.1');assert.deepEqual(manifest.permissions,['activeTab','scripting']);assert.deepEqual(manifest.host_permissions,['http://127.0.0.1:4173/*']);
});
