export function normalizePostalCode(value,country){
  if(typeof value!=='string')return '';
  const input=value.trim().toUpperCase();
  if(country==='US')return /^\d{5}(?:-\d{4})?$/.test(input)?input.slice(0,5):'';
  if(country==='CA'){const compact=input.replace(/ /g,'');return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ]\d[ABCEGHJ-NPRSTVWXYZ]\d$/.test(compact)?compact:'';}
  return '';
}
export const displayPostalCode=(value,country)=>country==='CA'&&value.length===6?value.slice(0,3)+' '+value.slice(3):value;
