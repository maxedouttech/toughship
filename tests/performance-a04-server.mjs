// Owned memory-only full app. No business files, real profiles or hardware.
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {randomUUID,createHash} from 'node:crypto';import os from 'node:os';
const fixture=await createMultiRegister233Fixture({enforceRelease:true});
try{
 const catalog=await fixture.request(0,'/api/register/catalog?costs=1'),items=[...catalog.items];
 while(items.length<500){const n=items.length+1;items.push({id:randomUUID(),name:'Synthetic A04 item '+String(n).padStart(4,'0'),category:'products',retailCategoryId:fixture.metadata.retailCategories[0].id,unitPriceCents:100+n,unitCostCents:50,barcode:'9404'+String(n).padStart(8,'0'),trackStock:true,stockQuantity:100,reorderPoint:2,active:true});}
 await fixture.request(0,'/api/register/catalog',{requestId:randomUUID(),expectedRevision:catalog.revision,retailCategories:catalog.retailCategories,items});
 const metadata={...fixture.metadata,benchmark:{catalogSha256:createHash('sha256').update(JSON.stringify(await fixture.request(0,'/api/register/catalog?costs=1'))).digest('hex'),catalogCount:500,scan:items.at(-1).barcode,name:items.at(-1).name,environment:{label:'Development Windows PC; NOT store hardware',platform:process.platform,arch:process.arch,node:process.version,osRelease:os.release(),cpuModel:os.cpus()[0]?.model,logicalCPUs:os.cpus().length,availableParallelism:os.availableParallelism(),totalMemoryBytes:os.totalmem(),syntheticFixture:'Three same-host loopback TLS register runtimes; browser measures the main counter only',storage:'Memory-only business records; owned QA browser profile/cache stay under this worktree'}}};
 console.log(JSON.stringify(metadata));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
}catch(error){await fixture.stop();throw error;}
