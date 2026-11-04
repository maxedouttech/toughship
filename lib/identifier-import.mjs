import {createHash} from 'node:crypto';
import {identifierHash,identifierFail,deriveIdentifierState,assertIdentifierClaim,assertIdentifierNamespace,normalizeSupplierReferences} from './catalog-identifiers.mjs';
import {identifierImportRows,identifierImportContent} from '../dist/identifier-import-core.mjs';
import {normalizedRetailCode} from '../dist/catalog-identifiers-core.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const aliasId=(draftId,line,fields)=>{const h=identifierHash([draftId,line,fields]);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
export function previewIdentifierImport(state,data,{draftId,reservedCodes=[]}={}){
 if(!uuid.test(draftId||''))identifierFail('REGISTER_IDENTIFIERS_DRAFT_REQUIRED','Save this unfinished file before reviewing its codes.',409);
 const rows=identifierImportRows(data),index=deriveIdentifierState(state),operations=[],errors=[],seen=new Set(),supplierRows=new Map();
 const resultRows=rows.map(row=>{if(row.removed)return {...row,status:'removed'};const f=row.fields;let item;
  try{
   if(f.item_id){if(!uuid.test(f.item_id))throw Error('Use the exact saved item ID from Export inventory.');item=state.catalog.items.find(item=>item.id===f.item_id);}else if(f.current_barcode){const matches=state.catalog.items.filter(item=>item.barcode===f.current_barcode);if(matches.length===1)item=matches[0];}
   if(!item)throw Error('Choose an existing product by its item ID or exact main barcode.');if(f.current_barcode&&f.current_barcode!==item.barcode)throw Error('The main barcode changed. Check this original product before approving its extra code.');
   if(!['unit','case','supplier'].includes(f.type))throw Error('Type must be unit, case or supplier.');
   if(f.type==='supplier'){if(f.extra_barcode||f.units_per_scan)throw Error('Supplier references do not scan. Leave extra_barcode and units_per_scan blank.');const refs=normalizeSupplierReferences([{supplierName:f.supplier_name,sku:f.supplier_sku}]);const list=supplierRows.get(item.id)||[...(index.suppliers.get(item.id)||[])];list.push(...refs);supplierRows.set(item.id,list);}
   else{const code=normalizedRetailCode(f.extra_barcode),units=f.type==='unit'&&f.units_per_scan===''?1:/^[1-9]\d{0,3}$/.test(f.units_per_scan)?Number(f.units_per_scan):NaN;if(!code||units>1000||f.type==='unit'&&units!==1||f.type==='case'&&units<2||!Number.isSafeInteger(units))throw Error('Unit barcodes add 1 item. Case barcodes need the exact whole number of individual units, from 2 to 1,000.');if(f.supplier_name||f.supplier_sku)throw Error('Put supplier references on a separate supplier row.');if(code===item.barcode)throw Error('This is already the product’s main barcode.');if(seen.has(code)||[...index.aliases.values()].some(alias=>alias.active&&alias.code===code))throw Error('This extra barcode is already listed. Keep it once.');assertIdentifierNamespace(code,reservedCodes);assertIdentifierClaim(index,code,item.id,units);seen.add(code);operations.push({kind:'add',aliasId:aliasId(draftId,row.line,f),itemId:item.id,code,unitsPerScan:units,aliasKind:f.type});}
   return {...row,itemId:item.id,itemName:item.name,status:'ready'};
  }catch(error){errors.push({line:row.line,message:error.message});return {...row,status:'error',error:error.message};}
 });
 for(const[itemId,references]of supplierRows)try{operations.push({kind:'suppliers',itemId,references:normalizeSupplierReferences(references)});}catch(error){errors.push({line:null,message:error.message});}
 return {rows:resultRows,operations,errors,canSave:operations.length>0&&errors.length===0,contentFingerprint:identifierHash(identifierImportContent(data)),originalFingerprint:createHash('sha256').update(data.csv).digest('hex'),caseRows:operations.filter(row=>row.aliasKind==='case').length};
}
