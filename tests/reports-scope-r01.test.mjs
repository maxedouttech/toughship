import test from 'node:test';
import assert from 'node:assert/strict';
import {matchReportItem} from '../dist/reports-hub-ui.mjs';
test('the displayed UTF-8 item label still selects exactly its saved item, including leading-zero barcodes',()=>{
 const item={id:'original',name:'Synthetic item',barcode:'00009'};assert.equal(matchReportItem([item],'Synthetic item \u00b7 00009'),item);assert.equal(matchReportItem([{...item,id:'other',barcode:'00010'},item],'Synthetic item \u00b7 00009'),item);
});
test('retired and stopped labels retain their readable separators and do not select a different product',()=>{
 const retired={id:'retired',name:'Synthetic old item',barcode:'00001',retired:true},stopped={id:'stopped',name:'Synthetic stopped item',active:false};assert.equal(matchReportItem([retired,stopped],'Synthetic old item \u00b7 00001 \u00b7 retired'),retired);assert.equal(matchReportItem([retired,stopped],'Synthetic stopped item \u00b7 stopped'),stopped);assert.equal(matchReportItem([retired,stopped],'Synthetic old item \u00b7 00002 \u00b7 retired'),null);
});
