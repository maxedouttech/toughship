import {inflateSync} from 'node:zlib';

export const MAX_RECEIPT_LOGO_BYTES=32*1024;
export const MAX_RECEIPT_LOGO_WIDTH=400;
export const MAX_RECEIPT_LOGO_HEIGHT=200;
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>structuredClone(value);
export class ReceiptBrandingError extends Error{
  constructor(code,message,status=400){super(message);this.name='ReceiptBrandingError';this.code=code;this.status=status;}
}
const fail=(code,message,status)=>{throw new ReceiptBrandingError(code,message,status);};
const invalid=()=>fail('RECEIPT_LOGO_INVALID','Choose a PNG or JPG logo again. ShipSimple saves a small, safe receipt image.');
const CRC_TABLE=Uint32Array.from({length:256},(_,value)=>{for(let i=0;i<8;i++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
export function receiptLogoCrc32(bytes){let value=0xffffffff;for(const byte of bytes)value=CRC_TABLE[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;}

/** Only small static 8-bit RGB/RGBA PNG pixels survive. No URLs, SVG or metadata. */
export function normalizeReceiptLogo(value){
  if(!plain(value)||Object.keys(value).some(key=>!['dataUrl','width','height'].includes(key))||typeof value.dataUrl!=='string'||!Number.isSafeInteger(value.width)||!Number.isSafeInteger(value.height)||value.width<1||value.height<1||value.width>MAX_RECEIPT_LOGO_WIDTH||value.height>MAX_RECEIPT_LOGO_HEIGHT)invalid();
  const prefix='data:image/png;base64,';
  if(!value.dataUrl.startsWith(prefix)||value.dataUrl.length>prefix.length+Math.ceil(MAX_RECEIPT_LOGO_BYTES/3)*4)invalid();
  const encoded=value.dataUrl.slice(prefix.length);
  if(!encoded||encoded.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))invalid();
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.length>MAX_RECEIPT_LOGO_BYTES||bytes.toString('base64')!==encoded||!bytes.subarray(0,8).equals(SIGNATURE))invalid();
  let offset=8,header=null,ended=false,sawData=false,dataEnded=false,chunks=0;
  const output=[SIGNATURE],compressed=[];
  while(offset<bytes.length){
    if(++chunks>40||bytes.length-offset<12)invalid();
    const length=bytes.readUInt32BE(offset),end=offset+12+length;
    if(end>bytes.length)invalid();
    const type=bytes.toString('ascii',offset+4,offset+8),body=bytes.subarray(offset+8,offset+8+length),chunk=bytes.subarray(offset,end);
    if(!/^[A-Za-z]{4}$/.test(type)||receiptLogoCrc32(bytes.subarray(offset+4,offset+8+length))!==bytes.readUInt32BE(offset+8+length))invalid();
    if(!header&&type!=='IHDR')invalid();
    if(type==='IHDR'){
      if(header||length!==13||body.readUInt32BE(0)!==value.width||body.readUInt32BE(4)!==value.height||body[8]!==8||![2,6].includes(body[9])||body[10]!==0||body[11]!==0||body[12]!==0)invalid();
      header={channels:body[9]===6?4:3};output.push(chunk);
    }else if(type==='IDAT'){
      if(dataEnded||!length)invalid();sawData=true;compressed.push(body);output.push(chunk);
    }else if(type==='IEND'){
      if(length||!sawData||end!==bytes.length)invalid();ended=true;output.push(chunk);
    }else{
      if(!['sRGB','gAMA','pHYs','cHRM'].includes(type)||length>32)invalid();
      if(sawData)dataEnded=true;
      // Ancillary colour/profile/physical-size bytes are not part of the saved logo.
    }
    offset=end;if(ended)break;
  }
  if(!header||!ended||offset!==bytes.length)invalid();
  const rowBytes=value.width*header.channels+1,expected=rowBytes*value.height,input=Buffer.concat(compressed);
  let pixels;
  try{const result=inflateSync(input,{maxOutputLength:expected,info:true});pixels=result.buffer;if(result.engine.bytesWritten!==input.length)invalid();}catch{invalid();}
  if(pixels.length!==expected)invalid();
  for(let row=0;row<value.height;row++)if(pixels[row*rowBytes]>4)invalid();
  return {dataUrl:prefix+Buffer.concat(output).toString('base64'),width:value.width,height:value.height};
}

export function validateReceiptBrandingSnapshot(value){
  if(!plain(value)||Object.keys(value).some(key=>!['revision','logo'].includes(key))||!Number.isSafeInteger(value.revision)||value.revision<0||value.revision>=Number.MAX_SAFE_INTEGER||!Object.hasOwn(value,'logo'))fail('RECEIPT_BRANDING_INVALID','The saved receipt logo settings need owner review.');
  if(value.logo!==null&&JSON.stringify(normalizeReceiptLogo(value.logo))!==JSON.stringify(value.logo))fail('RECEIPT_BRANDING_INVALID','The saved receipt image is not a supported receipt logo.');
  return value;
}
export function receiptLogoFromStore(data){
  if(data?.receiptBranding===undefined)return null;
  try{return copy(validateReceiptBrandingSnapshot(data.receiptBranding).logo);}catch{return null;}
}
export function receiptLogoHtml(value){
  if(!value)return '';
  try{const logo=normalizeReceiptLogo(value);return `<div class="receipt-logo"><img src="${logo.dataUrl}" alt="Store logo" width="${logo.width}" height="${logo.height}"></div>`;}catch{return '';}
}
export const RECEIPT_LOGO_CSS='.receipt-logo{margin:0 0 12px}.receipt-logo img{display:block;width:auto;height:auto;max-width:100%;max-height:100px;object-fit:contain}';

export function createReceiptBrandingApi({store,security}={}){
  const state=()=>{
    const value=store.read().receiptBranding;
    return value===undefined?{revision:0,logo:null}:copy(validateReceiptBrandingSnapshot(value));
  };
  const owner=session=>{
    security.requireManager(session);
    if(typeof session?.counterPermissionCheckNow==='function'){
      const actor=session.counterPermissionCheckNow('owner');
      if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});fail('RECEIPT_LOGO_ACCESS_REQUIRED','Unlock Store settings again before changing the receipt logo.',401);}
      if(actor?.kind!=='owner'||actor.authenticated!==true)fail('RECEIPT_LOGO_ACCESS_REQUIRED','Unlock Store settings again before changing the receipt logo.',401);
    }else if(typeof session?.counterPermissionCheck==='function')fail('RECEIPT_LOGO_ACCESS_REQUIRED','Unlock Store settings again before changing the receipt logo.',401);
    security.requireManager(session);
  };
  return {state,async handle(req,res,url,session,payload={}){
    if(url.pathname!=='/api/receipt-branding')return false;
    const send=value=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
    if(req.method==='GET')return send(state());
    if(req.method!=='POST')fail('RECEIPT_LOGO_ROUTE_NOT_FOUND','This receipt logo action was not found.',404);
    security.assertMutation(req,session);owner(session);security.rateLimit(session,'receipt-logo',{limit:20,windowMs:60000});
    if(!plain(payload)||Object.keys(payload).some(key=>!['expectedRevision','logo'].includes(key))||!Number.isSafeInteger(payload.expectedRevision)||payload.expectedRevision<0||payload.expectedRevision>=Number.MAX_SAFE_INTEGER-1||!Object.hasOwn(payload,'logo'))fail('RECEIPT_LOGO_REQUEST_INVALID','Reopen receipt settings before changing the logo.');
    const logo=payload.logo===null?null:normalizeReceiptLogo(payload.logo);
    await store.update(data=>{
      owner(session);
      if(data.maintenanceRestorePending)fail('RESTORE_RESTART_REQUIRED','Finish the pending recovery before changing the receipt logo.',409);
      const current=data.receiptBranding===undefined?{revision:0,logo:null}:validateReceiptBrandingSnapshot(data.receiptBranding);
      if(current.revision!==payload.expectedRevision)fail('RECEIPT_LOGO_CHANGED','The receipt logo changed at another register. Reopen receipt settings to see the latest logo.',409);
      data.receiptBranding={revision:current.revision+1,logo};
    });
    owner(session);return send(state());
  }};
}
