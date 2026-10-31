const NUMBER='(?:\\d{1,10}(?:\\.\\d{1,4})?|\\.\\d{1,4})',single=new RegExp('^('+NUMBER+')\\s*(lb|lbs|oz|kg|g)$','i'),mixed=new RegExp('^(\\d{1,5})\\s*lbs?\\s+('+NUMBER+')\\s*oz$','i'),bare=new RegExp('^'+NUMBER+'$');
const fail=()=>{throw new TypeError('Use one complete positive reading, such as 2.5 lb, 2 lb 8 oz, 40 oz or 1 kg. Check the scale display.');};
/** Read only an explicit complete line. Never capture global scanner or keyboard input. */
export function parseScaleReading(value,{unit='lb'}={}){
 if(typeof value!=='string'||value.length>80||/[\u0000-\u001f\u007f]/u.test(value)||!['lb','oz','kg','g'].includes(unit))fail();
 const text=value.trim();let total,sourceUnit,match=text.match(mixed);
 if(match){const pounds=Number(match[1]),ounces=Number(match[2]);if(ounces>=16)fail();total=pounds*16+ounces;sourceUnit='lb-oz';}
 else{match=text.match(single);const numeric=match?.[1]??(bare.test(text)?text:null);if(numeric===null)fail();const n=Number(numeric);sourceUnit=(match?.[2]||unit).toLowerCase();if(sourceUnit==='lbs')sourceUnit='lb';total=sourceUnit==='lb'?n*16:sourceUnit==='oz'?n:sourceUnit==='kg'?n*1000/28.349523125:n/28.349523125;}
 if(!Number.isFinite(total)||total<=0||total>160000)fail();
 // Weight conversions round upward by at most 0.0001 oz; never understate a positive reading.
 const ticks=Math.ceil(total*10000-1e-7),pounds=Math.floor(ticks/160000),ounces=(ticks-pounds*160000)/10000;if(pounds+ounces/16>10000)fail();
 return {pounds,ounces,sourceUnit,display:pounds+' lb '+ounces+' oz'};
}
