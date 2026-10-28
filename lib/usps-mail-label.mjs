import {inflateSync} from 'node:zlib';

import {createHash} from 'node:crypto';

import {validateZpl} from './printer.mjs';

export const MAX_USPS_POSTAGE_PNG_BYTES=2*1024*1024;

const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);

const CRC=Uint32Array.from({length:256},(_,value)=>{let n=value;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});

export function pngCrc32(buffer){let crc=0xffffffff;for(const byte of buffer)crc=CRC[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}

export const postageDigest=buffer=>createHash('sha256').update(buffer).digest('hex');

export class PostageImageError extends Error{constructor(message='The original USPS postage image is not a supported 203 DPI 4 × 6 or 6 × 4 static PNG. Keep the purchase hold and recover the same original label; do not buy postage again.'){super(message);this.name='PostageImageError';this.code='USPS_POSTAGE_IMAGE_INVALID';}}

const bad=()=>{throw new PostageImageError();};

const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};

/** Decode only bounded, noninterlaced PNG. No canvas, smoothing, resizing or PDF execution. */

export function decodePostagePng(input){

  if(!Buffer.isBuffer(input)||input.length<45||input.length>MAX_USPS_POSTAGE_PNG_BYTES||!input.subarray(0,8).equals(SIGNATURE))bad();

  let offset=8,width,height,depth,type,palette,transparency,started=false,ended=false,idatEnded=false,parts=[],chunks=0,physical=false;

  while(offset<input.length){if(++chunks>1000||offset+12>input.length)bad();const length=input.readUInt32BE(offset),name=input.toString('latin1',offset+4,offset+8),end=offset+12+length;if(length>MAX_USPS_POSTAGE_PNG_BYTES||end>input.length||!/^[A-Za-z]{4}$/.test(name)||name[2]!==name[2].toUpperCase())bad();const data=input.subarray(offset+8,end-4);if(pngCrc32(input.subarray(offset+4,end-4))!==input.readUInt32BE(end-4))bad();

    if(chunks===1&&name!=='IHDR'||chunks!==1&&name==='IHDR'||ended)bad();

    if(name==='IHDR'){if(length!==13)bad();width=data.readUInt32BE(0);height=data.readUInt32BE(4);depth=data[8];type=data[9];if(!((width===812&&height===1218)||(width===1218&&height===812))||data[10]!==0||data[11]!==0||data[12]!==0||!([0,3].includes(type)&&[1,2,4,8].includes(depth)||[2,4,6].includes(type)&&depth===8))bad();}

    else if(name==='PLTE'){if(started||palette||![2,3,6].includes(type)||!length||length%3||length>768||type===3&&length/3>2**depth)bad();palette=Buffer.from(data);}

    else if(name==='tRNS'){if(started||transparency||!length||![0,2,3].includes(type)||type===0&&length!==2||type===2&&length!==6||type===3&&(!palette||length>palette.length/3))bad();if(type===0&&data.readUInt16BE(0)>2**depth-1||type===2&&[0,2,4].some(i=>data.readUInt16BE(i)>255))bad();transparency=Buffer.from(data);}

    else if(name==='pHYs'){if(started||physical||length!==9||data[8]>1||data[8]===1&&([data.readUInt32BE(0),data.readUInt32BE(4)].some(v=>Math.abs(v*0.0254-203)>0.6)))bad();physical=true;}

    else if(name==='IDAT'){if(idatEnded||type===3&&!palette)bad();started=true;parts.push(data);}

    else if(name==='IEND'){if(length!==0||!started||end!==input.length)bad();ended=true;}

    else{if(['acTL','fcTL','fdAT'].includes(name)||name[0]===name[0].toUpperCase())bad();if(started)idatEnded=true;}

    offset=end;

  }

  if(!ended)bad();const channels={0:1,2:3,3:1,4:2,6:4}[type],stride=Math.ceil(width*channels*depth/8),bpp=Math.max(1,Math.ceil(channels*depth/8)),expected=(stride+1)*height,compressed=Buffer.concat(parts);if(!compressed.length||expected>6*1024*1024)bad();let inflated;try{const result=inflateSync(compressed,{maxOutputLength:expected,info:true});if(result.engine.bytesWritten!==compressed.length)bad();inflated=result.buffer;}catch{bad();}if(inflated.length!==expected)bad();const pixels=Buffer.alloc(stride*height);

  for(let y=0;y<height;y++){const filter=inflated[y*(stride+1)];if(filter>4)bad();for(let x=0;x<stride;x++){const a=x>=bpp?pixels[y*stride+x-bpp]:0,b=y?pixels[(y-1)*stride+x]:0,c=y&&x>=bpp?pixels[(y-1)*stride+x-bpp]:0,predictor=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);pixels[y*stride+x]=(inflated[y*(stride+1)+1+x]+predictor)&255;}}

  const outWidth=812,outHeight=1218,rowBytes=Math.ceil(outWidth/8),bitmap=Buffer.alloc(rowBytes*outHeight);let ink=0;

  const sample=(row,x)=>{if(depth===8)return row[x];const bit=x*depth;return (row[bit>>3]>>(8-depth-(bit&7)))&((1<<depth)-1);};

  for(let y=0;y<height;y++){const row=pixels.subarray(y*stride,(y+1)*stride);for(let x=0;x<width;x++){let r,g,b,a=255;

    if(type===0){const raw=sample(row,x);r=g=b=raw*255/((1<<depth)-1);if(transparency&&raw===transparency.readUInt16BE(0))a=0;}

    else if(type===3){const index=sample(row,x);if(index*3+2>=palette.length)bad();[r,g,b]=palette.subarray(index*3,index*3+3);a=transparency&&index<transparency.length?transparency[index]:255;}

    else if(type===2){[r,g,b]=row.subarray(x*3,x*3+3);if(transparency&&r===transparency.readUInt16BE(0)&&g===transparency.readUInt16BE(2)&&b===transparency.readUInt16BE(4))a=0;}

    else if(type===4){r=g=b=row[x*2];a=row[x*2+1];}

    else [r,g,b,a]=row.subarray(x*4,x*4+4);

    // Composite transparency onto white, then make the ZPL monochrome pixel.

    const red=r*a/255+255-a,green=g*a/255+255-a,blue=b*a/255+255-a;if(!((red===0&&green===0&&blue===0)||(red===255&&green===255&&blue===255)))bad();if(red===0){const tx=width===812?x:height-1-y,ty=width===812?y:x;bitmap[ty*rowBytes+(tx>>3)]|=128>>(tx&7);ink++;}

  }}if(!ink)bad();return {sourceWidth:width,sourceHeight:height,width:outWidth,height:outHeight,rowBytes,bitmap,rotation:width===812?0:90};

}

// Zebra ASCII graphics: repeat counts G..Y / g..z, comma white fill and

// colon previous row. Two contiguous fields keep EACH ^GF below its 99,999-byte

// documented limit. Their combined pixels are the original rigidly rotated image.

function graphicRows(bitmap,rowBytes){let previous=null,out='';for(let offset=0;offset<bitmap.length;offset+=rowBytes){const row=bitmap.subarray(offset,offset+rowBytes).toString('hex').toUpperCase();if(row===previous){out+=':';continue;}previous=row;const trimmed=row.replace(/0+$/,'');for(let i=0;i<trimmed.length;){let end=i+1;while(trimmed[end]===trimmed[i])end++;let count=end-i,large=count>=20;while(count>=400){out+='z';count-=400;}if(count>=20){out+=String.fromCharCode(102+Math.floor(count/20));count%=20;}if(count>1||large&&count===1)out+=String.fromCharCode(70+count);out+=trimmed[i];i=end;}if(trimmed.length<row.length)out+=',';}return out;}

export function postagePngToZpl(input){const decoded=decodePostagePng(input),fields=[];for(let y=0;y<decoded.height;y+=609){const band=decoded.bitmap.subarray(y*decoded.rowBytes,Math.min(y+609,decoded.height)*decoded.rowBytes);fields.push(`^FO0,${y}^GFA,${band.length},${band.length},${decoded.rowBytes},${graphicRows(band,decoded.rowBytes)}^FS`);}const zpl=Buffer.from(`^XA\n^PW812\n^LL1218\n^LH0,0\n${fields.join('\n')}\n^PQ1\n^XZ`,'ascii');validateZpl(zpl.toString('base64'));return {...decoded,dataBase64:zpl.toString('base64'),originalSha256:postageDigest(input),derivedZplSha256:postageDigest(zpl)};}

export function validateUntrackedPostageLabel(label,job){

  const validId=(v,prefix)=>typeof v==='string'&&new RegExp(`^${prefix}_[A-Za-z0-9]{8,64}$`).test(v);if(job?.kind!=='untracked_postage'||job.carrier!=='usps'||job.shipment?.carrierOptions?.mailpieceKind!=='untracked_first'||job.shipment?.packagingChoice?.postageOnly!==true||job.shipment?.serviceCode!=='First'||job.shipment?.packages||label?.kind!=='untracked_postage'||!validId(label.providerShipmentId,'shp')||label.providerShipmentId!==job.shipment.carrierOptions.remoteId||!validId(label.postageLabelId,'pl')||label.format!=='ZPL'||label.dpi!==203||label.widthInches!==4||label.heightInches!==6||label.packageSequenceNumber!==1||label.trackingNumber!==null||typeof label.originalPngBase64!=='string'||label.originalPngBase64.length>Math.ceil(MAX_USPS_POSTAGE_PNG_BYTES/3)*4)bad();const original=Buffer.from(label.originalPngBase64,'base64');if(original.toString('base64')!==label.originalPngBase64)bad();const raster=postagePngToZpl(original);for(const key of ['dataBase64','originalSha256','derivedZplSha256','sourceWidth','sourceHeight','rotation'])if(label[key]!==raster[key])bad();return label;

}



/** Dedicated persisted kind is established before payment; missing parcel tracking

 * can never turn an ordinary tracked label into untracked postage. */

export function validateUntrackedPostageRecord(record,{previous=null}={}){

  const marker=record?.shipment?.carrierOptions?.mailpieceKind==='untracked_first',hasLabel=record?.labels?.some(label=>label?.kind==='untracked_postage');

  if(previous&&(previous.kind==='untracked_postage')!==(record?.kind==='untracked_postage'))bad();

  if(record?.kind!=='untracked_postage'){if(marker||hasLabel)bad();return record;}

  if(!marker||record.carrier!=='usps'||record.source!=='api'||record.shipment.carrierOptions.provider!=='easypost'||record.shipment.carrierOptions.kind!=='shipment'||record.shipment.packagingChoice?.kind!=='postal'||record.shipment.packagingChoice.carrier!=='usps'||record.shipment.packagingChoice.postageOnly!==true||record.shipment.packagingChoice.uspsMailing||!['Letter','Flat'].includes(record.shipment.packagingChoice.predefinedPackage)||record.shipment.serviceCode!=='First'||record.shipment.destination?.countryCode!=='US'||record.shipment.origin?.countryCode!=='US'||record.shipment.packages||record.packageCount!==1||record.trackingNumber!==null||record.trackingNumbers?.length||record.documents?.length||!Array.isArray(record.labels)||record.labels.length>1)bad();

  if(record.postageRecovered!==undefined&&typeof record.postageRecovered!=='boolean'||previous?.postageRecovered===true&&record.postageRecovered!==true||record.postagePrintStartedAt!==undefined&&(typeof record.postagePrintStartedAt!=='string'||!Number.isFinite(Date.parse(record.postagePrintStartedAt)))||previous?.postagePrintStartedAt&&previous.postagePrintStartedAt!==record.postagePrintStartedAt)bad();
  if(previous&&JSON.stringify(previous.shipment)!==JSON.stringify(record.shipment))bad();

  if(['purchased','void_requested','voided'].includes(record.status)&&record.labels.length!==1)bad();

  if(record.labels.length){validateUntrackedPostageLabel(record.labels[0],record);if(record.shipmentId!==record.labels[0].providerShipmentId||JSON.stringify(record.easypostShipmentIds)!==JSON.stringify([record.shipmentId])||JSON.stringify(record.packages)!==JSON.stringify([{sequenceNumber:1,trackingNumber:null}]))bad();}

  if(previous?.labels?.length&&JSON.stringify(previous.labels)!==JSON.stringify(record.labels))bad();

  if(record.postagePrintRequests!==undefined){if(!Array.isArray(record.postagePrintRequests)||record.postagePrintRequests.length>100||new Set(record.postagePrintRequests.map(item=>item.requestId)).size!==record.postagePrintRequests.length||record.postagePrintRequests.some(item=>!item||!/^[a-f0-9-]{36}$/i.test(item.requestId)||!/^[a-f0-9]{64}$/.test(item.fingerprint)||typeof item.reason!=='string'||item.reason.length<10||item.reason.length>300||item.queueChecked!==true||item.originalNotUsed!==true||!Number.isFinite(Date.parse(item.at))))bad();if(previous?.postagePrintRequests?.some((item,i)=>JSON.stringify(item)!==JSON.stringify(record.postagePrintRequests[i])))bad();}

  return record;

}

export function validateUntrackedPostageRecords(records){const shipments=new Set(),labels=new Set();for(const record of records){validateUntrackedPostageRecord(record);if(record.kind!=='untracked_postage')continue;const id=record.shipment.carrierOptions.remoteId;if(shipments.has(id))bad();shipments.add(id);for(const label of record.labels){if(labels.has(label.postageLabelId))bad();labels.add(label.postageLabelId);}}return records;}

