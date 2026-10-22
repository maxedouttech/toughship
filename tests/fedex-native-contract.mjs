// Run after fedex-native-price-browser.js. Validates its actual DOM-reader captures
// through the real Node backend; the Playwright CLI VM cannot import Node modules.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeCarrierQuoteImport} from '../lib/carrier-quote-import.mjs';

const raw=await readFile(new URL('../output/playwright/fedex-native-price-helper.txt',import.meta.url),'utf8'),match=raw.match(/^### Result\r?\n(.+)\r?\n/m);
assert.ok(match,'Run the native FedEx DOM fixture before its backend integration check.');
const report=JSON.parse(match[1]);assert.equal(report.samples.length,2);
const checks=[];
for(const capture of report.samples){
  const result=normalizeCarrierQuoteImport(capture);
  assert.equal(result.quote.packageCount,capture.packages.length);
  assert.equal(result.quote.candidates[0].baseCents,Math.round(Number(capture.quote.candidates[0].baseAmountUSD)*100));
  assert.equal(result.quote.addressType,capture.quote.addressType);
  checks.push(`Actual native ${capture.packages.length}-box DOM reader capture passes backend normalization`);
}
console.log(JSON.stringify({passed:checks.length,checks}));
