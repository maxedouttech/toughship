export class JsonByteLengthError extends TypeError{constructor(message){super(message);this.name='JsonByteLengthError';}}
/** Exact JSON.stringify byte length for plain saved JSON, without allocating a
 * serialization of a whole projection. No getter or custom toJSON is executed. */
export function jsonByteLength(value,{check}={}){
 let bytes=0,nextCheck=0;const parents=new Set(),poll=()=>{if(typeof check!=='function')return;const result=check();if(result===false||result?.then){result?.catch?.(()=>{});throw new JsonByteLengthError('The synchronous saved-record check did not finish.');}},add=length=>{bytes+=length;if(!Number.isSafeInteger(bytes))throw new JsonByteLengthError('The saved JSON length exceeds exact integer capacity.');if(bytes>=nextCheck){poll();nextCheck=bytes+1024*1024;}};
 function string(text){let length=2;for(let i=0;i<text.length;i++){const code=text.charCodeAt(i);if(code===34||code===92)length+=2;else if(code<32)length+=[8,9,10,12,13].includes(code)?2:6;else if(code<128)length++;else if(code<2048)length+=2;else if(code>=0xd800&&code<=0xdbff){const next=text.charCodeAt(i+1);if(next>=0xdc00&&next<=0xdfff){length+=4;i++;}else length+=6;}else if(code>=0xdc00&&code<=0xdfff)length+=6;else length+=3;if(i&&i%(1024*1024)===0)poll();}add(length);}
 const omitted=value=>['undefined','function','symbol'].includes(typeof value);
 function visit(item,array=false){
  if(omitted(item)){if(!array)throw new JsonByteLengthError('Choose a saved JSON value.');add(4);return;}
  if(item===null){add(4);return;}if(typeof item==='string'){string(item);return;}if(typeof item==='number'||typeof item==='boolean'){add(JSON.stringify(item).length);return;}if(typeof item!=='object')throw new JsonByteLengthError('The saved value is not plain JSON.');
  const isArray=Array.isArray(item),prototype=Object.getPrototypeOf(item);if(!isArray&&prototype!==Object.prototype&&prototype!==null)throw new JsonByteLengthError('Only plain saved JSON can be measured.');if(parents.has(item))throw new JsonByteLengthError('A cyclic saved JSON value cannot be measured.');const converter=Object.getOwnPropertyDescriptor(item,'toJSON');if(converter&&(converter.get||converter.set||typeof converter.value==='function'))throw new JsonByteLengthError('Custom JSON conversion cannot be used for saved-record measurements.');parents.add(item);add(2);
  if(isArray){for(let i=0;i<item.length;i++){if(i)add(1);const descriptor=Object.getOwnPropertyDescriptor(item,String(i));if(descriptor&&(descriptor.get||descriptor.set))throw new JsonByteLengthError('Saved JSON getters cannot be used for measurements.');visit(descriptor?.value,true);}}
  else{let first=true;for(const key in item)if(Object.hasOwn(item,key)){const descriptor=Object.getOwnPropertyDescriptor(item,key);if(descriptor.get||descriptor.set)throw new JsonByteLengthError('Saved JSON getters cannot be used for measurements.');if(omitted(descriptor.value))continue;if(!first)add(1);first=false;string(key);add(1);visit(descriptor.value);}}parents.delete(item);
 }
 poll();visit(value);poll();return bytes;
}
