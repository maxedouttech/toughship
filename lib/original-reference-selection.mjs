// Selection admission only: keep original IDs and historical validators intact.
export function originalReferenceCandidates(collection,normalizedId){
 const rows=Array.isArray(collection)?collection:Object.values(collection||{});
 return rows.filter(row=>typeof row?.id==='string'&&row.id.toLowerCase()===normalizedId);
}
export function originalReferenceAmbiguous(collection,normalizedId){
 let first;for(const row of Array.isArray(collection)?collection:Object.values(collection||{})){
  const id=row?.id;if(typeof id!=='string'||id.toLowerCase()!==normalizedId)continue;
  if(first!==undefined&&first!==id)return true;first=id;
 }
 return false;
}
