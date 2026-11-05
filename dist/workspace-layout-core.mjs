// Display choices only. These IDs never confer permission or transaction scope.
export const WORKSPACE_PRESET_IDS=Object.freeze(['standard','shipping','retail','mailbox']);
export const WORKSPACE_PRESETS=Object.freeze([
 {id:'standard',name:'Standard',description:'Keep the familiar counter shortcuts.',actions:['ship','returns','register']},
 {id:'shipping',name:'Shipping',description:'New shipments, returns, register and packages here.',actions:['ship','returns','register','packages']},
 {id:'retail',name:'Retail',description:'Register, items and stock, and customer returns.',actions:['register','items','returns']},
 {id:'mailbox',name:'Mailboxes',description:'Receive a package, collect a package or find a rental to renew.',actions:['mail-receive','mail-collect','mail-renew']}
].map(row=>Object.freeze({...row,actions:Object.freeze(row.actions)})));
export function workspacePreset(id){return WORKSPACE_PRESETS.find(row=>row.id===id)||WORKSPACE_PRESETS[0];}
export function validPublicWorkspaceLayout(value){return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===4&&value.version===1&&Number.isSafeInteger(value.revision)&&value.revision>=0&&WORKSPACE_PRESET_IDS.includes(value.preset)&&typeof value.configured==='boolean';}

// Compare recovery with the original reviewed submission, including its CAS.
// This display-side digest is never permission to submit or replay a change.
export async function workspaceSubmissionFingerprint(payload){
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const assignments=payload.assignments.map(row=>({...row})).sort((a,b)=>a.staffId<b.staffId?-1:a.staffId>b.staffId?1:0);
 const bytes=new TextEncoder().encode(JSON.stringify(canonical({...payload,assignments})));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
}
