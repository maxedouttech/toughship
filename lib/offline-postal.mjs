import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {normalizePostalCode,displayPostalCode} from '../dist/postal-core.mjs';

const MAX_CLEAR=12*1024*1024,MAX_COMPRESSED=4*1024*1024;
const attribution=Object.freeze({text:'GeoNames · saved on this PC',url:'https://www.geonames.org/'});
export class OfflinePostalError extends Error{constructor(code,message,status=400){super(message);this.name='OfflinePostalError';this.code=code;this.status=status;}}
const invalid=()=>{throw new OfflinePostalError('OFFLINE_POSTAL_DATA_INVALID','The saved city lookup is unavailable. Enter the city and state yourself.',503);};
export function decodePostalTable(clear,country){
  if(!Buffer.isBuffer(clear)||clear.length<20||clear.length>MAX_CLEAR||!['US','CA'].includes(country)||clear.toString('ascii',0,7)!=='SSPC1'+country)invalid();
  const width=clear.readUInt8(7),dictionaryBytes=clear.readUInt32BE(8),count=clear.readUInt32BE(12),cityCount=clear.readUInt32BE(16),recordBytes=width+2;
  if(width!==(country==='US'?5:6)||dictionaryBytes<2||dictionaryBytes>2*1024*1024||count<1||count>1000000||cityCount<1||cityCount>65535||20+dictionaryBytes+count*recordBytes!==clear.length)invalid();
  let cities;try{cities=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(clear.subarray(20,20+dictionaryBytes)));}catch{invalid();}
  if(!Array.isArray(cities)||cities.length!==cityCount||cities.some(row=>!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!row[0]||row[0].length>80||/[\u0000-\u001f\u007f<>]/.test(row[0])||typeof row[1]!=='string'||!/^[A-Z]{2}$/.test(row[1])))invalid();
  const records=clear.subarray(20+dictionaryBytes);let previous='',previousIndex=-1;
  for(let i=0;i<count;i++){const at=i*recordBytes,code=records.toString('ascii',at,at+width),index=records.readUInt16BE(at+width);if(records.subarray(at,at+width).some(byte=>byte>127)||normalizePostalCode(code,country)!==code||index>=cities.length||code<previous||code===previous&&index<=previousIndex)invalid();previous=code;previousIndex=index;}
  return {country,width,count,lookup(code){let low=0,high=count;while(low<high){const middle=(low+high)>>>1,at=middle*recordBytes,current=records.toString('ascii',at,at+width);if(current<code)low=middle+1;else high=middle;}const places=[];let total=0;for(let i=low;i<count;i++){const at=i*recordBytes;if(records.toString('ascii',at,at+width)!==code)break;total++;if(places.length<20){const [city,state]=cities[records.readUInt16BE(at+width)];places.push({city,state,postalCode:displayPostalCode(code,country),countryCode:country});}}return {places,truncated:total>20};}};
}
export function createOfflinePostalLookup({directory=new URL('./address-data/',import.meta.url),readFileImpl=readFile}={}){
  let manifestPromise;const pending=new Map();const base=directory instanceof URL?directory:pathToFileURL(path.resolve(directory)+path.sep);
  const manifest=()=>manifestPromise??=(async()=>{const bytes=await readFileImpl(new URL('manifest.json',base));if(bytes.length>32768)invalid();let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{invalid();}if(value.format!=='shipsimple-postal-data-v1'||typeof value.retrievedAt!=='string'||!Number.isFinite(Date.parse(value.retrievedAt))||value.license!=='CC BY 4.0')invalid();return value;})();
  const table=country=>{if(!pending.has(country))pending.set(country,(async()=>{const metadata=await manifest(),entry=metadata.files?.[country],filename=country.toLowerCase()+'.postal.gz';if(!entry||entry.filename!==filename||!Number.isSafeInteger(entry.compressedBytes)||entry.compressedBytes<1||entry.compressedBytes>MAX_COMPRESSED||!Number.isSafeInteger(entry.clearBytes)||entry.clearBytes>MAX_CLEAR||!/^[a-f0-9]{64}$/.test(entry.sha256))invalid();const bytes=await readFileImpl(new URL(filename,base));if(bytes.length!==entry.compressedBytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)invalid();let clear;try{clear=gunzipSync(bytes,{maxOutputLength:MAX_CLEAR});}catch{invalid();}if(clear.length!==entry.clearBytes)invalid();const decoded=decodePostalTable(clear,country);if(decoded.count!==entry.recordCount)invalid();return {decoded,asOfDate:metadata.retrievedAt.slice(0,10)};})());return pending.get(country);};
  return {async lookup(payload){
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['country','postalCode'].includes(key)))throw new OfflinePostalError('INVALID_POSTAL_QUERY','Enter only the country and ZIP / postal code.');
    const country=typeof payload.country==='string'?payload.country.toUpperCase():'',code=normalizePostalCode(payload.postalCode,country);if(!code)throw new OfflinePostalError('INVALID_POSTAL_QUERY','Enter a complete US ZIP code or Canadian postal code.');
    try{const {decoded,asOfDate}=await table(country),result=decoded.lookup(code);return {...result,available:true,source:'offline',asOfDate,attribution:{...attribution},message:result.places.length?'Check the suggested city and state / province with the customer. This saved list does not verify street delivery.':'This code was not found in the saved list. Enter the city and state / province yourself.'};}catch{return {places:[],available:false,source:'offline',attribution:{...attribution},message:'The saved city lookup is unavailable. Enter the city and state / province yourself.'};}
  }};
}
