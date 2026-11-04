import {randomUUID,createHash} from 'node:crypto';
import {MAX_CATALOG_ITEMS,CATALOG_CAPACITY_MESSAGE} from './catalog-capacity.mjs';
import {validateZpl} from './printer.mjs';

export const MAX_CATALOG_CSV_BYTES=128*1024;
export const CATALOG_CSV_HEADERS=Object.freeze(['id','name','category','price','barcode','track_stock','stock_quantity','reorder_point','cost','active']);
export const HANDLING_PRESETS=Object.freeze([
  Object.freeze({id:'fragile',title:'FRAGILE',note:'HANDLE WITH CARE'}),
  Object.freeze({id:'liquid',title:'LIQUID',note:'KEEP UPRIGHT'}),
  Object.freeze({id:'perishable',title:'PERISHABLE',note:'TIME SENSITIVE'}),
  Object.freeze({id:'this-side-up',title:'THIS SIDE UP',note:'KEEP UPRIGHT'}),
  Object.freeze({id:'custom',title:'',note:''})
]);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MONEY_MAX=100000000;
export class CounterUtilitiesError extends Error{constructor(code,message,status=400){super(message);this.name='CounterUtilitiesError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new CounterUtilitiesError(code,message,status);};
export function utilityId(value){if(typeof value!=='string'||!UUID.test(value))fail('UTILITY_REFERENCE_INVALID','This tool’s saved reference is invalid. Preview it again.');return value.toLowerCase();}
function plain(value,label,max,required=false){if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)||required&&!value.trim())fail('UTILITY_TEXT_INVALID',`Enter ${label} using plain text, up to ${max} characters.`);return value.trim().normalize('NFC');}
export function catalogFingerprint(catalog){return createHash('sha256').update(JSON.stringify({revision:catalog.revision,items:catalog.items,...(catalog.retailCategories?{retailCategories:catalog.retailCategories}:{}),...(catalog.retirementFingerprint?{retirementFingerprint:catalog.retirementFingerprint}:{})})).digest('hex');}
export function normalizeHandlingLabel(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('UTILITY_LABEL_INVALID','Choose a handling label and enter its text.');
  if(Object.keys(input).some(key=>!['presetId','title','note','barcode'].includes(key)))fail('UTILITY_LABEL_INVALID','Only label text and an optional store barcode are accepted. Raw printer commands are not accepted.');
  const preset=HANDLING_PRESETS.find(row=>row.id===(input.presetId||'custom'));if(!preset)fail('UTILITY_LABEL_INVALID','Choose one of the handling-label types.');
  const title=plain(input.title??preset.title,'a label heading',40,true);if(/[^\x20-\x7e]/.test(title))fail('UTILITY_LABEL_INVALID','Use English letters, numbers and simple punctuation for this printer template.');
  const raw=input.note??preset.note;if(typeof raw!=='string')fail('UTILITY_LABEL_INVALID','Enter the label note as text.');const note=raw.replace(/\r\n/g,'\n').trim();
  if(note.length>137||note.split('\n').length>3||note.split('\n').some(line=>line.length>45||/[^\x20-\x7e]/.test(line)))fail('UTILITY_LABEL_INVALID','Use up to three note lines, with at most 45 simple characters per line.');
  const barcode=plain(input.barcode??'','a store barcode',24);if(barcode&&!/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(barcode))fail('UTILITY_BARCODE_INVALID','Use up to 24 letters, numbers, spaces, dots, hyphens or underscores, starting with a letter or number.');
  return {presetId:preset.id,title,note,barcode};
}
// Every input byte is hexadecimal field data. User text can never introduce ZPL commands.
export function zplFieldText(value){return [...Buffer.from(value,'ascii')].map(byte=>'_'+byte.toString(16).toUpperCase().padStart(2,'0')).join('');}
function wrapTitle(title){const result=[];let line='';for(const word of title.split(/\s+/)){if((line+' '+word).trim().length>20&&line){result.push(line);line=word;}else line=(line+' '+word).trim();}if(line)result.push(line);return result.flatMap(value=>value.length<=20?[value]:[value.slice(0,20),value.slice(20)]).slice(0,3);}
export function createHandlingLabelZpl(input,{dpi=203}={}){
  if(![203,300].includes(dpi))fail('UTILITY_DPI_INVALID','The label template requires the confirmed 203 or 300 DPI Zebra printer.');
  const label=normalizeHandlingLabel(input),u=inches=>Math.round(inches*dpi),commands=['^XA',`^PW${u(4)}`,`^LL${u(6)}`,'^LH0,0'];
  commands.push(`^FO${u(.18)},${u(.18)}^GB${u(3.64)},${u(5.64)},${Math.max(2,u(.02))}^FS`);
  let y=.75;for(const line of wrapTitle(label.title)){const font=u(.30);commands.push(`^FO${u(.30)},${u(y)}^A0N,${font},${u(.155)}^FH_^FD${zplFieldText(line)}^FS`);y+=.50;}
  y=Math.max(2.5,y+.3);for(const line of label.note.split('\n').filter(Boolean)){commands.push(`^FO${u(.30)},${u(y)}^A0N,${u(.16)},${u(.072)}^FH_^FD${zplFieldText(line)}^FS`);y+=.32;}
  if(label.barcode){const module=dpi===203?2:3;commands.push(`^FO${u(.30)},${u(4.1)}^BY${module},3,${u(.58)}^BCN,${u(.58)},Y,N,N,A^FH_^FD${zplFieldText(label.barcode)}^FS`);}
  commands.push(`^FO${u(.30)},${u(5.35)}^A0N,${u(.10)},${u(.048)}^FDHANDLING LABEL - NOT POSTAGE^FS`,'^PQ1','^XZ');
  const dataBase64=Buffer.from(commands.join('\n'),'ascii').toString('base64');validateZpl(dataBase64);return {label,dpi,widthInches:4,heightInches:6,zplBase64:dataBase64};
}

export const RETAIL_LABEL_SIZES=Object.freeze([
  Object.freeze({id:'2x1',label:'2 × 1 in',widthInches:2,heightInches:1}),
  Object.freeze({id:'2.25x1.25',label:'2.25 × 1.25 in',widthInches:2.25,heightInches:1.25}),
  Object.freeze({id:'3x2',label:'3 × 2 in',widthInches:3,heightInches:2}),
  Object.freeze({id:'4x6',label:'4 × 6 in',widthInches:4,heightInches:6})
]);
export const RETAIL_LABEL_MAX_QUANTITY=100;
export function normalizeRetailLabelQuantity(value=1){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>RETAIL_LABEL_MAX_QUANTITY)fail('UTILITY_RETAIL_QUANTITY_INVALID','Enter a whole number of stickers from 1 to 100.');return value;}
// Retail templates deliberately select their Code 128 subset. The fit calculation
// includes the start, checksum, stop and ten-module quiet zone on BOTH sides.
// Numeric pairs are lossless; an odd final digit explicitly returns to subset B.
function retailBarcode(value,dpi,widthDots){
  const numeric=/^\d+$/.test(value),paired=numeric&&value.length>=2;
  let field='>:'+value,symbols=value.length,subset='B';
  if(paired){const even=value.length-value.length%2;field='>;'+value.slice(0,even);symbols=even/2;subset='C';if(even<value.length){field+='>6'+value.slice(even);symbols+=2;subset='C/B';}}
  const moduleDots=dpi===203?2:3,quietZoneDots=10*moduleDots,barWidthDots=(11*(symbols+2)+13)*moduleDots,totalWidthDots=barWidthDots+2*quietZoneDots,outerMarginDots=Math.round(.05*dpi);
  if(totalWidthDots+2*outerMarginDots>widthDots)fail('UTILITY_BARCODE_TOO_WIDE','This barcode needs a wider sticker. Choose a larger label size. The saved barcode has not changed.');
  return {field,subset,moduleDots,quietZoneDots,barWidthDots,totalWidthDots,leftDots:Math.floor((widthDots-barWidthDots)/2),outerMarginDots};
}
function wrapRetailName(text,max){const lines=[];let remaining=text;while(remaining.length>max){let end=remaining.lastIndexOf(' ',max);if(end<1)end=max;lines.push(remaining.slice(0,end));remaining=remaining.slice(end).trimStart();}if(remaining)lines.push(remaining);return lines;}
export function createRetailLabelZpl(input,{dpi=203,labelSizeId='4x6',productName,quantity=1}={}){
  if(![203,300].includes(dpi))fail('UTILITY_DPI_INVALID','The label template requires the confirmed 203 or 300 DPI Zebra printer.');
  quantity=normalizeRetailLabelQuantity(quantity);
  const size=RETAIL_LABEL_SIZES.find(value=>value.id===labelSizeId);if(!size)fail('UTILITY_RETAIL_SIZE_INVALID','Choose one of the listed retail sticker sizes.');
  const label=normalizeHandlingLabel(input);if(!label.barcode)fail('UTILITY_BARCODE_INVALID','Add and save this item’s barcode before making a retail sticker.');
  const name=plain(productName??label.note.replaceAll('\n',' '),'the saved product name',100,true);if(/[^\x20-\x7e]/.test(name))fail('UTILITY_LABEL_INVALID','Use English letters, numbers and simple punctuation for this printer template.');
  const u=inches=>Math.round(inches*dpi),width=u(size.widthInches),height=u(size.heightInches),barcode=retailBarcode(label.barcode,dpi,width),small=size.heightInches<=1.25,margin=u(small?.05:.12),fontHeight=u(small?.10:.14),fontWidth=u(small?.05:.07),lineGap=u(.025),available=width-2*margin,lines=wrapRetailName(name,Math.max(1,Math.floor(available/fontWidth)-1)),barHeight=u(size.heightInches===1?.28:size.heightInches===1.25?.35:.65),readHeight=u(small?.08:.12),readWidth=u(small?.04:.06),bottom=u(small?.06:.14),barcodeY=small?height-bottom-readHeight-u(.04)-barHeight:u(size.heightInches===2?1.0:2.0),humanY=barcodeY+barHeight+u(.04);
  if(margin+lines.length*(fontHeight+lineGap)>barcodeY-u(.04)||humanY+readHeight>height-bottom)fail('UTILITY_RETAIL_TEXT_TOO_LARGE','This product name needs a taller sticker. Choose a larger label size. The saved item has not changed.');
  const commands=['^XA',`^PW${width}`,`^LL${height}`,'^LH0,0'];
  lines.forEach((line,index)=>commands.push(`^FO${margin},${margin+index*(fontHeight+lineGap)}^A0N,${fontHeight},${fontWidth}^FH_^FD${zplFieldText(line)}^FS`));
  commands.push(`^FO${barcode.leftDots},${barcodeY}^BY${barcode.moduleDots},3,${barHeight}^BCN,${barHeight},N,N,N,N^FH_^FD${zplFieldText(barcode.field)}^FS`,`^FO${margin},${humanY}^A0N,${readHeight},${readWidth}^FB${available},1,0,C,0^FH_^FD${zplFieldText(label.barcode)}^FS`,`^PQ${quantity}`,'^XZ');
  const dataBase64=Buffer.from(commands.join('\n'),'ascii').toString('base64');validateZpl(dataBase64,{retailQuantity:quantity});const {field,...barcodeLayout}=barcode;return {label,dpi,labelSizeId:size.id,widthInches:size.widthInches,heightInches:size.heightInches,retailLabel:true,productName:name,barcodeLayout,quantity,zplBase64:dataBase64};
}

// The selling price is supplied by the saved-item guard, never by editable label
// text. Price tags share the same bounded Code 128 renderer as barcode stickers.
export function createRetailPriceTagZpl(input,{dpi=203,labelSizeId='2x1',productName,unitPriceCents,showBarcode=true,quantity=1}={}){
  if(![203,300].includes(dpi))fail('UTILITY_DPI_INVALID','Use this register’s tested 203 or 300 DPI Zebra.');
  quantity=normalizeRetailLabelQuantity(quantity);
  if(!Number.isSafeInteger(unitPriceCents)||unitPriceCents<0||unitPriceCents>MONEY_MAX)fail('UTILITY_RETAIL_PRICE_INVALID','Open the saved item and check its selling price before printing a price tag.');
  if(typeof showBarcode!=='boolean')fail('UTILITY_RETAIL_STYLE_INVALID','Choose whether to include the saved barcode.');
  const size=RETAIL_LABEL_SIZES.find(value=>value.id===labelSizeId);if(!size)fail('UTILITY_RETAIL_SIZE_INVALID','Choose one of the listed merchandise label sizes.');
  const label=normalizeHandlingLabel(input),name=plain(productName??label.note.replaceAll('\n',' '),'the saved product name',100,true);
  if(/[^\x20-\x7e]/.test(name))fail('UTILITY_LABEL_INVALID','This Zebra template uses English letters, numbers and simple punctuation. The saved item has not changed.');
  if(showBarcode&&!label.barcode)fail('UTILITY_BARCODE_INVALID','Add a barcode to the saved item, or turn off Include barcode for this price tag.');
  if(!showBarcode&&label.barcode)fail('UTILITY_RETAIL_STYLE_INVALID','A price tag without a barcode must not contain barcode print data.');
  const u=n=>Math.round(n*dpi),width=u(size.widthInches),height=u(size.heightInches),small=size.heightInches<=1.25,margin=u(small?.05:.12),available=width-2*margin,nameHeight=u(small?.09:.14),nameWidth=u(small?.045:.07),lineGap=u(.015),lines=wrapRetailName(name,Math.max(1,Math.floor(available/nameWidth)-1)),priceText=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(unitPriceCents/100),priceHeight=u(small?.18:size.heightInches===2?.28:.50),priceWidth=u(small?.09:size.heightInches===2?.14:.25),priceY=margin+lines.length*(nameHeight+lineGap)+u(.02),barcode=showBarcode?retailBarcode(label.barcode,dpi,width):null,barHeight=u(small?.23:size.heightInches===2?.48:.75),readHeight=u(small?.065:.11),readWidth=u(small?.035:.055),humanY=height-margin-readHeight,barcodeY=humanY-u(.025)-barHeight;
  if(priceText.length*priceWidth>available||priceY+priceHeight>(showBarcode?barcodeY-u(.04):height-margin))fail('UTILITY_RETAIL_TEXT_TOO_LARGE','The name or price needs a larger price tag. Choose a larger label size; the saved item is unchanged.');
  const commands=['^XA',`^PW${width}`,`^LL${height}`,'^LH0,0'];
  lines.forEach((line,index)=>commands.push(`^FO${margin},${margin+index*(nameHeight+lineGap)}^A0N,${nameHeight},${nameWidth}^FH_^FD${zplFieldText(line)}^FS`));
  commands.push(`^FO${margin},${priceY}^A0N,${priceHeight},${priceWidth}^FB${available},1,0,C,0^FH_^FD${zplFieldText(priceText)}^FS`);
  if(barcode)commands.push(`^FO${barcode.leftDots},${barcodeY}^BY${barcode.moduleDots},3,${barHeight}^BCN,${barHeight},N,N,N,N^FH_^FD${zplFieldText(barcode.field)}^FS`,`^FO${margin},${humanY}^A0N,${readHeight},${readWidth}^FB${available},1,0,C,0^FH_^FD${zplFieldText(label.barcode)}^FS`);
  commands.push(`^PQ${quantity}`,'^XZ');const zplBase64=Buffer.from(commands.join('\n'),'ascii').toString('base64');validateZpl(zplBase64,{retailQuantity:quantity});
  const {field,...barcodeLayout}=barcode||{};return {label,dpi,labelSizeId:size.id,widthInches:size.widthInches,heightInches:size.heightInches,retailLabel:true,retailLabelStyle:'price',productName:name,unitPriceCents,priceText,showBarcode,barcodeLayout:barcode?barcodeLayout:null,quantity,zplBase64};
}

function parseCsv(input,{maxBytes=MAX_CATALOG_CSV_BYTES}={}){
  if(typeof input!=='string'||Buffer.byteLength(input)>maxBytes)fail('CATALOG_CSV_TOO_LARGE',`Choose a CSV file no larger than ${Math.floor(maxBytes/1024)} KB. Split a larger catalog into smaller imports.`);
  let source=input.replace(/^\uFEFF/,''),cell='',cells=[],rows=[],quoted=false,afterQuote=false,line=1,startLine=1;
  const finish=()=>{cells.push(cell);if(cells.some(value=>value!==''))rows.push({cells,line:startLine});cell='';cells=[];afterQuote=false;startLine=line+1;};
  for(let i=0;i<source.length;i++){const char=source[i];if(quoted){if(char==='"'){if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;afterQuote=true;}}else{cell+=char;if(char==='\n')line++;}continue;}
    if(afterQuote&&char!==','&&char!=='\r'&&char!=='\n')fail('CATALOG_CSV_SYNTAX',`Row ${startLine}: only a comma or line break may follow a quoted value.`);
    if(char==='"'){if(cell!=='')fail('CATALOG_CSV_SYNTAX',`Row ${startLine}: a quote appeared inside an unquoted value.`);quoted=true;continue;}
    if(char===','){cells.push(cell);cell='';afterQuote=false;continue;}
    if(char==='\r'||char==='\n'){if(char==='\r'&&source[i+1]==='\n')i++;finish();line++;continue;}
    cell+=char;
  }
  if(quoted)fail('CATALOG_CSV_SYNTAX','The final quoted CSV value was not closed.');if(cell!==''||cells.length)finish();if(rows.length>501)fail('CATALOG_CSV_TOO_MANY_ROWS','Use at most 500 item rows in one import.');return rows;
}
const decimalCents=(value,label)=>{if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(value))fail('CATALOG_CSV_AMOUNT',`${label} must be a USD amount such as 4.50, without a dollar sign or thousands separator.`);const[whole,fraction='']=value.split('.'),number=Number(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));if(number>MONEY_MAX)fail('CATALOG_CSV_AMOUNT',`${label} is too large.`);return number;};
const csvBool=(value,label)=>{if(!/^(true|false)$/i.test(value))fail('CATALOG_CSV_BOOLEAN',`${label} must be true or false.`);return value.toLowerCase()==='true';};
const csvQuantity=(value,label)=>{if(!/^(?:0|[1-9]\d{0,6})$/.test(value)||Number(value)>1000000)fail('CATALOG_CSV_QUANTITY',`${label} must be a whole number from 0 to 1,000,000.`);return Number(value);};
const formulaLike=value=>/^[\s]*[=+\-@]/.test(value);
export const csvSafeText=value=>formulaLike(String(value))?"'"+value:String(value);
const csvCell=value=>'"'+csvSafeText(value).replaceAll('"','""')+'"';
const centsText=value=>`${Math.floor(value/100)}.${String(value%100).padStart(2,'0')}`;
export const RETAIL_CSV_HEADERS=Object.freeze(['item_id','item_name','category','selling_price','barcode','track_stock','stock_quantity','low_stock_at','unit_cost','active','retail_category']);
const retailHeaders=Object.freeze(Object.fromEntries(RETAIL_CSV_HEADERS.map((name,index)=>[name,CATALOG_CSV_HEADERS[index]||name])));
export function exportCatalogCsv(catalog,{retail=false}={}){const lines=[(retail?RETAIL_CSV_HEADERS:CATALOG_CSV_HEADERS).map(csvCell).join(',')];for(const item of catalog.items){const barcode=retail&&/^\d+$/.test(item.barcode||'')?"'"+item.barcode:item.barcode||'';lines.push([item.id,item.name,item.category,centsText(item.unitPriceCents),barcode,String(item.trackStock),String(item.stockQuantity),String(item.reorderPoint),item.unitCostCents===undefined?'':centsText(item.unitCostCents),String(item.active),...(retail?[(catalog.retailCategories||[]).find(category=>category.id===item.retailCategoryId)?.name||'']:[])].map(csvCell).join(','));}return '\uFEFF'+lines.join('\r\n')+'\r\n';}
export function catalogCsvTemplate({retail=false}={}){return '\uFEFF'+(retail?RETAIL_CSV_HEADERS:CATALOG_CSV_HEADERS).join(',')+'\r\n';}

// The upload review edits raw template cells, then runs the ordinary CSV parser
// again. Existing barcode matches are pinned before an edited barcode can change
// which item a row targets. Removing a row only skips that proposed upload change.
export function catalogCsvSourceRows(csvText,catalog,{maxBytes=MAX_CATALOG_CSV_BYTES}={}){
  const parsed=parseCsv(csvText,{maxBytes});if(!parsed.length)fail('CATALOG_CSV_REVIEW_SOURCE','Choose a CSV file with the inventory template headings.');
  const header=parsed.shift().cells.map(value=>retailHeaders[value.trim()]||value.trim());
  if(CATALOG_CSV_HEADERS.some(name=>!header.includes(name))||header.some(name=>!CATALOG_CSV_HEADERS.includes(name)&&name!=='retail_category')||new Set(header).size!==header.length)fail('CATALOG_CSV_REVIEW_SOURCE','Choose a corrected CSV file with the inventory template headings before editing its rows.');
  const output=[];for(const row of parsed){const raw=Object.fromEntries(header.map((key,index)=>[key,String(row.cells[index]??'').trim()])),fields=Object.fromEntries(RETAIL_CSV_HEADERS.map((key,index)=>[key,raw[CATALOG_CSV_HEADERS[index]||key]||'']));
    if(!fields.item_id){let code=fields.barcode;if(code.startsWith("'")&&/^[A-Za-z0-9 _.-]+$/.test(code.slice(1)))code=code.slice(1);const saved=code&&(catalog?.items||[]).find(item=>item.barcode&&(item.barcode===code||csvSafeText(item.barcode)===code));if(saved)fields.item_id=saved.id;}
    output.push({line:row.line,fields,editable:row.cells.length===header.length,removed:false});
  }return output;
}

export function amendCatalogCsv(csvText,catalog,{edits=[],removedLines=[],maxBytes=MAX_CATALOG_CSV_BYTES}={}){
  const sourceRows=catalogCsvSourceRows(csvText,catalog,{maxBytes}),known=new Map(sourceRows.map(row=>[row.line,row])),allowed=RETAIL_CSV_HEADERS.filter(name=>name!=='item_id'),plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value),seen=new Set();
  if(!Array.isArray(edits)||edits.length>500||!Array.isArray(removedLines)||removedLines.length>500)fail('CATALOG_CSV_REVIEW_INPUT','Edit or remove up to 500 uploaded rows at a time.');
  for(const edit of edits){if(!plain(edit)||Object.keys(edit).some(key=>!['line','fields'].includes(key))||!Number.isSafeInteger(edit.line)||!known.has(edit.line)||seen.has(edit.line)||!plain(edit.fields)||!Object.keys(edit.fields).length||Object.keys(edit.fields).some(key=>!allowed.includes(key)||typeof edit.fields[key]!=='string'||edit.fields[key].length>1000))fail('CATALOG_CSV_REVIEW_INPUT','Choose an uploaded row and edit only its item details.');seen.add(edit.line);const row=known.get(edit.line);if(!row.editable)fail('CATALOG_CSV_REVIEW_COLUMNS','This row has the wrong number of columns. Remove it from this import or upload a corrected CSV file.');Object.assign(row.fields,edit.fields);}
  const removed=new Set();for(const line of removedLines){if(!Number.isSafeInteger(line)||!known.has(line)||removed.has(line))fail('CATALOG_CSV_REVIEW_INPUT','Choose each uploaded row to remove once.');removed.add(line);known.get(line).removed=true;}
  const lineMap=new Map(),cell=value=>'"'+String(value).replaceAll('"','""')+'"',lines=[RETAIL_CSV_HEADERS.join(',')];let nextLine=2;
  for(const row of sourceRows){if(row.removed)continue;if(!row.editable)fail('CATALOG_CSV_REVIEW_COLUMNS','An uploaded row has the wrong number of columns. Remove that row or choose a corrected CSV file.');const text=RETAIL_CSV_HEADERS.map(key=>cell(row.fields[key])).join(',');lineMap.set(nextLine,row.line);lines.push(text);nextLine+=1+(text.match(/\n/g)||[]).length;}
  const csv='\uFEFF'+lines.join('\r\n')+'\r\n';if(Buffer.byteLength(csv)>maxBytes)fail('CATALOG_CSV_TOO_LARGE','The edited import is too large. Use fewer rows or shorter item details.');
  return {csv,sourceRows,lineMap,empty:sourceRows.every(row=>row.removed)};
}

export function previewCatalogCsv(csvText,catalog,{newId=randomUUID,retail=false,maxBytes=MAX_CATALOG_CSV_BYTES}={}){
  const result={baseRevision:catalog.revision,catalogFingerprint:catalogFingerprint(catalog),addCount:0,updateCount:0,unchangedCount:0,preservedCount:catalog.items.length,errors:[],changes:[],canSave:false,items:catalog.items.map(item=>({...item})),...(retail?{retailCategories:(catalog.retailCategories||[]).map(category=>({...category}))}:{})};
  const fieldLabel=name=>retail?RETAIL_CSV_HEADERS[CATALOG_CSV_HEADERS.indexOf(name)]||name:name;
  let rows;try{rows=parseCsv(csvText,{maxBytes});}catch(error){if(error instanceof CounterUtilitiesError){result.errors.push({row:1,field:'csv',message:error.message});return result;}throw error;}
  if(!rows.length){result.errors.push({row:1,field:'headers',message:'The CSV file is empty. Download the template or export first.'});return result;}
  const header=rows.shift().cells.map(value=>{const name=value.trim();return retail?retailHeaders[name]||name:name;}),missing=CATALOG_CSV_HEADERS.filter(name=>!header.includes(name)),unknown=header.filter(name=>!CATALOG_CSV_HEADERS.includes(name)&&!(retail&&name==='retail_category'));
  if(missing.length||unknown.length||new Set(header).size!==header.length){result.errors.push({row:1,field:'headers',message:`Use these exact headers once each: ${(retail?RETAIL_CSV_HEADERS:CATALOG_CSV_HEADERS).join(', ')}.${missing.length?' Missing: '+missing.map(fieldLabel).join(', ')+'.':''}${unknown.length?' Unknown: '+unknown.join(', ')+'.':''}`});return result;}
  if(!rows.length){result.errors.push({row:2,field:'csv',message:'Add at least one item row before previewing an import.'});return result;}
  const touched=new Set(),seenIds=new Set(),seenBarcodes=new Set();
  for(const row of rows){let field='row';try{
    if(row.cells.length!==header.length)fail('CATALOG_CSV_COLUMNS',`Expected ${header.length} columns; found ${row.cells.length}.`);
    const raw=Object.fromEntries(header.map((name,index)=>[name,row.cells[index].trim()]));if(retail&&raw.barcode.startsWith("'")&&/^[A-Za-z0-9 _.-]+$/.test(raw.barcode.slice(1)))raw.barcode=raw.barcode.slice(1);field='id';const suppliedId=raw.id?utilityId(raw.id):'';
    let existing=suppliedId?catalog.items.find(item=>item.id===suppliedId):null;
    if(suppliedId&&!existing&&catalog.archiveReservations?.itemIds?.includes(suppliedId))fail('CATALOG_CSV_RETIRED','This item is retired. Restore the original from Retired items before importing changes. Its item ID and barcode are kept for its history.');
    if(retail&&suppliedId&&!existing)fail('CATALOG_CSV_MATCH','This item ID is not in the current inventory. For a new item, leave item_id blank.');
    const barcodeMatch=raw.barcode?catalog.items.find(item=>item.barcode&&(item.barcode===raw.barcode||csvSafeText(item.barcode)===raw.barcode)):null;
    if(suppliedId&&barcodeMatch&&barcodeMatch.id!==suppliedId)fail('CATALOG_CSV_MATCH','The item ID and barcode refer to different existing items.');if(!existing&&barcodeMatch)existing=barcodeMatch;
    const itemId=existing?.id||suppliedId||newId();if(seenIds.has(itemId))fail('CATALOG_CSV_DUPLICATE','An item ID appears more than once in this CSV.');seenIds.add(itemId);
    const decoded=(value,current)=>existing&&current!==undefined&&value===csvSafeText(current)?current:retail&&value.startsWith("'")&&formulaLike(value.slice(1))?value.slice(1):value;
    const keep=(value,current,fallback)=>retail&&value===''?(current??fallback):value;
    const boolean=(value,label)=>retail&&/^(yes|no)$/i.test(value)?value.toLowerCase()==='yes':csvBool(value,label);
    field='name';if(retail&&formulaLike(raw.name))fail('CATALOG_CSV_FORMULA','Use a plain item name, not a spreadsheet formula. An exported apostrophe-prefixed literal name can be kept.');const name=plain(keep(decoded(raw.name,existing?.name),existing?.name,''),'an item name',100,true);
    field='category';const category=keep(raw.category,existing?.category,'products');if(!['products','packing','services'].includes(category))fail('CATALOG_CSV_CATEGORY','Category must be products, packing or services. Tax treatment comes from the existing register settings.');
    field='price';const unitPriceCents=retail&&raw.price===''&&existing?existing.unitPriceCents:decimalCents(raw.price,'Selling price');field='barcode';const barcode=plain(keep(decoded(raw.barcode,existing?.barcode),existing?.barcode,''),'a barcode',80);if(barcode&&!/^[A-Za-z0-9 _.-]+$/.test(barcode))fail('CATALOG_CSV_BARCODE','Use a plain barcode containing letters, numbers, spaces, dots, hyphens or underscores.');if(barcode&&catalog.archiveReservations?.barcodes?.[barcode]&&catalog.archiveReservations.barcodes[barcode]!==itemId)fail('CATALOG_CSV_RETIRED_BARCODE','This barcode belongs to an earlier item. Open Retired items to restore the original, or use a different barcode for this new item.');if(barcode&&seenBarcodes.has(barcode))fail('CATALOG_CSV_DUPLICATE','This barcode appears more than once in the CSV.');if(barcode)seenBarcodes.add(barcode);
    field='track_stock';const trackStock=retail&&raw.track_stock===''?(existing?.trackStock??false):boolean(raw.track_stock,'Track stock');field='stock_quantity';const stockQuantity=retail&&raw.stock_quantity===''?(existing?.stockQuantity??0):csvQuantity(raw.stock_quantity,'Stock quantity');field='reorder_point';const reorderPoint=retail&&raw.reorder_point===''?(existing?.reorderPoint??0):csvQuantity(raw.reorder_point,'Low-stock warning');field='active';const active=retail&&raw.active===''?(existing?.active??true):boolean(raw.active,'Active');
    const item={...(existing||{}),id:itemId,name,category,unitPriceCents,barcode,trackStock,stockQuantity,reorderPoint,active};field='cost';if(raw.cost!=='')item.unitCostCents=decimalCents(raw.cost,'Cost');if(retail&&raw.retail_category){field='retail_category';if(formulaLike(raw.retail_category))fail('CATALOG_CSV_FORMULA','Use a plain store category name, not a spreadsheet formula.');const oldName=(catalog.retailCategories||[]).find(category=>category.id===existing?.retailCategoryId)?.name,groupName=plain(decoded(raw.retail_category,oldName),'a store category name',40,true);let group=result.retailCategories.find(category=>category.name.toLocaleLowerCase('en-US')===groupName.toLocaleLowerCase('en-US'));if(!group){if(result.retailCategories.length>=40)fail('CATALOG_CSV_CATEGORY','Use up to 40 store categories.');group={id:newId(),name:groupName};result.retailCategories.push(group);}item.retailCategoryId=group.id;}
    const index=result.items.findIndex(current=>current.id===itemId);if(index>=0)result.items[index]=item;else result.items.push(item);if(existing)touched.add(existing.id);
    const action=!existing?'add':JSON.stringify(item)===JSON.stringify(existing)?'unchanged':'update';if(action==='add')result.addCount++;else if(action==='update')result.updateCount++;else result.unchangedCount++;
    result.changes.push({row:row.line,action,id:itemId,name,barcode,category:item.category,price:centsText(item.unitPriceCents),stockQuantity});
  }catch(error){if(error instanceof CounterUtilitiesError)result.errors.push({row:row.line,field:fieldLabel(field),message:error.message});else throw error;}}
  const finalBarcodes=new Map();for(const item of result.items){if(!item.barcode)continue;if(finalBarcodes.has(item.barcode)){result.errors.push({row:0,field:'barcode',message:`Barcode ${item.barcode} would be assigned to multiple saved items.`});}else finalBarcodes.set(item.barcode,item.id);}
  if(result.items.length>MAX_CATALOG_ITEMS)result.errors.push({row:0,field:'catalog',message:CATALOG_CAPACITY_MESSAGE});
  result.preservedCount=catalog.items.length-touched.size;result.canSave=result.errors.length===0&&(result.addCount+result.updateCount)>0;return result;
}
