import test from 'node:test';
import assert from 'node:assert/strict';
import {CASH_COUNT_MAX_CENTS,USD_CASH_DENOMINATIONS,cashDenominationBreakdown,cashDenominationTotal,cashCountInputText} from '../dist/cash-denominations-core.mjs';
import {parseMoneyToCents} from '../dist/quote-core.mjs';
const empty=()=>USD_CASH_DENOMINATIONS.map(()=>'');
const at=(values,id,value)=>{values[USD_CASH_DENOMINATIONS.findIndex(row=>row.id===id)]=value;return values;};

test('bill and coin subtotals distinguish dollar coins and share the exact cash limit',()=>{
  const values=at(at(at(empty(),'bill-1','2'),'coin-100','3'),'coin-1','7');
  assert.deepEqual(cashDenominationBreakdown(values),{billCents:200,coinCents:307,totalCents:507});
  assert.equal(cashDenominationTotal(values),507);
  assert.throws(()=>cashDenominationBreakdown(at(at(empty(),'coin-1','1'),'bill-100','10000')),
    {code:'CASH_DENOMINATION_INVALID',index:7});
});

test('USD cash table has thirteen immutable, distinct bill and coin identities',()=>{
  assert.equal(USD_CASH_DENOMINATIONS.length,13);assert.equal(new Set(USD_CASH_DENOMINATIONS.map(row=>row.id)).size,13);
  assert.deepEqual(USD_CASH_DENOMINATIONS.filter(row=>row.kind==='bill').map(row=>row.cents),[100,200,500,1000,2000,5000,10000]);
  assert.deepEqual(USD_CASH_DENOMINATIONS.filter(row=>row.kind==='coin').map(row=>row.cents),[1,5,10,25,50,100]);
  assert.equal(Object.isFrozen(USD_CASH_DENOMINATIONS),true);assert.equal(USD_CASH_DENOMINATIONS.every(Object.isFrozen),true);
});
test('empty fields and whitespace represent an empty calculator, never an expected float',()=>{assert.equal(cashDenominationTotal(empty()),0);assert.equal(cashDenominationTotal(empty().map(()=>'  ')),0);});
test('mixed bills and coins total exact cents, including both dollar identities',()=>{
  const values=empty();for(const[id,value]of [['bill-20','3'],['bill-1','2'],['coin-25','7'],['coin-100','1'],['coin-1','4']])at(values,id,value);
  assert.equal(cashDenominationTotal(values),6479);assert.equal(cashCountInputText(cashDenominationTotal(values)),'64.79');
});
test('whole quantities allow zero, leading zeros and surrounding whitespace',()=>{assert.equal(cashDenominationTotal(at(at(empty(),'bill-2',' 02 '),'coin-1','000')),400);});
test('fractional, signed, exponent, grouped and oversized quantities refuse without rounding',()=>{
  for(const value of ['-1','+1','1.0','1.5','1e2','1,000','NaN','Infinity','0x10','1 2','1\n2','1000000000'])assert.throws(()=>cashDenominationTotal(at(empty(),'coin-25',value)),error=>error.code==='CASH_DENOMINATION_INVALID'&&error.index===10);
});
test('cash-input maximum is accepted exactly and a single larger line refuses',()=>{
  assert.equal(CASH_COUNT_MAX_CENTS,100000000);assert.equal(cashDenominationTotal(at(empty(),'coin-1','100000000')),100000000);
  assert.equal(cashDenominationTotal(at(empty(),'bill-100','10000')),100000000);
  assert.throws(()=>cashDenominationTotal(at(empty(),'bill-100','10001')),error=>error.code==='CASH_DENOMINATION_INVALID');
});
test('individually valid lines cannot overflow the total cash-input limit',()=>{assert.throws(()=>cashDenominationTotal(at(at(empty(),'bill-100','10000'),'coin-1','1')),error=>error.code==='CASH_DENOMINATION_INVALID'&&error.index===7);});
test('a partial or extra table and non-string quantities are not silently coerced',()=>{
  for(const values of [null,{},[],empty().slice(1),[...empty(),'0']])assert.throws(()=>cashDenominationTotal(values),error=>error.code==='CASH_DENOMINATION_INVALID');
  for(const value of [0,1,null,undefined,{},false])assert.throws(()=>cashDenominationTotal(at(empty(),'bill-1',value)),error=>error.code==='CASH_DENOMINATION_INVALID');
});
test('sparse and getter-backed entries refuse without invoking the accessor',()=>{
  const sparse=empty();delete sparse[0];assert.throws(()=>cashDenominationTotal(sparse),error=>error.code==='CASH_DENOMINATION_INVALID');
  let called=0;const values=empty();Object.defineProperty(values,'0',{get(){called++;throw Error('not a quantity');}});
  assert.throws(()=>cashDenominationTotal(values),error=>error.code==='CASH_DENOMINATION_INVALID');assert.equal(called,0);
});
test('calculation leaves all original typed quantities unchanged',()=>{const values=Object.freeze(at(empty(),'bill-5',' 03 ')),before=JSON.stringify(values);assert.equal(cashDenominationTotal(values),1500);assert.equal(JSON.stringify(values),before);});
test('field text uses exact cents and round-trips through the existing cash parser',()=>{
  for(const[cents,text]of [[0,'0.00'],[1,'0.01'],[10,'0.10'],[99,'0.99'],[100,'1.00'],[6479,'64.79'],[100000000,'1000000.00']]){assert.equal(cashCountInputText(cents),text);assert.equal(parseMoneyToCents(text),cents);}
});
test('invalid totals cannot be formatted into the existing money field',()=>{for(const cents of [-1,1.2,NaN,Infinity,100000001,'100',null,undefined])assert.throws(()=>cashCountInputText(cents),error=>error.code==='CASH_DENOMINATION_INVALID');});
