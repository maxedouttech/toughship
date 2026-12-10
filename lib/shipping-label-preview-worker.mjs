import {parentPort, workerData} from 'node:worker_threads';
import {inflateSync} from 'node:zlib';
import {createBitmapCanvas, decodeImageToMonochromeBitmap, encodeMonochromePng} from './label-raster.mjs';
import {validateZpl,validateLabelImageBase64} from './printer.mjs';

const WIDTH=384;
const limit=4*1024*1024;
const unavailable=()=>{throw new Error('Artwork unavailable');};

function checkGraphic(command) {
  const size=command.fieldCount||command.totalBytes;
  if(!Number.isInteger(size)||size<=0||size>limit||!Number.isInteger(command.bytesPerRow)||command.bytesPerRow<1||command.bytesPerRow>size)unavailable();
  if(command.data?.startsWith(':')){
    const encoded=/^:([BZ])64:([A-Za-z0-9+/=\s]+)(?::[\da-f]{4})?$/i.exec(command.data.trim());
    if(!encoded)unavailable();
    const compressed=Buffer.from(encoded[2],'base64');
    const bytes=encoded[1]==='Z'?inflateSync(compressed,{maxOutputLength:size}):compressed;
    if(bytes.length!==size)unavailable();
    command.data=':B64:'+bytes.toString('base64');
  }
  return size;
}

async function readZpl(label) {
  const bytes=validateZpl(label.dataBase64);
  const {parse,layout,renderLabels}=await import('./label-preview-vendor/zplkit.mjs');
  const source=bytes.toString(/\^CI28(?:\D|$)/.test(bytes.toString('latin1'))?'utf8':'latin1');
  const {commands,diagnostics}=parse(source);
  if(diagnostics.length||commands.length>16000) unavailable();
  const downloads=new Set();
  let graphicsBytes=0;
  for(const command of commands) {
    // External printer resources, clocks and unknown drawing commands cannot be reproduced offline.
    if(command.type==='Raw'&&!/^(?:\^MM|\^MT|\^MN|\^PR|\^MD|~SD|\^FX)/.test(command.zpl)) unavailable();
    if(/^(?:FontByName|RecallFormat|StoreFormat|DownloadFont|DownloadObject|Clock|ImageLoad|LoadImage)/.test(command.type)) unavailable();
    if(['Font','DefaultFont'].includes(command.type)&&command.font&&!/^[0A-H]$/.test(command.font))unavailable();
    if(command.type==='DownloadGraphic') downloads.add(command.device+':'+command.name);
    if(command.type==='RecallGraphic'&&!downloads.has(command.device+':'+command.name)) unavailable();
    if(command.type==='GraphicField'||command.type==='DownloadGraphic') {
      graphicsBytes+=checkGraphic(command);
      if(graphicsBytes>limit) unavailable();
    }
  }
  if(/\^A@|\^CW|\^XF|\^IL|\^FC|~D[UY]/i.test(source)) unavailable();
  const dpi=label.dpi===300?300:203,dpmm=dpi===300?12:8;
  const options={dpmm,widthMm:4*dpi/dpmm,heightMm:6*dpi/dpmm,limit:2};
  const layouts=layout(commands,options);
  if(layouts.length!==1||layouts[0].unsupported.length||!layouts[0].elements.length||layouts[0].elements.some(e=>e.kind==='placeholder')) unavailable();
  const [raster]=renderLabels(commands,options);
  return {width:raster.width,height:raster.height,pixel:(x,y)=>raster.ink[y*raster.width+x]>.5};
}

async function render(label) {
  let source;
  if(label.format==='ZPL') source=await readZpl(label);
  else if(label.format==='PNG') {
    const img=decodeImageToMonochromeBitmap(validateLabelImageBase64(label.dataBase64),{maxWidthPixels:WIDTH});
    source={width:img.width,height:img.height,pixel:(x,y)=>img.bitmap[y*img.rowBytes+(x>>3)]&(128>>(x&7))};
  } else unavailable();
  const height=Math.round(WIDTH*source.height/source.width);
  if(height<250||height>800) unavailable();
  const canvas=createBitmapCanvas(WIDTH,height);
  let ink=0;
  for(let y=0;y<height;y++) for(let x=0;x<WIDTH;x++) {
    if(source.pixel(Math.floor(x*source.width/WIDTH),Math.floor(y*source.height/height))){canvas.setPixel(x,y);ink++;}
  }
  if(!ink) unavailable();
  // Mark the actual bitmap, including its barcode area. The original is available only to the controlled printing path.
  for(let y=46;y<height-8;y+=93){
    const x=(y%2===0?54:172);
    canvas.fillRect(x-5,y-3,92,15,false);
    canvas.drawText('PREVIEW',x,y,{scaleX:2,scaleY:1,bold:true});
  }
  return encodeMonochromePng({...canvas,dpi:96}).toString('base64');
}

try { parentPort.postMessage(await render(workerData)); }
catch { parentPort.postMessage(null); }
