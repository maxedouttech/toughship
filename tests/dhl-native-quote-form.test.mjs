import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {advanceDhlQuickQuote} from '../browser-helper/dhl-quote-form.mjs';
const runId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const shipment={origin:'95324',originDetails:{city:'Hilmar'},destination:'68134',destinationCity:'Omaha',country:'US',shipDate:'2026-10-21',addressType:'commercial',packaging:'own',signature:'none',declaredValue:'50',packages:[{weightLb:'2',weightOz:'4',length:'11',width:'6',height:'6',declaredValue:'50'}]};
test('native DHL validates every box, date, goods and quote scope before accessing a document',async()=>{
  for(const change of [{packages:[]},{packages:[{...shipment.packages[0],weightOz:'16'}]},{packages:[{...shipment.packages[0],height:'0'}]},{shipDate:'2026-02-30'},{packages:[{...shipment.packages[0],declaredValue:'0'}]},{packages:[{...shipment.packages[0],declaredValue:'100000'}]},{packages:[{...shipment.packages[0],declaredValue:'1.234'}]},{packaging:'carrier'},{signature:'required'}])assert.equal((await advanceDhlQuickQuote({...shipment,...change},{runId})).state,'needs_attention');
  assert.equal((await advanceDhlQuickQuote(shipment,{runId:'bad'})).state,'needs_attention');
  assert.equal((await advanceDhlQuickQuote(shipment,{runId,scope:'box'})).state,'needs_attention');
});
test('native DHL adapter is isolated, visible DOM only, without network, credentials or persistent storage',async()=>{
  const source=await readFile(new URL('../browser-helper/dhl-quote-form.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/^\s*import\s/m);assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|\.cookie\b|chrome\.cookies|localStorage|sessionStorage|indexedDB|\.submit\s*\(|requestSubmit\s*\(/);
  assert.match(source,/action:'quote-runner-check'/);assert.match(source,/phase==='finalize'/);assert.match(source,/globalThis\.__shipSimpleDhlQuoteEntry=\{runId:options\.runId,routeFilled:true\}/);
});
