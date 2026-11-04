import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,lstat} from 'node:fs/promises';
import path from 'node:path';

export const a04Digest=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
export function a04Plan(configuration){
 if(!Number.isSafeInteger(configuration.samples)||configuration.samples<1||configuration.samples>30||!Array.isArray(configuration.profiles)||configuration.profiles.length<1||configuration.profiles.length>2)throw Error('Bounded explicit profiles and samples are required');
 return configuration.profiles.flatMap(profile=>Array.from({length:configuration.samples},(_,sample)=>({index:0,profile,sample}))).map((row,index)=>({...row,index}));
}
export function assertA04Inspection(value){
 if(value?.freshSyntheticControlSession!==true||value.controlAuthenticationOutsideTimings!==true||value.memoryOnly!==true||value.realStoreTouched!==false||value.businessPreserved!==true||value.catalogPreserved!==true||value.noSales!==true||value.hardwareSpools?.length!==0||!value.startupSources||!value.startupTests||JSON.stringify(value.startupSources)!==JSON.stringify(value.currentSources)||JSON.stringify(value.startupTests)!==JSON.stringify(value.currentTests))throw Error('A04 original source/test/business preservation inspection failed');
 return true;
}
export function a04Command(value,runId){
 if(!value||typeof value!=='object'||Object.keys(value).sort().join(',')!=='action,id,runId'||value.runId!==runId||typeof value.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(value.id)||!['run','pause','resume','stop'].includes(value.action))throw Error('Invalid A04 boundary control command');
 return {...value};
}
export async function readA04Command(filename,runId){const info=await lstat(filename);if(info.isSymbolicLink()||!info.isFile()||info.size>1024)throw Error('A04 control must be a bounded owned regular file');return a04Command(JSON.parse(await readFile(filename,'utf8')),runId);}
export async function createA04Checkpoints({directory,runId,binding}){
 if(!/^[a-f0-9-]{36}$/.test(runId)||typeof directory!=='string')throw Error('A04 checkpoint identity is required');
 await mkdir(directory,{recursive:false});const bindingHash=a04Digest(binding);await writeFile(path.join(directory,'binding.json'),JSON.stringify({runId,bindingHash,binding},null,2)+'\n',{flag:'wx'});
 const entries=[];
 return {bindingHash,async append(value){
  if(value.index!==entries.length)throw Error('A04 cases must checkpoint in original order without replacement');
  const record={format:'shipsimple-a04-case-v2',runId,bindingHash,...value},body=JSON.stringify(record,null,2)+'\n',filename='case-'+String(value.index+1).padStart(3,'0')+'.json',entry={index:value.index,filename,sha256:a04Digest(body)};
  await writeFile(path.join(directory,filename),body,{flag:'wx'});entries.push(entry);await writeFile(path.join(directory,'manifest-'+String(entries.length).padStart(3,'0')+'.json'),JSON.stringify({runId,bindingHash,entries},null,2)+'\n',{flag:'wx'});return entry;
 },entries:()=>structuredClone(entries)};
}

export function a04Distributions(rows,profiles,{accepted=false}={}){
 const result={};
 for(const profile of profiles){const metrics={};for(const row of rows.filter(row=>row.profile===profile.name)){
  const values={'cold.pinReadyMs':row.cold.pinReadyMs,'cold.signInMs':row.cold.signInMs,'warm.readyMs':row.warm.readyMs,postGcHeapUsedBytes:row.postGcHeapUsedBytes};
  for(const[k,v]of Object.entries(row.infrequentTasks||{}))values['infrequentInvocation.'+k]=v;
  for(const mode of ['cold','warm']){for(const[k,v]of Object.entries(row[mode].tasks))values[mode+'.'+k]=v;for(const phase of ['before','after']){for(const k of ['resourceCount','scriptCount','styleCount','decodedBytes','encodedBytes','transferBytes','elementCount','dialogs','domNodes','eventListeners','jsHeapUsedBytes'])values[mode+'.'+phase+'.'+k]=row[mode][phase][k];for(const k of ['count','totalMs','maxMs'])values[mode+'.'+phase+'.longTasks.'+k]=row[mode][phase].longTasks[k];values[mode+'.'+phase+'.lcpMs']=row[mode][phase].lcpMs;for(const[k,v]of Object.entries(row[mode][phase].rendererWork))values[mode+'.'+phase+'.rendererWork.'+k]=v;for(const[k,v]of Object.entries(row[mode][phase].navigation))values[mode+'.'+phase+'.navigation.'+k]=v;}}
  for(const[k,v]of Object.entries(values))if(Number.isFinite(v))(metrics[k]??=[]).push(v);
 }
 result[profile.name]=Object.fromEntries(Object.entries(metrics).map(([name,values])=>{values.sort((a,b)=>a-b);return [name,{n:values.length,p50:values[Math.ceil(values.length*.5)-1],p95:values[Math.ceil(values.length*.95)-1],min:values[0],max:values.at(-1),percentileMethod:'nearest rank',acceptance:accepted&&values.length>=20?'Complete labelled cohort; field acceptance separate':'EXPLORATORY / NOT AN ACCEPTED PERFORMANCE BASELINE'}];}));}
 return result;
}
