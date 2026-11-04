export const IDENTIFIER_CSV_HEADERS=Object.freeze(['item_id','current_barcode','extra_barcode','type','units_per_scan','supplier_name','supplier_sku']);
export const IDENTIFIER_CSV_MAX_BYTES=384*1024,IDENTIFIER_CSV_MAX_ROWS=2000;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v),uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,sha=/^[a-f0-9]{64}$/;
const fail=message=>{throw Error(message);},keys=(value,allowed)=>{if(!object(value)||Object.keys(value).some(k=>!allowed.includes(k)))fail('This extra-code file contains unsupported details. Keep its original file.');};
export const identifierCsvTemplate=()=> '\uFEFF'+IDENTIFIER_CSV_HEADERS.join(',')+'\r\n';
export function parseIdentifierCsv(csv){
 if(typeof csv!=='string'||new TextEncoder().encode(csv).length>IDENTIFIER_CSV_MAX_BYTES||/[\u0000\u000b\u000c]/.test(csv))fail('Choose an extra-code CSV file up to 384 KB.');
 const rows=[];let cells=[],cell='',quoted=false,after=false,line=1,start=1;
 const finish=()=>{cells.push(cell);if(cells.some(v=>v!==''))rows.push({line:start,cells});cells=[];cell='';after=false;start=line+1;if(rows.length>IDENTIFIER_CSV_MAX_ROWS+1)fail('Keep up to 2,000 extra-code rows in one file.');};
 const text=csv.replace(/^\uFEFF/,'');for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;after=true;}}else{cell+=c;if(c==='\n')line++;}continue;}if(after&&!['\r','\n',','].includes(c))fail('Row '+start+': only a comma or line break may follow a quoted value.');if(c==='"'){if(cell)fail('Row '+start+': quote the entire cell.');quoted=true;}else if(c===','){cells.push(cell);cell='';after=false;}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finish();line++;}else cell+=c;}
 if(quoted)fail('Close the final quoted CSV cell.');if(cell||cells.length)finish();if(!rows.length||rows[0].cells.join(',')!==IDENTIFIER_CSV_HEADERS.join(','))fail('Use the separate Extra barcodes template. Product prices and stock are imported elsewhere.');
 return rows.slice(1).map(row=>{if(row.cells.length!==IDENTIFIER_CSV_HEADERS.length)fail('Row '+row.line+': keep all seven template columns.');const fields=Object.fromEntries(IDENTIFIER_CSV_HEADERS.map((key,i)=>[key,row.cells[i].trim().replace(/^'(?=[0-9])/,'')]));if(Object.values(fields).some(value=>value.length>200))fail('Row '+row.line+': keep each code field within 200 characters.');return {line:row.line,fields};});
}
export function validateIdentifierImportData(value){
 keys(value,['version','csv','fileName','edits','removedLines','pendingCommit']);if(value.version!==1||typeof value.fileName!=='string'||!value.fileName.trim()||value.fileName.length>180||/[\u0000-\u001f\u007f<>]/.test(value.fileName)||!Array.isArray(value.edits)||!Array.isArray(value.removedLines))fail('Keep the original extra-code file and its supported row edits.');
 const rows=parseIdentifierCsv(value.csv),lines=new Set(rows.map(row=>row.line)),edited=new Set(),removed=new Set();
 if(value.edits.length>IDENTIFIER_CSV_MAX_ROWS||value.removedLines.length>IDENTIFIER_CSV_MAX_ROWS)fail('This extra-code draft has too many row edits.');
 for(const edit of value.edits){keys(edit,['line','fields']);if(!lines.has(edit.line)||edited.has(edit.line))fail('Choose an original row once when editing codes.');edited.add(edit.line);keys(edit.fields,IDENTIFIER_CSV_HEADERS);for(const field of Object.values(edit.fields))if(typeof field!=='string'||field.length>200||/[\u0000-\u001f\u007f<>]/.test(field))fail('Keep code fields as short plain text.');}
 for(const line of value.removedLines){if(!lines.has(line)||removed.has(line))fail('Choose each original row once when removing codes.');removed.add(line);}
 if(value.pendingCommit!==undefined){keys(value.pendingCommit,['requestId','contentFingerprint']);if(!uuid.test(value.pendingCommit.requestId||'')||!sha.test(value.pendingCommit.contentFingerprint||''))fail('Keep the original code-import save request.');}
 return structuredClone(value);
}
export function identifierImportContent(value){const data=validateIdentifierImportData(value);return {version:1,csv:data.csv,fileName:data.fileName,edits:data.edits,removedLines:data.removedLines};}
export function identifierImportRows(value){const data=validateIdentifierImportData(value),edits=new Map(data.edits.map(row=>[row.line,row.fields])),removed=new Set(data.removedLines);return parseIdentifierCsv(data.csv).map(row=>({...row,fields:{...row.fields,...edits.get(row.line)},removed:removed.has(row.line)}));}
