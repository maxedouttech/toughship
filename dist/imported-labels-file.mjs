// Read dimensions before asking the browser to decode compressed images.
// This prevents a small uploaded image from requesting an enormous canvas.
export function importedImageDimensions(bytes){
  if(!(bytes instanceof Uint8Array))throw Error('The label image could not be read.');
  if([137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)){
    if(bytes.length<33||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR')throw Error('The PNG header is incomplete.');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);return {width:view.getUint32(16),height:view.getUint32(20)};
  }
  if(bytes[0]===255&&bytes[1]===216){
    let offset=2;while(offset<bytes.length){if(bytes[offset++]!==255)throw Error('The JPEG header is invalid.');while(bytes[offset]===255)offset++;const marker=bytes[offset++];if(marker===0xD9||marker===0xDA)break;if(marker===0x01||marker>=0xD0&&marker<=0xD7)continue;if(offset+2>bytes.length)break;const size=(bytes[offset]<<8)|bytes[offset+1];if(size<2||offset+size>bytes.length)break;if([0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF].includes(marker)){if(size<8)break;return {width:(bytes[offset+5]<<8)|bytes[offset+6],height:(bytes[offset+3]<<8)|bytes[offset+4]};}offset+=size;}
    throw Error('The JPEG dimensions could not be read.');
  }
  throw Error('Choose a PNG or JPEG image.');
}
