import {createHash} from 'node:crypto';
import {importedImageDimensions} from '../dist/imported-labels-file.mjs';

export const IMPORTED_LABELS_FORMAT='shipsimple-imported-label-v1';
export const MAX_IMPORTED_LABEL_FILE_BYTES=2*1024*1024;
export const MAX_IMPORTED_LABEL_RECORD_BYTES=8*1024*1024;
export const MAX_IMPORTED_LABEL_PAGES=8;
export const IMPORTED_LABEL_PATH_RE=/^imported-labels\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.protected\.json$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
export class ImportedLabelsError extends Error{constructor(code,message,status=400){super(message);this.name='ImportedLabelsError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new ImportedLabelsError(code,message,status);};
export const importedLabelDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const importedLabelFingerprint=normalized=>importedLabelDigest(Buffer.from(JSON.stringify(normalized)));
export function importedLabelId(id){if(typeof id!=='string'||!UUID.test(id))fail('IMPORTED_LABEL_ID_INVALID','Choose a saved imported label.');return id;}
function bytesFromBase64(value,maxBytes){if(typeof value!=='string'||!value.length||value.length>Math.ceil(maxBytes/3)*4||value.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))fail('IMPORTED_LABEL_FILE_INVALID','Choose a supported 4 × 6 PDF, PNG or JPEG label.');const bytes=Buffer.from(value,'base64');if(!bytes.length||bytes.length>maxBytes||bytes.toString('base64')!==value)fail('IMPORTED_LABEL_FILE_INVALID','The label file is incomplete or too large.');return bytes;}
function text(value,max){return typeof value==='string'&&value.trim()&&value===value.trim()&&value.length<=max&&!/[\u0000-\u001f\u007f<>\\/]/.test(value);}
function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value));}
function kind(bytes){if(bytes.subarray(0,5).equals(Buffer.from('%PDF-')))return 'application/pdf';if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return 'image/jpeg';fail('IMPORTED_LABEL_TYPE_UNSUPPORTED','Choose a PDF, PNG or JPEG. Raw Zebra files and other file types cannot be imported.');}
export function normalizeImportedLabel(input,{dpi}={}){
  if(!object(input)||![203,300].includes(dpi)||!text(input.filename,120))fail('IMPORTED_LABEL_FILE_INVALID','Choose a label file with a short, ordinary file name.');
  const bytes=bytesFromBase64(input.originalBase64,MAX_IMPORTED_LABEL_FILE_BYTES),mime=kind(bytes);
  if(mime!=='application/pdf'){let size;try{size=importedImageDimensions(bytes);}catch{fail('IMPORTED_LABEL_FILE_INVALID','The image header is incomplete. Choose the original PNG or JPEG label.');}if(size.width!==dpi*4||size.height!==dpi*6)fail('IMPORTED_LABEL_SIZE_INVALID',`Choose an original ${dpi*4} × ${dpi*6} pixel image for this ${dpi} dpi Zebra. Images will not be stretched or cropped.`);}
  if(!Array.isArray(input.pages)||!input.pages.length||input.pages.length>MAX_IMPORTED_LABEL_PAGES||mime!=='application/pdf'&&input.pages.length!==1)fail('IMPORTED_LABEL_PAGE_LIMIT','Import 1–8 label pages. Each page must be exactly 4 × 6 inches.');
  const width=dpi*4,height=dpi*6,rowBytes=Math.ceil(width/8),pageBytes=rowBytes*height;
  const pages=input.pages.map((page,index)=>{
    if(!object(page)||page.width!==width||page.height!==height)fail('IMPORTED_LABEL_SIZE_INVALID',`Each label must be 4 × 6 inches at the Zebra’s ${dpi} dpi resolution. Save a portrait 4 × 6 label from the carrier.`);
    const bitmap=bytesFromBase64(page.bitmapBase64,pageBytes);if(bitmap.length!==pageBytes)fail('IMPORTED_LABEL_BITMAP_INVALID','The prepared label is incomplete. Choose the original file again.');
    if(width%8){const mask=(1<<(8-width%8))-1;for(let row=0;row<height;row++)if(bitmap[(row+1)*rowBytes-1]&mask)fail('IMPORTED_LABEL_BITMAP_INVALID','The prepared label has pixels outside its 4 × 6 boundary.');}
    let ink=0;for(const byte of bitmap)if(byte)ink++;if(!ink)fail('IMPORTED_LABEL_EMPTY','This label page is blank. Choose the original shipping label.');
    return {sequenceNumber:index+1,width,height,rowBytes,bitmapBase64:page.bitmapBase64,sha256:importedLabelDigest(bitmap)};
  });
  return {filename:input.filename,mime,originalBase64:input.originalBase64,originalBytes:bytes.length,originalSha256:importedLabelDigest(bytes),dpi,widthInches:4,heightInches:6,pages};
}
export function importedLabelZpl(page,dpi){
  const normalized=normalizeBitmapPage(page,dpi),bytes=Buffer.from(normalized.bitmapBase64,'base64');
  const zpl=`^XA\n^PW${normalized.width}\n^LL${normalized.height}\n^LH0,0\n^FO0,0^GFA,${bytes.length},${bytes.length},${normalized.rowBytes},${bytes.toString('hex').toUpperCase()}^FS\n^PQ1\n^XZ`;
  return Buffer.from(zpl,'ascii').toString('base64');
}
function normalizeBitmapPage(page,dpi){if(!object(page)||![203,300].includes(dpi)||page.width!==dpi*4||page.height!==dpi*6||page.rowBytes!==Math.ceil(page.width/8))fail('IMPORTED_LABEL_BITMAP_INVALID','The saved label size is invalid.');const bytes=bytesFromBase64(page.bitmapBase64,page.rowBytes*page.height);if(bytes.length!==page.rowBytes*page.height||importedLabelDigest(bytes)!==page.sha256)fail('IMPORTED_LABEL_BITMAP_INVALID','The saved label pixels could not be verified.');return page;}
export function validateImportedLabelRecord(record){
  const bad=()=>fail('IMPORTED_LABEL_RECORD_INVALID','A saved imported label needs a protected-record review. Nothing will print automatically.',500);
  try{
    if(!object(record)||record.version!==1||!validDate(record.createdAt)||!validDate(record.updatedAt)||!text(record.actorName,80)||!HASH.test(record.fingerprint||''))bad();importedLabelId(record.id);
    const normalized=normalizeImportedLabel(record,{dpi:record.dpi});
    for(const key of ['mime','originalBytes','originalSha256','widthInches','heightInches'])if(record[key]!==normalized[key])bad();
    if(record.fingerprint!==importedLabelFingerprint(normalized)||JSON.stringify(record.pages)!==JSON.stringify(normalized.pages)||!Array.isArray(record.attempts)||record.attempts.length>64)bad();
    const ids=new Set();for(const attempt of record.attempts){if(!object(attempt)||!UUID.test(attempt.id||'')||ids.has(attempt.id)||!HASH.test(attempt.fingerprint||'')||!validDate(attempt.startedAt)||!text(attempt.actorName,80)||!['printing','queued','unknown','failed'].includes(attempt.status)||typeof attempt.reprint!=='boolean'||!text(attempt.printerName,256)||attempt.dpi!==record.dpi||!Array.isArray(attempt.pages)||attempt.pages.length!==record.pages.length)bad();ids.add(attempt.id);if(attempt.finishedAt!==undefined&&!validDate(attempt.finishedAt))bad();
      for(const [index,page]of attempt.pages.entries()){if(!object(page)||page.sequenceNumber!==index+1||!['pending','printing','queued','unknown','failed'].includes(page.status)||!(page.windowsJobId===null||Number.isSafeInteger(page.windowsJobId)&&page.windowsJobId>0))bad();}
      if(attempt.status==='queued'&&attempt.pages.some(page=>page.status!=='queued'||!page.windowsJobId)||attempt.status!=='printing'&&attempt.finishedAt===undefined)bad();
    }
    if(Buffer.byteLength(JSON.stringify(record),'utf8')>MAX_IMPORTED_LABEL_RECORD_BYTES)bad();
    return record;
  }catch(error){if(error?.code==='IMPORTED_LABEL_RECORD_INVALID')throw error;bad();}
}
export function publicImportedLabel(record,{active=false,includePages=false}={}){
  const last=record.attempts.at(-1),uncertain=last?.status==='printing'&&!active;
  const attempts=record.attempts.map(attempt=>{const interrupted=attempt.status==='printing'&&(!active||attempt!==last);return {...attempt,...(interrupted?{status:'unknown'}:{}),pages:attempt.pages.map(page=>({...page,...(page.status==='printing'&&interrupted?{status:'unknown'}:{})}))};});
  return {id:record.id,filename:record.filename,mime:record.mime,createdAt:record.createdAt,updatedAt:record.updatedAt,originalSha256:record.originalSha256,dpi:record.dpi,pageCount:record.pages.length,status:uncertain?'unknown':last?.status||'ready',requiresQueueCheck:!!last,attempts,...(includePages?{pages:record.pages.map(page=>({...page}))}:{})};
}
