// Display choices only. These IDs never confer permission or transaction scope.
export const WORKSPACE_PRESET_IDS=Object.freeze(['standard','shipping','retail','mailbox']);
export const WORKSPACE_PRESETS=Object.freeze([
 {id:'standard',name:'Standard',description:'Keep the familiar counter shortcuts.',actions:['ship','returns','register']},
 {id:'shipping',name:'Shipping counter',description:'Shipping and customer returns.',actions:['ship','returns','register','packages']},
 {id:'retail',name:'Retail counter',description:'Retail sales and items.',actions:['register','items','returns']},
 {id:'mailbox',name:'Mailbox desk',description:'Receive packages, collect packages and renew mailboxes.',actions:['mail-receive','mail-collect','mail-renew']}
].map(row=>Object.freeze({...row,actions:Object.freeze(row.actions)})));
export function workspacePreset(id){return WORKSPACE_PRESETS.find(row=>row.id===id)||WORKSPACE_PRESETS[0];}
export function validPublicWorkspaceLayout(value){return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===4&&value.version===1&&Number.isSafeInteger(value.revision)&&value.revision>=0&&WORKSPACE_PRESET_IDS.includes(value.preset)&&typeof value.configured==='boolean';}
