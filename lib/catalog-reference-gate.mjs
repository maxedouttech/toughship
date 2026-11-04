/** One store process owns this gate. Related API writes must finish their
 * durable save before retirement checks read their latest committed references. */
export function createCatalogReferenceGate({limit=64}={}){
 let tail=Promise.resolve(),pending=0;
 return {get pending(){return pending;},async acquire(){
  if(pending>=limit)throw Object.assign(new Error('Another item or stock save is finishing. Wait a moment and try again.'),{name:'RegisterError',code:'REGISTER_CATALOG_BUSY',status:409});
  pending++;const previous=tail;let release;tail=new Promise(resolve=>{release=resolve;});await previous;let released=false;
  return ()=>{if(released)return;released=true;pending--;release();};
 }};
}
export const usesCatalogReferenceGate=(method,path)=>method==='POST'&&(path==='/api/register/inventory/retire'||path==='/api/register/inventory/identifiers'||path==='/api/register/inventory/identifiers/import/commit'||path.startsWith('/api/counter/presets')||path==='/api/packing/catalog'||path.startsWith('/api/inventory-purchasing/')||path.startsWith('/api/customer-accounts/'));
