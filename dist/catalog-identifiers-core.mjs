// Pure canonical lookup. Supplier references are deliberately not scan commands.
export function normalizedRetailCode(value){if(typeof value!=='string'||value.length>80||/[\u0000-\u001f\u007f<>]/u.test(value))return null;const code=value.trim();return code&&/^[A-Za-z0-9 _.-]+$/.test(code)?code:null;}
export function resolveCatalogIdentifier(catalog,value){
 const code=normalizedRetailCode(value);if(!code)return {status:'invalid',code:typeof value==='string'?value:'',message:'Scan a plain-text retail barcode of up to 80 characters.'};
 const items=(catalog?.items||[]).filter(item=>item.active!==false),lookup=catalog?.identifierLookup;
 if(lookup!==undefined){
  if(lookup?.version!==1||!Array.isArray(lookup.codes)||!Array.isArray(lookup.blockedCodes))return {status:'blocked',code,message:'This product-code list needs owner review. Reopen Items & stock.'};
  if((lookup.blockedCodes||[]).includes(code))return {status:'blocked',code,message:'This code has conflicting historical ownership. Ask the owner to review it in Items & stock.'};
  const matches=(lookup.codes||[]).filter(row=>row.code===code),valid=matches.filter(row=>items.some(item=>item.id===row.itemId));
  if(!valid.length)return {status:'not_found',code,message:'No active item uses this code. Find the item or ask the owner to review its extra barcodes.'};
  if(valid.length!==1)return {status:'blocked',code,message:'This code has more than one current mapping. Ask the owner to review it.'};
  const match=valid[0],item=items.find(row=>row.id===match.itemId);
  if(!Number.isSafeInteger(match.unitsPerScan)||match.unitsPerScan<1||match.unitsPerScan>1000||!['primary','unit','case'].includes(match.kind)||match.kind!=='case'&&match.unitsPerScan!==1||typeof match.resolutionFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(match.resolutionFingerprint))return {status:'blocked',code,message:'This saved code mapping needs owner review.'};
  return {status:'matched',code,itemId:item.id,name:item.name,kind:match.kind,unitsPerScan:match.unitsPerScan,aliasId:match.aliasId??null,resolutionFingerprint:match.resolutionFingerprint};
 }
 const matches=items.filter(item=>item.barcode===code);if(matches.length>1)return {status:'blocked',code,message:'This barcode has more than one item. Ask the owner to review it.'};if(!matches.length)return {status:'not_found',code,message:'No item has this barcode. Find the item or add its barcode in Items & stock.'};return {status:'matched',code,itemId:matches[0].id,name:matches[0].name,kind:'primary',unitsPerScan:1,aliasId:null,resolutionFingerprint:null};
}
