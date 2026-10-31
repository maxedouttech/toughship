/** Explain every installed queue; only proven ZD421 ZPL queues can be selected. */
export function printerChoice(printer={}){
 const name=typeof printer.name==='string'?printer.name:'Unnamed printer';
 let reason='';
 if(printer.model!=='ZD421'||!printer.isZebra)reason='Not a Zebra ZD421';
 else if(!/\bZPL\b/i.test(printer.driverName||''))reason='Install the ZD421 ZPL driver';
 else if(![203,300].includes(printer.dpi))reason='Windows did not confirm 203 or 300 DPI';
 return {name,usable:!reason,reason,label:name+' — '+(reason||printer.dpi+' DPI · '+(printer.portName||'Windows printer'))};
}
