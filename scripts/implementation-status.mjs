import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),read=async name=>JSON.parse(await readFile(new URL(name,root),'utf8'));
const progress=await read('docs/implementation/progress.json'),audit=await read(progress.baseline);
const allowed=new Set(['queued','in_progress','partial','implemented']),acceptance=new Set(['not_tested','software_verified','needs_live_acceptance']);
const baseline=new Map(audit.findings.map(row=>[row.id,row])),seen=new Set();
for(const item of progress.items){
 if(!baseline.has(item.id)||seen.has(item.id)||!allowed.has(item.implementation)||!acceptance.has(item.acceptance))throw Error('Invalid implementation row: '+item.id);
 if(item.implementation==='implemented'&&(!item.evidence.length||item.acceptance==='not_tested'))throw Error('Missing implementation evidence: '+item.id);
 if(item.implementation==='partial'&&!item.remaining.length)throw Error('Partial implementation must name remaining work: '+item.id);
 seen.add(item.id);
}
if(seen.size!==baseline.size)throw Error('The implementation plan must retain every original audit item.');
const escape=value=>String(value).replaceAll('|','\\|').replaceAll('\n',' '),label=value=>value.replaceAll('_',' ');
const counts=Object.fromEntries([...allowed].map(status=>[status,progress.items.filter(row=>row.implementation===status).length]));
let md='# ShipSimple implementation plan\n\nBaseline: [54-item deep audit](../audits/2026-11-03/ShipSimple-Deep-Audit.md), version '+audit.facts.version+', November 3, 2026. The baseline remains unchanged. [progress.json](progress.json) records implementation, acceptance and evidence separately.\n\n';
md+='Work proceeds in tested groups: checkout safety; storage and recovery; store connections; faster everyday work; owner reporting; shipping follow-through. Dependencies can move a small foundation earlier. Each group reuses the existing theme, plain labels, keyboard controls, and local/shared-store boundaries.\n\n';
md+='For every group: reproduce in an isolated store; implement; check employee changes, uncertain saves and register ownership where relevant; record evidence and remaining limits; package only after the affected regressions pass. Real store data and unfinished transactions must be preserved.\n\n';
md+='Implementation is separate from acceptance. A provider setup field does not establish an integration. A simulated printer does not establish a physical print. A capacity warning is not a finished archival lifecycle. Live account, hardware, store-network and novice-user checks stay explicit.\n\n';
md+=`Current status: ${counts.implemented} implemented, ${counts.partial} partial, ${counts.in_progress} in progress, ${counts.queued} queued. This is progress through the roadmap, not completion of the whole project.\n\n`;
for(const phase of audit.phases){
 const rows=progress.items.filter(row=>row.phase===phase.id);if(!rows.length)continue;
 md+='## '+escape(phase.title)+'\n\n| ID | Improvement | Implementation | Acceptance |\n| --- | --- | --- | --- |\n';
 for(const row of rows)md+=`| ${row.id} | ${escape(row.title)} | ${label(row.implementation)} | ${label(row.acceptance)} |\n`;
 md+='\n';
}
md+='## Implementation details and remaining work\n\n';
for(const row of progress.items.filter(row=>['implemented','partial','in_progress'].includes(row.implementation))){
 md+='### '+row.id+' — '+row.title+'\n\n';
 if(row.notes)md+=row.notes+'\n\n';
 if(row.evidence.length)md+='Evidence: '+row.evidence.map(path=>'`'+path+'`').join(', ')+'.\n\n';
 if(row.remaining.length)md+='Remaining: '+row.remaining.join(' ')+'\n\n';
}
const target=new URL('docs/implementation/Implementation-Plan.md',root);
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==md)throw Error('Render the implementation plan with scripts/implementation-status.mjs.');}
else await writeFile(target,md);
console.log(JSON.stringify({items:seen.size,counts,plan:fileURLToPath(target)}));
