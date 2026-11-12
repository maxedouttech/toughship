import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cardReceiptRows,isCardPresentReceipt,normalizeCardPresentReceipt} from '../dist/card-receipt.mjs';
import {readSaleReceipt,readSales} from '../lib/financial-queries.mjs';
import {renderRegisterReceiptHtml} from '../lib/receipts.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';

const hostedReceiptUrl='https://pay.stripe.com/receipts/payment/Fixture_Receipt-01';
const cardPresentReceipt={brand:'visa',last4:'4242',applicationName:'Visa & Debit',aid:'A0000000031010',accountType:'checking',hostedReceiptUrl};

test('card receipts only keep masked display fields and the exact payment provider receipt origin',()=>{
  const input={...cardPresentReceipt,brand:'VISA',aid:'a0000000031010',accountType:'CHECKING',
    cardNumber:'4242424242424242',cryptogram:'not-needed',customerEmail:'private@example.test'};
  assert.deepEqual(normalizeCardPresentReceipt(input,'stripe'),cardPresentReceipt);
  assert.equal(isCardPresentReceipt(input,'stripe'),false);
  assert.equal(isCardPresentReceipt(cardPresentReceipt,'stripe'),true);
  for(const host of [
    'http://pay.stripe.com/receipts/payment/unsafe',
    'https://pay.stripe.com.evil.test/receipts/payment/unsafe',
    'https://pay.stripe.com@evil.test/receipts/payment/unsafe',
    'https://pay.stripe.com/receipts/payment/..',
    'https://pay.stripe.com/receipts/payment/unsafe?redirect=bad',
    'https://squareup.com/receipt/preview/WrongProvider'
  ])assert.equal(normalizeCardPresentReceipt({hostedReceiptUrl:host},'stripe'),undefined,host);
  assert.equal(normalizeCardPresentReceipt({last4:'4242424242424242',applicationName:'<script>',aid:'a000000003101',accountType:'unverified'},'stripe'),undefined);
  assert.deepEqual(normalizeCardPresentReceipt({...cardPresentReceipt,brand:'AMERICAN_EXPRESS',
    hostedReceiptUrl:'https://squareup.com/receipt/preview/Fixture_Receipt-02'},'square'),
    {brand:'americanexpress',last4:'4242',hostedReceiptUrl:'https://squareup.com/receipt/preview/Fixture_Receipt-02'});
});

test('a verified Stripe payment freezes printable card fields with its sale and limits hosted links to the opened receipt',async()=>{
  const register=await createRegisterStore({memory:true});
  const taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules});
  const empty=await register.createCart({requestId:randomUUID()});
  const cart=await register.addService(empty.id,{requestId:randomUUID(),expectedRevision:empty.revision,name:'Receipt fixture',amountCents:425});
  const binding={connectionId:randomUUID(),deviceId:'tmr_FixtureReader',locationId:'tml_FixtureLocation'};
  const attempt=await register.reserveStripe(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:425},undefined,{binding});
  await register.claimStripeEffect(cart.id,attempt.id,'create');
  await register.saveStripeIntent(cart.id,attempt.id,'pi_FixturePayment');
  await register.claimStripeEffect(cart.id,attempt.id,'process');
  const payment={id:'pi_FixturePayment',status:'succeeded',amountCents:425,referenceId:attempt.id,deviceId:binding.deviceId,locationId:binding.locationId,
    cardPresentReceipt:{...cardPresentReceipt,cardNumber:'4242424242424242'}};
  const result=await register.reconcileStripe(cart.id,attempt.id,{status:'paid',payment});
  assert.deepEqual(result.receipt.payment.cardPresentReceipt,cardPresentReceipt);
  const reopened=await readSaleReceipt(register,result.receipt.id);
  assert.deepEqual(reopened.payment.cardPresentReceipt,cardPresentReceipt);
  const search=await readSales(register);
  assert.equal(search.sales[0].payment.cardPresentReceipt,undefined);
  assert.equal(JSON.stringify(search).includes(hostedReceiptUrl),false);
  assert.deepEqual(cardReceiptRows(reopened.payment),[
    ['Card','Visa ending in 4242'],['Card application','Visa & Debit'],
    ['Application ID (AID)','A0000000031010'],['Account type','Checking']
  ]);
  for(const paper of ['letter','4x6','80mm','58mm']){
    const html=renderRegisterReceiptHtml(reopened,{paper});
    assert.match(html,/Card: Visa ending in 4242/);
    assert.match(html,/Card application: Visa &amp; Debit/);
    assert.match(html,/Application ID \(AID\): A0000000031010/);
    assert.equal(html.includes(hostedReceiptUrl),false);
    assert.equal(html.includes('4242424242424242'),false);
  }
  const replay=await register.reconcileStripe(cart.id,attempt.id,{status:'paid',payment});
  assert.equal(replay.receipt.id,reopened.id);
  const old=structuredClone(register.snapshot());
  delete old.sales[reopened.id].payment.cardPresentReceipt;
  assert.doesNotThrow(()=>validateRegisterState(old));
  assert.doesNotMatch(renderRegisterReceiptHtml(old.sales[reopened.id]),/card-receipt-fields/);
  old.sales[reopened.id].payment.cardPresentReceipt={...cardPresentReceipt,hostedReceiptUrl:'javascript:alert(1)'};
  assert.throws(()=>validateRegisterState(old));
});
