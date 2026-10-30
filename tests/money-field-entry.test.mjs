import test from 'node:test';
import assert from 'node:assert/strict';
import {usdEntryText} from '../dist/money-fields.mjs';

test('money presentation pads ordinary dollar entries without changing their value',()=>{
 for(const[entry,expected]of [['0','0.00'],['2','2.00'],['12.5','12.50'],['1234567.89','1234567.89'],[' 14.2 ','14.20']])assert.equal(usdEntryText(entry),expected);
});
test('blank or invalid money stays untouched so normal field validation can explain it',()=>{
 for(const entry of ['',' ','1.234','-1.00','1e3','1,200.00','$12.00','01.20','.5','12.','not an amount'])assert.equal(usdEntryText(entry),entry);
});
test('padding never exceeds the original field maximum length',()=>{
 assert.equal(usdEntryText('12345',{maxLength:5}),'12345');assert.equal(usdEntryText('12.5',{maxLength:5}),'12.50');
});
