// Local-only label rendering. Carrier content never becomes HTML or raw ZPL.
import {importedImageDimensions} from './imported-labels-file.mjs';
const MAX_FILE=2*1024*1024,MAX_PAGES=8;
const bytesBase64=bytes=>{let output='';for(let offset=0;offset<bytes.length;offset+=32768)output+=String.fromCharCode(...bytes.subarray(offset,offset+32768));return btoa(output);};
function pack(canvas){const context=canvas.getContext('2d',{willReadFrequently:true}),pixels=context.getImageData(0,0,canvas.width,canvas.height).data,rowBytes=Math.ceil(canvas.width/8),bytes=new Uint8Array(rowBytes*canvas.height);for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const p=(y*canvas.width+x)*4,alpha=pixels[p+3]/255,gray=(pixels[p]*.2126+pixels[p+1]*.7152+pixels[p+2]*.0722)*alpha+255*(1-alpha);if(gray<128)bytes[y*rowBytes+(x>>3)]|=128>>(x%8);}return {width:canvas.width,height:canvas.height,bitmapBase64:bytesBase64(bytes)};}
function canvasAt(dpi){const canvas=document.createElement('canvas');canvas.width=dpi*4;canvas.height=dpi*6;const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);return canvas;}
export function drawImportedBitmap(page){const canvas=document.createElement('canvas');canvas.width=page.width;canvas.height=page.height;const bytes=Uint8Array.from(atob(page.bitmapBase64),char=>char.charCodeAt(0)),rowBytes=Math.ceil(page.width/8),context=canvas.getContext('2d'),image=context.createImageData(page.width,page.height);for(let y=0;y<page.height;y++)for(let x=0;x<page.width;x++){const bit=bytes[y*rowBytes+(x>>3)]&(128>>(x%8)),p=(y*page.width+x)*4;image.data[p]=image.data[p+1]=image.data[p+2]=bit?0:255;image.data[p+3]=255;}context.putImageData(image,0,0);return canvas;}
export async function prepareImportedLabel(file,{dpi=203}={}){
  if(!file||!file.size||file.size>MAX_FILE)throw Error('Choose a PDF, PNG or JPEG smaller than 2 MB.');if(![203,300].includes(dpi))throw Error('Ask a manager to check the Zebra resolution.');
  const bytes=new Uint8Array(await file.arrayBuffer()),filename=file.name;
  if(!filename||filename.length>120||/[\u0000-\u001f\u007f<>\\/]/.test(filename))throw Error('Rename this file using a short, ordinary name, then choose it again.');
  const pdf=String.fromCharCode(...bytes.subarray(0,5))==='%PDF-',png=[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value),jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const originalBase64=bytesBase64(bytes),pages=[];
  if(pdf){
    const module=await import('./vendor/pdfjs/pdf.min.mjs');module.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
    let task,document;
    try{
      task=module.getDocument({data:bytes,disableAutoFetch:true,disableStream:true,disableRange:true,isEvalSupported:false,enableXfa:false,useWasm:false,disableFontFace:true,stopAtErrors:true,maxImageSize:16*1024*1024,canvasMaxAreaInBytes:16*1024*1024,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
      task.onPassword=()=>{task.destroy();};document=await task.promise;
      if(document.numPages<1||document.numPages>MAX_PAGES)throw Error('Import 1–8 label pages at a time.');
      if(await document.getJSActions()||await document.getFieldObjects())throw Error('Save a plain shipping-label PDF without interactive forms or scripts.');
      for(let number=1;number<=document.numPages;number++){
        const page=await document.getPage(number),size=page.getViewport({scale:1});
        if(Math.abs(size.width-288)>.25||Math.abs(size.height-432)>.25)throw Error(`Page ${number} is not a portrait 4 × 6 label. In the carrier website, download the 4 × 6 label format. Full-sheet and landscape files cannot be cropped automatically.`);
        const canvas=canvasAt(dpi),viewport=page.getViewport({scale:dpi/72});
        await page.render({canvasContext:canvas.getContext('2d'),viewport,annotationMode:module.AnnotationMode.DISABLE,background:'rgb(255,255,255)'}).promise;pages.push(pack(canvas));page.cleanup();
      }
    }catch(error){if(error?.message?.includes('4 × 6')||error?.message?.includes('1–8')||error?.message?.includes('plain shipping'))throw error;throw Error('This PDF could not be prepared safely. Download a plain 4 × 6 PDF from the carrier and choose it again. Password-protected or unsupported PDFs cannot be imported.');}
    finally{if(typeof task?.destroy==='function')await task.destroy().catch(()=>{});}
  }else if(png||jpeg){
    const size=importedImageDimensions(bytes);if(size.width!==dpi*4||size.height!==dpi*6)throw Error(`This image is ${size.width} × ${size.height} pixels. Choose an original ${dpi*4} × ${dpi*6} pixel label for this ${dpi} dpi Zebra. It will not be stretched or cropped.`);
    let bitmap;try{bitmap=await createImageBitmap(new Blob([bytes],{type:png?'image/png':'image/jpeg'}),{imageOrientation:'none'});if(bitmap.width!==dpi*4||bitmap.height!==dpi*6)throw Error(`This image is ${bitmap.width} × ${bitmap.height} pixels. Choose an original ${dpi*4} × ${dpi*6} pixel label for this ${dpi} dpi Zebra. It will not be stretched or cropped.`);const canvas=canvasAt(dpi),context=canvas.getContext('2d');context.imageSmoothingEnabled=false;context.drawImage(bitmap,0,0);pages.push(pack(canvas));}finally{bitmap?.close();}
  }else throw Error('Choose a PDF, PNG or JPEG. Zebra command files and other file types cannot be imported.');
  return {filename,originalBase64,pages};
}
