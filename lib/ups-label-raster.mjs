import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {pngCrc32} from './usps-mail-label.mjs';
import {validateZpl} from './printer.mjs';

export const MAX_UPS_IMAGE_BYTES=2*1024*1024;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=()=>{const error=new Error('The original UPS image does not fit the checked 4 × 6 print format. Keep this shipment and its carrier original; check the saved result instead of buying postage again.');error.code='UPS_LABEL_IMAGE_INVALID';throw error;};
const shape=(width,height)=>{for(const dpi of [200,203,300])for(const inches of [6,7]){if(width===4*dpi&&height===inches*dpi)return {dpi,inches,rotation:0};if(height===4*dpi&&width===inches*dpi)return {dpi,inches,rotation:90};}fail();};
const checked=input=>{if(!Buffer.isBuffer(input)||input.length<14||input.length>MAX_UPS_IMAGE_BYTES)fail();return input;};
const rgb=(r,g,b,a=255)=>{r=r*a/255+255-a;g=g*a/255+255-a;b=b*a/255+255-a;if(r===0&&g===0&&b===0)return 1;if(r===255&&g===255&&b===255)return 0;fail();};

/** Static full-frame GIF87a/89a only. Palette/index/LZW bounds precede allocation. */
export function decodeUpsGif(input){
 checked(input);if(!['GIF87a','GIF89a'].includes(input.toString('ascii',0,6))||input.length<20)fail();
 const width=input.readUInt16LE(6),height=input.readUInt16LE(8),packed=input[10];shape(width,height);let at=13,palette,transparent=null,frame=null,frames=0,blocks=0,control=false;
 const take=count=>{if(!Number.isSafeInteger(count)||count<0||at+count>input.length)fail();const bytes=input.subarray(at,at+count);at+=count;return bytes;};
 const colors=count=>Buffer.from(take(count*3));if(packed&128)palette=colors(2**((packed&7)+1));
 const subblocks=()=>{const parts=[];let total=0;for(;;){const count=take(1)[0];if(!count)break;total+=count;if(total>MAX_UPS_IMAGE_BYTES||parts.length>=16384)fail();parts.push(take(count));}return Buffer.concat(parts);};
 while(at<input.length){if(++blocks>1000)fail();const kind=take(1)[0];if(kind===0x3b){if(at!==input.length||frames!==1)return fail();return {width,height,pixels:frame};}
  if(kind===0x21){const extension=take(1)[0];if(extension===0xf9){if(control||frames||take(1)[0]!==4)fail();const gce=take(4);if(gce[0]&0xe0||(gce[0]>>2&7)>1||gce.readUInt16LE(1)!==0||take(1)[0]!==0)fail();transparent=gce[0]&1?gce[3]:null;control=true;}else if(extension===0xfe)subblocks();else fail();continue;}
  if(kind!==0x2c||++frames!==1)fail();const descriptor=take(9),left=descriptor.readUInt16LE(0),top=descriptor.readUInt16LE(2),w=descriptor.readUInt16LE(4),h=descriptor.readUInt16LE(6),flags=descriptor[8];if(left||top||w!==width||h!==height||flags&0x18)fail();const table=flags&128?colors(2**((flags&7)+1)):palette;if(!table||transparent!==null&&transparent>=table.length/3)fail();const minimum=take(1)[0];if(minimum<2||minimum>8)fail();const compressed=subblocks(),pixels=decodeLzw(compressed,minimum,width*height),rows=[];
  if(flags&64){for(const[start,step]of [[0,8],[4,8],[2,4],[1,2]])for(let y=start;y<height;y+=step)rows.push(y);}else for(let y=0;y<height;y++)rows.push(y);
  frame=Buffer.alloc(width*height);let src=0;for(const y of rows)for(let x=0;x<width;x++){const index=pixels[src++];if(index>=table.length/3)fail();frame[y*width+x]=index===transparent?0:rgb(table[index*3],table[index*3+1],table[index*3+2]);}
 }fail();
}

function decodeLzw(bytes,minimum,count){
 const clear=1<<minimum,end=clear+1,prefix=new Uint16Array(4096),suffix=new Uint8Array(4096),stack=new Uint8Array(4096),out=Buffer.alloc(count);for(let i=0;i<clear;i++)suffix[i]=i;
 let size=minimum+1,next=end+1,bit=0,old=-1,first=0,written=0,started=false,steps=0;
 const code=()=>{if(bit+size>bytes.length*8)fail();let value=0;for(let i=0;i<size;i++)value|=(bytes[(bit+i)>>3]>>((bit+i)&7)&1)<<i;bit+=size;return value;};
 for(;;){if(++steps>count*2+4096)fail();let value=code();if(value===clear){size=minimum+1;next=end+1;old=-1;started=true;continue;}if(!started)fail();if(value===end){if(written!==count||bytes.length-Math.ceil(bit/8)>0)fail();return out;}if(old<0){if(value>=clear||written>=count)fail();out[written++]=value;old=value;first=value;continue;}
  const original=value;let depth=0;if(value===next){stack[depth++]=first;value=old;}else if(value>next)fail();while(value>=clear){if(value>=next||depth>=4095)fail();stack[depth++]=suffix[value];value=prefix[value];}first=value;stack[depth++]=first;if(written+depth>count)fail();while(depth)out[written++]=stack[--depth];if(next<4096){prefix[next]=old;suffix[next]=first;next++;if(next===1<<size&&size<12)size++;}old=original;
 }
}

/** Bounded static PNG decoder with caller-specific stock and ink checks. */
export function decodeLabelPng(input,{checkSize,checkPhysical,ink=rgb}){
 checked(input);if(!input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))fail();let at=8,width,height,depth,type,palette,alpha,started=false,ended=false,idatEnded=false,physical=false,chunks=0;const parts=[];
 while(at<input.length){if(++chunks>1000||at+12>input.length)fail();const length=input.readUInt32BE(at),name=input.toString('latin1',at+4,at+8),end=at+length+12;if(length>MAX_UPS_IMAGE_BYTES||end>input.length||!/^[A-Za-z]{4}$/.test(name)||name[2]!==name[2].toUpperCase())fail();const data=input.subarray(at+8,end-4);if(pngCrc32(input.subarray(at+4,end-4))!==input.readUInt32BE(end-4)||chunks===1&&name!=='IHDR'||chunks!==1&&name==='IHDR'||ended)fail();
  if(name==='IHDR'){if(length!==13)fail();width=data.readUInt32BE(0);height=data.readUInt32BE(4);checkSize(width,height);depth=data[8];type=data[9];if(data[10]||data[11]||data[12]||!([0,3].includes(type)&&[1,2,4,8].includes(depth)||[2,4,6].includes(type)&&depth===8))fail();}
  else if(name==='PLTE'){if(started||palette||![2,3,6].includes(type)||!length||length%3||length>768||type===3&&length/3>2**depth)fail();palette=Buffer.from(data);}
  else if(name==='tRNS'){if(started||alpha||!length||![0,2,3].includes(type)||type===0&&length!==2||type===2&&length!==6||type===3&&(!palette||length>palette.length/3))fail();if(type===0&&data.readUInt16BE(0)>2**depth-1||type===2&&[0,2,4].some(i=>data.readUInt16BE(i)>255))fail();alpha=Buffer.from(data);}
  else if(name==='pHYs'){if(started||physical||length!==9||data[8]>1)fail();if(data[8]===1)checkPhysical?.(data.readUInt32BE(0),data.readUInt32BE(4),width,height);physical=true;}
  else if(name==='IDAT'){if(idatEnded||type===3&&!palette)fail();started=true;parts.push(data);}
  else if(name==='IEND'){if(length||!started||end!==input.length)fail();ended=true;}
  else{if(['acTL','fcTL','fdAT'].includes(name)||name[0]===name[0].toUpperCase())fail();if(started)idatEnded=true;}at=end;
 }if(!ended)fail();const channels={0:1,2:3,3:1,4:2,6:4}[type],stride=Math.ceil(width*channels*depth/8),bpp=Math.max(1,Math.ceil(channels*depth/8)),expected=(stride+1)*height,compressed=Buffer.concat(parts);if(!compressed.length||expected>11*1024*1024)fail();let inflated;try{const result=inflateSync(compressed,{maxOutputLength:expected,info:true});if(result.engine.bytesWritten!==compressed.length)fail();inflated=result.buffer;}catch{fail();}if(inflated.length!==expected)fail();const raw=Buffer.alloc(stride*height),pixels=Buffer.alloc(width*height),paeth=(a,b,c)=>{const p=a+b-c,A=Math.abs(p-a),B=Math.abs(p-b),C=Math.abs(p-c);return A<=B&&A<=C?a:B<=C?b:c;};
 for(let y=0;y<height;y++){const filter=inflated[y*(stride+1)];if(filter>4)fail();for(let x=0;x<stride;x++){const a=x>=bpp?raw[y*stride+x-bpp]:0,b=y?raw[(y-1)*stride+x]:0,c=y&&x>=bpp?raw[(y-1)*stride+x-bpp]:0;raw[y*stride+x]=(inflated[y*(stride+1)+1+x]+[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter])&255;}}
 const sample=(row,index)=>depth===8?row[index]:(row[index*depth>>3]>>(8-depth-(index*depth&7)))&((1<<depth)-1);
 for(let y=0;y<height;y++){const row=raw.subarray(y*stride,(y+1)*stride);for(let x=0;x<width;x++){let r,g,b,a=255;if(type===0){const v=sample(row,x);r=g=b=v*255/((1<<depth)-1);if(alpha&&v===alpha.readUInt16BE(0))a=0;}else if(type===3){const i=sample(row,x);if(i*3+2>=palette.length)fail();[r,g,b]=palette.subarray(i*3,i*3+3);a=alpha&&i<alpha.length?alpha[i]:255;}else if(type===2){[r,g,b]=row.subarray(x*3,x*3+3);if(alpha&&r===alpha.readUInt16BE(0)&&g===alpha.readUInt16BE(2)&&b===alpha.readUInt16BE(4))a=0;}else if(type===4){r=g=b=row[x*2];a=row[x*2+1];}else [r,g,b,a]=row.subarray(x*4,x*4+4);pixels[y*width+x]=ink(r,g,b,a);}}
 return {width,height,pixels};
}

/** The original UPS image must retain its exact supported resolution and pure black or white pixels. */
export function decodeUpsPng(input){
 return decodeLabelPng(input,{checkSize:shape,checkPhysical(x,y,width,height){if([x,y].some(value=>Math.abs(value*0.0254-shape(width,height).dpi)>.6))fail();}});
}

// ASCII ^GF repeat compression. Bands stay below Zebra's 99,999-byte graphic limit.
function rows(bitmap,rowBytes){let previous=null,out='';for(let offset=0;offset<bitmap.length;offset+=rowBytes){const row=bitmap.subarray(offset,offset+rowBytes).toString('hex').toUpperCase();if(row===previous){out+=':';continue;}previous=row;const trimmed=row.replace(/0+$/,'');for(let i=0;i<trimmed.length;){let end=i+1;while(trimmed[end]===trimmed[i])end++;let count=end-i,large=count>=20;while(count>=400){out+='z';count-=400;}if(count>=20){out+=String.fromCharCode(102+Math.floor(count/20));count%=20;}if(count>1||large&&count===1)out+=String.fromCharCode(70+count);out+=trimmed[i];i=end;}if(trimmed.length<row.length)out+=',';}return out;}

export function upsImageTo300Zpl(input,format){
 const image=format==='GIF'?decodeUpsGif(input):format==='PNG'?decodeUpsPng(input):fail(),s=shape(image.width,image.height),sourceWidth=4*s.dpi,sourceHeight=s.inches*s.dpi,contentHeight=6*s.dpi;
 const pixel=(x,y)=>s.rotation?image.pixels[(image.height-1-x)*image.width+y]:image.pixels[y*image.width+x];let ink=0;
 // A carrier's optional seventh inch may be omitted ONLY when every pixel is white.
 for(let y=0;y<sourceHeight;y++)for(let x=0;x<sourceWidth;x++){const value=pixel(x,y);if(y>=contentHeight&&value)fail();if(value)ink++;}if(!ink)fail();
 const width=1200,height=1800,rowBytes=150,bitmap=Buffer.alloc(rowBytes*height);
 // Preserve physical dimensions without smoothing, reflow, barcode replacement or crop of ink.
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(pixel(Math.floor(x*s.dpi/300),Math.floor(y*s.dpi/300)))bitmap[y*rowBytes+(x>>3)]|=128>>(x&7);
 const bands=[];for(let y=0;y<height;y+=600){const band=bitmap.subarray(y*rowBytes,(y+600)*rowBytes);bands.push(`^FO0,${y}^GFA,${band.length},${band.length},${rowBytes},${rows(band,rowBytes)}^FS`);}const data=Buffer.from(`^XA\n^PW1200\n^LL1800\n^LH0,0\n${bands.join('\n')}\n^PQ1\n^XZ`,'ascii');validateZpl(data.toString('base64'));
 return {rendering:'ups_original_image_300_v1',dataBase64:data.toString('base64'),originalImageFormat:format,originalImageBase64:input.toString('base64'),originalImageSha256:digest(input),derivedZplSha256:digest(data),sourceWidth:image.width,sourceHeight:image.height,sourceDpi:s.dpi,rotation:s.rotation,whiteTailRows:(s.inches-6)*s.dpi,dpi:300,widthInches:4,heightInches:6,format:'ZPL'};
}

const proofCache=new Map();
export function validateUpsRasterLabel(label){
 if(label?.rendering!=='ups_original_image_300_v1')return label;
 if(label.dpi!==300||label.format!=='ZPL'||label.widthInches!==4||label.heightInches!==6||!['GIF','PNG'].includes(label.originalImageFormat)||typeof label.originalImageBase64!=='string'||label.originalImageBase64.length>Math.ceil(MAX_UPS_IMAGE_BYTES/3)*4)fail();const original=Buffer.from(label.originalImageBase64,'base64');if(original.toString('base64')!==label.originalImageBase64)fail();const key=digest(JSON.stringify([label.rendering,label.originalImageFormat,digest(original),label.originalImageSha256,label.dataBase64,label.derivedZplSha256,label.sourceWidth,label.sourceHeight,label.sourceDpi,label.rotation,label.whiteTailRows]));if(proofCache.has(key))return label;const proof=upsImageTo300Zpl(original,label.originalImageFormat);for(const key of Object.keys(proof))if(label[key]!==proof[key])fail();proofCache.set(key,true);if(proofCache.size>32)proofCache.delete(proofCache.keys().next().value);return label;
}

export function validateUpsRasterRecord(record,{previous=null}={}){for(const label of record.labels||[]){if(record.source==='api'&&record.carrier==='ups'&&record.shipment?.label?.dpi===300&&label.rendering!=='ups_original_image_300_v1')fail();if(label.rendering==='ups_original_image_300_v1'){if(record.carrier!=='ups'||record.shipment?.label?.dpi!==300)fail();validateUpsRasterLabel(label);}}if(previous?.labels?.some(l=>l.rendering==='ups_original_image_300_v1')&&JSON.stringify(previous.labels)!==JSON.stringify(record.labels))fail();return record;}
