// Rebuild only from the pinned public GeoNames source files. No account/API key.
import {createReadStream} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalizePostalCode} from '../dist/postal-core.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),source=path.join(root,'output/geonames-postal-source'),destination=path.join(root,'lib/address-data');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');await mkdir(destination,{recursive:true});const files={};
for(const [country,name,archive] of [['US','US.txt','US.zip'],['CA','CA_full.txt','CA_full.csv.zip']]){
  const cities=[],cityIndex=new Map(),rows=[],seen=new Set();let rejected=0;
  for await(const line of createInterface({input:createReadStream(path.join(source,name),{encoding:'utf8'}),crlfDelay:Infinity})){
    const fields=line.split('\t'),code=normalizePostalCode(fields[1],country),city=fields[2]?.normalize('NFC').trim(),state=fields[4];
    if(fields[0]!==country||!code||!city||city.length>80||/[\u0000-\u001f\u007f<>]/.test(city)||!/^[A-Z]{2}$/.test(state)){rejected++;continue;}
    const cityKey=city+'\t'+state;if(!cityIndex.has(cityKey)){cityIndex.set(cityKey,cities.length);cities.push([city,state]);}const index=cityIndex.get(cityKey),key=code+':'+index;if(seen.has(key))continue;seen.add(key);rows.push([code,index]);
  }
  if(cities.length>65535||rows.length<30000||rows.length>1000000)throw Error('Postal source size is unexpected');rows.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1]);
  const dictionary=Buffer.from(JSON.stringify(cities),'utf8'),width=country==='US'?5:6,recordBytes=width+2,header=Buffer.alloc(20);header.write('SSPC1'+country,0,'ascii');header.writeUInt8(width,7);header.writeUInt32BE(dictionary.length,8);header.writeUInt32BE(rows.length,12);header.writeUInt32BE(cities.length,16);const records=Buffer.alloc(rows.length*recordBytes);rows.forEach(([code,index],i)=>{records.write(code,i*recordBytes,width,'ascii');records.writeUInt16BE(index,i*recordBytes+width);});const clear=Buffer.concat([header,dictionary,records]),bytes=gzipSync(clear,{level:9});
  const filename=country.toLowerCase()+'.postal.gz';await writeFile(path.join(destination,filename),bytes);const archiveBytes=await readFile(path.join(source,archive));files[country]={filename,compressedBytes:bytes.length,clearBytes:clear.length,sha256:hash(bytes),recordCount:rows.length,placeCount:cities.length,rejectedRows:rejected,source:'https://download.geonames.org/export/zip/'+archive,sourceSha256:hash(archiveBytes)};
}
const manifest={format:'shipsimple-postal-data-v1',retrievedAt:new Date().toISOString(),source:'https://download.geonames.org/export/zip/',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',attribution:'GeoNames',attributionUrl:'https://www.geonames.org/',purpose:'Postal-code city/state suggestions only; no street address or delivery verification.',files};await writeFile(path.join(destination,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(manifest));
