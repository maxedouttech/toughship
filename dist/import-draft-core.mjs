export const IMPORT_FIELDS=Object.freeze(['item_id','item_name','category','selling_price','barcode','track_stock','stock_quantity','low_stock_at','unit_cost','active','retail_category']);
const copy=value=>structuredClone(value);
export function volatileImportEntries(map,staffId){const value=map.get(staffId);return Array.isArray(value)?value:value?.data?[value]:[];}
export function rememberVolatileImport(map,staffId,data){if(!staffId||!data)return null;const entries=volatileImportEntries(map,staffId),text=JSON.stringify(data),prior=entries.find(entry=>JSON.stringify(entry.data)===text);if(prior)return prior;const entry={id:crypto.randomUUID(),data:copy(data)};map.set(staffId,[...entries,entry]);return entry;}
export function removeVolatileImport(map,staffId,id){const entries=volatileImportEntries(map,staffId).filter(entry=>entry.id!==id);if(entries.length)map.set(staffId,entries);else map.delete(staffId);}
// This describes the rows actually reviewed for saving, independent of line numbers,
// removed rows, property order, or an old editor's presentation state.
export function inventoryImportSourceContent(sourceRows){return (sourceRows||[]).filter(row=>!row.removed).map(row=>({editable:row.editable!==false,fields:Object.fromEntries(IMPORT_FIELDS.map(key=>[key,String(row.fields?.[key]??'')]))}));}
export function inventoryImportDraft(preview,{editor,pendingCommit}={}){
  const sourceRows=(preview?.sourceRows||[]).map(row=>({line:row.line,editable:row.editable!==false,fields:Object.fromEntries(IMPORT_FIELDS.filter(key=>Object.hasOwn(row.fields||{},key)).map(key=>[key,String(row.fields[key]??'')])),...(row.removed?{removed:true}:{})}));
  return {version:1,sourceRows,...(preview?.migration?{migration:copy(preview.migration)}:{}),...(editor?{editor:{line:editor.line,fields:Object.fromEntries(IMPORT_FIELDS.filter(key=>key!=='item_id'&&Object.hasOwn(editor.fields||{},key)).map(key=>[key,String(editor.fields[key]??'')]))}}:{}),...(pendingCommit?{pendingCommit:copy(pendingCommit)}:{})};
}
export function rebuildInventoryCsv(sourceRows,{edits=[],removedLines=sourceRows.filter(row=>row.removed).map(row=>row.line)}={}){
  const patches=new Map(edits.map(edit=>[edit.line,edit.fields])),removed=new Set(removedLines),rows=sourceRows.map(row=>({...copy(row),fields:{...row.fields,...patches.get(row.line)},removed:removed.has(row.line)})),active=rows.filter(row=>!row.removed);
  if(active.some(row=>row.editable===false))return {rows,csv:null,lineMap:new Map(),malformed:true};
  const cell=value=>'"'+String(value??'').replaceAll('"','""')+'"',lines=[IMPORT_FIELDS.join(',')],lineMap=new Map();let physical=2;
  for(const row of active){const line=IMPORT_FIELDS.map(key=>cell(row.fields[key])).join(',');lineMap.set(physical,row.line);lines.push(line);physical+=(line.match(/\r\n|\r|\n/g)||[]).length+1;}
  return {rows,csv:lines.join('\r\n'),lineMap,malformed:false};
}
export function restoreInventoryReview(preview,model,lineMap){
  const remap=row=>({...row,line:lineMap.get(row.line)??row.line});
  return {...preview,sourceRows:copy(model),rows:(preview.rows||[]).map(remap),errors:(preview.errors||[]).map(remap),restoredDraft:true};
}
