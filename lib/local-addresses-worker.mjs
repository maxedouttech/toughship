import {assertTestStoragePath} from './test-storage-scope.mjs';
import {parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {lstatSync} from './storage-fs-sync.mjs';

let db;const quote=value=>'"'+value.replaceAll('"','""')+'"',fields=['zipcode','number','street','street2','city','state','plus4','country'];
function assertDatabaseFiles(){for(const suffix of ['','-wal','-shm','-journal'])assertTestStoragePath(workerData.filename+suffix);}
try{
 assertTestStoragePath(workerData.filename);const stat=lstatSync(workerData.filename);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==workerData.metadata.bytes||stat.mtimeMs!==workerData.metadata.mtimeMs||stat.ino!==workerData.metadata.ino)throw Error();
 assertTestStoragePath(workerData.filename);assertDatabaseFiles();db=new DatabaseSync(workerData.filename,{readOnly:true,allowExtension:false,defensive:true,enableDoubleQuotedStringLiterals:false,timeout:100});assertDatabaseFiles();db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA mmap_size=0; PRAGMA cache_size=-8192; PRAGMA temp_store=MEMORY;');
 const table=db.prepare("SELECT type,sql FROM sqlite_schema WHERE name='addresses'").get();if(table?.type!=='table'||!/^CREATE\s+TABLE\b/i.test(table.sql||'')||/\bVIRTUAL\b/i.test(table.sql))throw Error();
 const columns=db.prepare('PRAGMA table_xinfo("addresses")').all();if(fields.some(name=>!columns.some(row=>row.name===name&&row.hidden===0)))throw Error();
 const indexes=db.prepare('PRAGMA index_list("addresses")').all();let index;
 for(const value of indexes){if(value.partial)continue;const parts=db.prepare('PRAGMA index_xinfo('+quote(value.name)+')').all().filter(row=>row.key===1);if(parts.length>=2&&parts[0].name==='number'&&parts[1].name==='street'&&parts.slice(0,2).every(row=>row.coll==='BINARY'&&row.desc===0)){index=value.name;break;}}
 if(!index)throw Error();const widths={zipcode:20,number:30,street:100,street2:100,city:80,state:3,plus4:4,country:2};const base='SELECT '+fields.map(name=>'substr('+quote(name)+',1,'+(widths[name]+1)+') AS '+quote(name)).join(',')+' FROM addresses INDEXED BY '+quote(index)+' WHERE number=? AND street>=? AND street<? AND country=?';
 const plan=db.prepare('EXPLAIN QUERY PLAN '+base+' LIMIT 200').all('100','MAIN','MAIN\uffff','US');if(!plan.some(row=>/SEARCH addresses USING (?:COVERING )?INDEX /i.test(row.detail)&&/number=\? AND street>\? AND street<\?/i.test(row.detail)))throw Error();
 parentPort.postMessage({ready:true,metadata:{indexed:true,indexColumns:['number','street'],columns:fields}});
 const statements=new Map();parentPort.on('message',message=>{try{assertTestStoragePath(workerData.filename);assertDatabaseFiles();const p=message.payload;if(!p||!Array.isArray(p.prefixes)||p.prefixes.length>2||p.prefixes.some(v=>typeof v!=='string'||v.length>100))throw Error();const key=[!!p.postalCode,!!p.state,!p.postalCode&&!!p.city].join(':'),where=(p.postalCode?' AND zipcode=?':'')+(p.state?' AND state=?':'')+(!p.postalCode&&p.city?" AND city LIKE ? ESCAPE '\\'":'');if(!statements.has(key))statements.set(key,db.prepare(base+where+' LIMIT 200'));const statement=statements.get(key),rows=[];for(const prefix of p.prefixes){const parameters=[p.house,prefix,prefix+'\uffff',p.country,...(p.postalCode?[p.postalCode]:[]),...(p.state?[p.state]:[]),...(!p.postalCode&&p.city?[p.city.replace(/[\\%_]/g,'\\$&')+'%']:[])];assertTestStoragePath(workerData.filename);assertDatabaseFiles();rows.push(...statement.all(...parameters));}assertTestStoragePath(workerData.filename);parentPort.postMessage({id:message.id,rows});}catch{parentPort.postMessage({id:message.id,error:true});}});
}catch{try{db?.close();}catch{}parentPort.postMessage({startupError:true});parentPort.close();}
