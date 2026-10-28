import {deflateSync} from 'node:zlib';
import {pngCrc32} from '../lib/usps-mail-label.mjs';
import {packageDetails,accountIds} from './easypost-fixture.mjs';
export const postageAccountIds={...accountIds,usps:'ca_uspsfixture0001'};
export const postageDetails={...packageDetails,weightLb:'0',weightOz:'1',length:'9.5',width:'4.125',height:'0.02',packagingDetails:{version:1,packages:[{sequenceNumber:1,kind:'postal',carrier:'usps',predefinedPackage:'Letter',eligibilityConfirmed:true,machinable:true,postageOnly:true}]}};
export function chunk(name,data){const head=Buffer.alloc(8);head.writeUInt32BE(data.length);head.write(name,4);const crc=Buffer.alloc(4);crc.writeUInt32BE(pngCrc32(Buffer.concat([Buffer.from(name),data])));return Buffer.concat([head,data,crc]);}
const predict=(f,a,b,c)=>f===0?0:f===1?a:f===2?b:f===3?Math.floor((a+b)/2):(()=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;})();
// Synthetic test pixels only. Never a postal indicium, barcode or actual label.
export const syntheticBlack=(x,y)=>x===0&&y===0||x===811&&y===1217||x>=20&&x<161&&y>=30&&y<90||x>=400&&x<450&&y>=300&&y<700||x>=31&&x<91&&y===1100;
export function testPostagePng({width=1218,height=812,depth=8,type=0,filter=0,interlace=0,physicalDpi=203,pixel,extra=[],palette}={}){
  const channels={0:1,2:3,3:1,4:2,6:4}[type],stride=Math.ceil(width*channels*depth/8),bpp=Math.max(1,Math.ceil(channels*depth/8)),rows=[],rawRows=[];
  for(let y=0;y<height;y++){const row=Buffer.alloc(stride);for(let x=0;x<width;x++){const tx=width===812?x:height-1-y,ty=width===812?y:x,black=(pixel||syntheticBlack)(tx,ty),value=black?0:255;if(depth<8){const v=black?0:(1<<depth)-1;row[Math.floor(x*depth/8)]|=v<<(8-depth-(x*depth%8));}else if(type===3)row[x]=black?0:1;else if(type===0)row[x]=value;else if(type===2)row.fill(value,x*3,x*3+3);else if(type===4){row[x*2]=value;row[x*2+1]=255;}else {row.fill(value,x*4,x*4+3);row[x*4+3]=255;}}
    const f=filter==='all'?y%5:filter,encoded=Buffer.alloc(stride+1);encoded[0]=f;for(let i=0;i<stride;i++)encoded[i+1]=(row[i]-predict(f,i>=bpp?row[i-bpp]:0,y?rawRows[y-1][i]:0,y&&i>=bpp?rawRows[y-1][i-bpp]:0)+256)&255;rows.push(encoded);rawRows.push(row);}
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=depth;header[9]=type;header[12]=interlace;const phys=Buffer.alloc(9);phys.writeUInt32BE(Math.round(physicalDpi/0.0254));phys.writeUInt32BE(Math.round(physicalDpi/0.0254),4);phys[8]=1;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...(type===3?[chunk('PLTE',palette||Buffer.from([0,0,0,255,255,255]))]:[]),chunk('pHYs',phys),...extra.map(([name,data])=>chunk(name,data)),chunk('IDAT',deflateSync(Buffer.concat(rows))),chunk('IEND',Buffer.alloc(0))]);
}
export function untrackedPurchase(root){root.tracking_code=null;root.postage_label={id:'pl_originalfixture00001',label_size:'6x4',label_resolution:203,label_png_url:'https://easypost-files.s3.us-west-2.amazonaws.com/files/postage_label/20990102/original.png'};}
