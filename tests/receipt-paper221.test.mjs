import test from 'node:test';
import assert from 'node:assert/strict';
import {RECEIPT_PAPER_OPTIONS,receiptPaperFormat,isReceiptPaper,receiptDocumentCss,savedReceiptPaper,saveReceiptPaper} from '../dist/receipt-paper.mjs';
import {renderRegisterReceiptHtml,renderReceiptHtml,buildCustomerReceipt} from '../lib/receipts.mjs';
const paid={id:'SYNTHETIC-SALE',status:'paid',payment:{status:'paid'},receiptNumber:'SYN-221',createdAt:0,actor:{name:'Synthetic Employee'},business:{name:'SYNTHETIC & Store',address:{timeZone:'America/Los_Angeles'},receiptFooter:'SYNTHETIC ONLY'},lines:[{name:'Long item <with> content',quantity:1,subtotalCents:123456}],subtotalCents:123456,taxCents:0,totalCents:123456,tenders:[{method:'cash',amountCents:130000}],changeCents:6544};
test('receipt paper formats accept only the four complete supported choices and thermal sizes have explicit width and margins',()=>{
 assert.deepEqual(RECEIPT_PAPER_OPTIONS.map(([id])=>id),['letter','4x6','80mm','58mm']);
 for(const[p,w]of [['80mm','80mm 297mm'],['58mm','58mm 297mm']]){const f=receiptPaperFormat(p);assert.equal(f.size,w);assert.equal(f.margin,'2mm');assert.equal(f.thermal,true);assert.match(receiptDocumentCss(p),/overflow-wrap:anywhere/);}
 for(const bad of ['','a4','80 mm','4x6;@page{}',null,{},'__proto__','constructor']){assert.equal(isReceiptPaper(bad),false);assert.throws(()=>receiptPaperFormat(bad));}
 const copy=receiptPaperFormat('80mm');copy.size='4in 6in';assert.equal(receiptPaperFormat('80mm').size,'80mm 297mm');
});
test('receipt preferences stay local to each station and corrupt or unavailable browser storage falls back safely',t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
 assert.equal(savedReceiptPaper('front'),'letter');saveReceiptPaper('front','80mm');saveReceiptPaper('packing','58mm');assert.equal(savedReceiptPaper('front'),'80mm');assert.equal(savedReceiptPaper('packing'),'58mm');assert.throws(()=>saveReceiptPaper('front','bad'));assert.equal(savedReceiptPaper('front'),'80mm');values.set('shipsimple-receipt-paper-v1:front','<script>');assert.equal(savedReceiptPaper('front'),'letter');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('storage disabled');}});assert.equal(savedReceiptPaper('front'),'letter');assert.equal(saveReceiptPaper('front','58mm'),'58mm');
});
test('thermal paid HTML receipts retain exact committed amounts, escaped text and employee without changing the original sale',()=>{
 const snapshot = structuredClone(paid);
 for (const paper of ['80mm','58mm']) {
  const receipt = () => renderRegisterReceiptHtml(paid, {paper});
  const html = receipt();
  assert.equal(receipt(), html, 'A second customer copy preserves the original receipt.');
  assert.deepEqual(paid, snapshot);
  assert.match(html, new RegExp('size:'+paper+' 297mm;margin:2mm'));
  assert.match(html, /\$1,234\.56/);
  assert.match(html, /\$65\.44/);
  assert.match(html, /Synthetic Employee/);
  assert.match(html, /Long item &lt;with&gt; content/);
  assert.match(html, /overflow-wrap:anywhere/);
 }
 assert.throws(()=>renderRegisterReceiptHtml({...paid,status:'open'},{paper:'80mm'}));
});
test('two-box shipment thermal HTML keeps each tracking number and the payment/custody distinctions without exposing label bytes',()=>{
 const job={id:'SYNTHETIC-SHIPMENT',createdAt:0,carrier:'ups',serviceName:'SYNTHETIC Ground',source:'website',status:'external_completed',externalCompletionConfirmed:true,customerTotalCents:123456,packingTotalCents:0,packageCount:2,payment:{confirmed:false},shipment:{destinationStreet:'42 Example Street',destination:'10001',country:'US'},packages:[{sequenceNumber:1,trackingNumber:'1Z999AA10123456784'},{sequenceNumber:2,trackingNumber:'1Z999AA10123456785'}],labels:[{dataBase64:'PRIVATE_LABEL_BYTES'}]};
 const receipt=buildCustomerReceipt(job);for(const paper of ['80mm','58mm']){const html=renderReceiptHtml(receipt,{paper});assert.match(html,/1Z999AA10123456784/);assert.match(html,/1Z999AA10123456785/);assert.match(html,/\$1,234\.56/);assert.match(html,/Payment is not confirmed/);assert.equal(html.includes('PRIVATE_LABEL_BYTES'),false);}assert.throws(()=>renderReceiptHtml(receipt,{paper:'a4'}));
});
