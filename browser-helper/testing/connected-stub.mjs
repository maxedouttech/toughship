export function api(path,payload,method){return new Promise((resolve,reject)=>window.pending.push({path,payload,method,resolve,reject}));}
