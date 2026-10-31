import test from 'node:test';
import assert from 'node:assert/strict';
import {listPrinters} from '../lib/printer.mjs';
import {printerChoice} from '../dist/printer-choice-core.mjs';
const zebra={name:'ZDesigner ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'USB003',model:'ZD421',isZebra:true,dpi:203};
test('the printer chooser explains unavailable queues without hiding them or inventing a DPI',()=>{
 assert.equal(printerChoice(zebra).usable,true);assert.match(printerChoice(zebra).label,/USB003/);
 for(const p of [{...zebra,dpi:null},{...zebra,driverName:'ZDesigner ZD421 EPL'},{name:'Office printer'}]){const result=printerChoice(p);assert.equal(result.usable,false);assert.ok(result.reason);assert.match(result.label,new RegExp(p.name));}
});
test('a Windows printer without readable driver details remains visible and cannot be silently selected',async()=>{
 const list=await listPrinters({runner:async()=>JSON.stringify([{name:'Zebra USB queue',portName:'USB001'}])});assert.equal(list.length,1);assert.equal(list[0].name,'Zebra USB queue');assert.equal(list[0].dpi,null);assert.equal(printerChoice(list[0]).usable,false);
});
test('inventory reads both Windows queue sources and never changes a driver or prints',async()=>{
 let script;await listPrinters({runner:async call=>{script=call.script;return '[]';}});assert.match(script,/Get-Printer -ErrorAction Stop/);assert.match(script,/Win32_Printer/);assert.doesNotMatch(script,/Add-Printer|Remove-Printer|Set-Printer|StartDocPrinter|Send\(/);
});
