import {readCatalogImportReceipt,readIdentifierReceipt} from './financial-proofs.mjs';
import {identifierCsvTemplate} from '../dist/identifier-import-core.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {RegisterError,previewStockAdjustment} from './register.mjs';
import {catalogCsvTemplate,exportCatalogCsv,previewCatalogCsv,catalogFingerprint,utilityId,catalogCsvSourceRows,amendCatalogCsv} from './counter-utilities.mjs';
import {inventoryImportSourceContent} from '../dist/import-draft-core.mjs';

export const MAX_RETAIL_CSV_BYTES=384*1024;
const TTL=15*60*1000;
const fail=(code,message,status=400)=>{throw new RegisterError(code,message,status);};
const copy=value=>structuredClone(value);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const csv=(res,text,filename)=>{res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(text);return true;};

// This callback is supplied only by the server. It is run again by the register
// inside its serialized mutation, after any earlier queued stock movement.
export function assertCatalogOwnerNow(security,session){
  security.requireManager(session);
  if(typeof session?.counterPermissionCheckNow==='function'){
    const actor=session.counterPermissionCheckNow('owner');
    if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});fail('REGISTER_INVENTORY_ACCESS_REQUIRED','Owner access could not be checked. Unlock Store setup again before saving items.',401);}
    if(actor?.kind!=='owner'||actor.authenticated!==true)fail('REGISTER_INVENTORY_ACCESS_REQUIRED','Owner access ended. Unlock Store setup again before saving items.',401);
    session.counterActor=actor;
    const employee=typeof session.inventoryEmployeeNow==='function'?session.inventoryEmployeeNow():actor;
    if(employee&&typeof employee.then==='function'){employee.catch?.(()=>{});fail('REGISTER_INVENTORY_ACCESS_REQUIRED','The employee check must finish before saving inventory.',401);}
    session.inventoryActor=employee?.kind==='staff'&&employee.authenticated===true?employee:actor;
  }else if(typeof session?.counterPermissionCheck==='function')fail('REGISTER_INVENTORY_ACCESS_REQUIRED','Owner access could not be checked. Unlock Store setup again.',401);
  security.requireManager(session);
  return session?.inventoryActor||session?.counterActor;
}

export function createRetailInventory({getRegister,security,now=Date.now,catalogRetirementCheckNow,reservedCodesNow=()=>[]}={}){
  const previews=new Map(),stockPreviews=new Map();
  const owner=session=>{session?.identifierRequestAssertNow?.();return assertCatalogOwnerNow(security,session);};
  const guard=(session,assertCurrent)=>({catalogAuthorizationCheckNow:()=>{owner(session);assertCurrent?.();},catalogActorNow:()=>session?.inventoryActor||session?.counterActor,catalogIdentifierReservedCodesNow:()=>{owner(session);assertCurrent?.();return reservedCodesNow();},catalogRetirementCheckNow:itemId=>{owner(session);assertCurrent?.();return typeof catalogRetirementCheckNow==='function'?catalogRetirementCheckNow(itemId,session):session?.catalogRetirementCheckNow?.(itemId);}});
  const originalSessions=new WeakMap(),sessionKey=session=>session?.id||originalSessions.get(session)||session;
  function prune(){for(const[id,value]of previews)if(value.expiresAt<=now())previews.delete(id);while(previews.size>=16)previews.delete(previews.keys().next().value);}
  function requirePreview(token,session){const value=previews.get(utilityId(token));if(!value||value.session!==sessionKey(session)||value.expiresAt<=now())fail('REGISTER_INVENTORY_PREVIEW_EXPIRED','This import review expired or ShipSimple restarted. Choose the file and review it again.',409);return value;}
  function requireStockPreview(token,session){const value=stockPreviews.get(utilityId(token));if(!value||value.session!==sessionKey(session)||value.expiresAt<=now())fail('REGISTER_STOCK_REVIEW_EXPIRED','This stock review expired or ShipSimple restarted. Check the latest count and review it again.',409);return value;}
  const fullCatalog=register=>register.catalog({manager:true,reservations:true});
  const publicCatalog=catalog=>{const {archiveReservations,...publicValue}=catalog;return {...publicValue,fingerprint:catalogFingerprint(catalog)};};
  function sameCatalog(catalog,expectedRevision,fingerprint){if(catalog.revision!==expectedRevision||typeof fingerprint!=='string'||catalogFingerprint(catalog)!==fingerprint)fail('REGISTER_CATALOG_CHANGED','An item, price or stock count changed. Open the latest inventory and review your changes again.',409);}
  function publicPreview(value){
    const result=value.result;
    return {previewToken:value.id,expiresAt:value.expiresAt,contentFingerprint:fingerprint(inventoryImportSourceContent(value.sourceRows)),retailCategories:copy(result.retailCategories||value.original.retailCategories||[]),summary:{added:result.addCount,updated:result.updateCount,unchanged:result.unchangedCount,total:result.changes.length,preserved:result.preservedCount,removed:(value.removedLines||[]).length},rows:result.changes.map(change=>{const item=result.items.find(row=>row.id===change.id),before=value.original.items.find(row=>row.id===change.id);return {line:change.row,action:change.action,item:copy(item),changes:Object.keys(item).filter(key=>key!=='id'&&JSON.stringify(before?.[key])!==JSON.stringify(item[key]))};}),sourceRows:copy(value.sourceRows||[]),warnings:value.warnings,canSave:result.errors.length===0,errors:result.errors.map(error=>({...error,line:error.row}))};
  }
  function remember(session,result,original,warnings,source={}){
    prune();const mine=[...previews.values()].filter(value=>value.session===sessionKey(session));while(mine.length>=4){previews.delete(mine.shift().id);}
    const value={id:randomUUID(),session:sessionKey(session),expiresAt:now()+TTL,result,original:copy(original),warnings,...source};previews.set(value.id,value);return value;
  }
  function previewWarnings(result){const warnings=[];if(result.changes.some(row=>row.action==='add'&&!row.barcode))warnings.push('New items without an existing item ID or barcode will be added again if you import this original file a second time. Export inventory after saving to keep the new item IDs.');warnings.push('Blank cells keep an existing item’s current values. Use Edit item to clear a barcode or store cost. Keep barcode cells as Text when editing in Excel.');return warnings;}
  async function itemSave(register,payload,session){
    if(!payload.item||typeof payload.item!=='object'||Array.isArray(payload.item)||Object.keys(payload.item).some(key=>!['id','name','category','unitPriceCents','barcode','trackStock','stockQuantity','reorderPoint','unitCostCents','active','retailCategoryId'].includes(key)))fail('REGISTER_INVALID_CATALOG','Enter the item name, selling price and optional stock details.');
    const id=utilityId(payload.item.id),saved=await register.saveInventoryItem(payload,guard(session));
    owner(session);return {item:copy(saved.items.find(value=>value.id===id)),catalog:publicCatalog(saved)};
  }
  return {async handle(req,res,url,session,payload={}){
    const route=url.pathname;if(!route.startsWith('/api/register/inventory/'))return false;
    const originalSession=session,identity=()=>{const who=owner(originalSession);return fingerprint([originalSession.managerLeaseId,originalSession.managerCredentialEpoch,who?.kind,who?.staffId,who?.name,who?.role,who?.signedInAt,who?.authGeneration,who?.authVersion]);},expectedIdentity=identity();session=Object.create(originalSession);originalSessions.set(session,originalSession);Object.defineProperty(session,'identifierRequestAssertNow',{value:()=>{if(identity()!==expectedIdentity)fail('STAFF_SIGN_IN_CHANGED','The person using inventory changed. Reopen the original review with your own PIN.',401);}});
    owner(session);const register=await getRegister();owner(session);
    if(req.method==='GET'){
      const importReceipt=route.match(/^\/api\/register\/inventory\/imports\/receipts\/([a-f0-9-]{36})$/i);if(importReceipt){if([...url.searchParams.keys()].length)fail('REGISTER_INVENTORY_RECEIPT_INVALID','Open the original import result.');const receipt=await readCatalogImportReceipt(register,{requestId:utilityId(importReceipt[1])},{authorizeNow:()=>owner(session)});if(!receipt)fail('REGISTER_INVENTORY_RECEIPT_NOT_FOUND','No saved inventory import matches this request. Review the latest list before saving.',404);owner(session);return send(res,200,{receipt});}
      if(route==='/api/register/inventory/retired'){if([...url.searchParams.keys()].some(key=>!['q','offset','limit'].includes(key))||['q','offset','limit'].some(key=>url.searchParams.getAll(key).length>1))fail('REGISTER_RETIRED_PAGE_INVALID','Use the retired item search and page controls.');const number=(key,fallback)=>{const value=url.searchParams.get(key);if(value===null)return fallback;if(!/^(?:0|[1-9]\d*)$/.test(value))fail('REGISTER_RETIRED_PAGE_INVALID','Choose a valid retired items page.');return Number(value);},result=register.retiredCatalog({query:url.searchParams.get('q')||'',offset:number('offset',0),limit:number('limit',25)});owner(session);return send(res,200,result);}
      if(route==='/api/register/inventory/reference'){if([...url.searchParams.keys()].some(key=>key!=='itemId')||url.searchParams.getAll('itemId').length!==1)fail('REGISTER_ITEM_UNAVAILABLE','Choose the item to open.');const item=register.catalogItemReference(utilityId(url.searchParams.get('itemId')));if(!item)fail('REGISTER_ITEM_UNAVAILABLE','This saved item was not found.',404);const catalog=register.catalog({manager:true});owner(session);return send(res,200,{item,catalog});}
      if(route==='/api/register/inventory/identifiers/template')return csv(res,identifierCsvTemplate(),'ShipSimple-extra-barcodes-template.csv');
      if(route==='/api/register/inventory/identifiers'){owner(session);return send(res,200,{...register.identifierSummary(),catalog:publicCatalog(fullCatalog(register))});}
      const identifierReceipt=route.match(/^\/api\/register\/inventory\/identifiers\/receipts\/([a-f0-9-]{36})$/i);if(identifierReceipt){const receipt=await readIdentifierReceipt(register,{requestId:identifierReceipt[1]},{authorizeNow:()=>owner(session)});if(!receipt)fail('REGISTER_IDENTIFIER_RECEIPT_NOT_FOUND','No saved code approval matches this request.',404);owner(session);return send(res,200,{receipt});}
      if(route==='/api/register/inventory/template')return csv(res,catalogCsvTemplate({retail:true}),'ShipSimple-inventory-template.csv');
      if(route==='/api/register/inventory/export'){const catalog=fullCatalog(register);owner(session);return csv(res,exportCatalogCsv(catalog,{retail:true}),'ShipSimple-inventory.csv');}
    }
    if(req.method!=='POST')fail('REGISTER_INVENTORY_ROUTE_NOT_FOUND','This inventory action was not found.',404);
    security.assertMutation(req,session);
    security.rateLimit(session,'retail-inventory',{limit:120,windowMs:60000});
    if(['/api/register/inventory/retire','/api/register/inventory/restore'].includes(route)){if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['requestId','itemId','expectedRevision','expectedCatalogFingerprint','reason','confirmed','trackReturnedStock'].includes(key)))fail('REGISTER_RETIRE_REVIEW_REQUIRED','Use the item review to retire or restore this original item.');const result=await register[route.endsWith('/retire')?'retireInventoryItem':'restoreInventoryItem'](payload,guard(session));owner(session);return send(res,200,result);}
    if(route.startsWith('/api/register/inventory/identifiers/import/')){
      if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['draftId','requestId','expectedIdentifierFingerprint','contentFingerprint','confirmed','caseQuantitiesConfirmed'].includes(key))||typeof session?.identifierDraftNow!=='function')fail('REGISTER_IDENTIFIERS_DRAFT_REQUIRED','Continue the original extra-code draft before reviewing it.');
      const draft=session.identifierDraftNow(utilityId(payload.draftId)),review=register.previewIdentifierImport(draft.data,{draftId:draft.id,reservedCodes:reservedCodesNow()});
      if(route.endsWith('/preview'))return send(res,200,review);
      if(!route.endsWith('/commit')||payload.confirmed!==true||review.caseRows&&payload.caseQuantitiesConfirmed!==true||payload.contentFingerprint!==review.contentFingerprint||draft.data.pendingCommit?.requestId!==payload.requestId||draft.data.pendingCommit?.contentFingerprint!==review.contentFingerprint)fail('REGISTER_IDENTIFIERS_REVIEW_REQUIRED','Check every row and the individual units in each case, then save these reviewed codes.',409);
      const prior=await readIdentifierReceipt(register,{requestId:utilityId(payload.requestId)},{authorizeNow:()=>owner(session)});if(prior){if(prior.source?.draftId!==draft.id||prior.source.reviewFingerprint!==review.contentFingerprint)fail('REGISTER_REQUEST_CONFLICT','This code request saved different details.',409);return send(res,200,{receipt:prior,repeated:true,catalog:publicCatalog(fullCatalog(register))});}
      if(!review.canSave)fail('REGISTER_IDENTIFIERS_REVIEW_REQUIRED','Edit or remove the rows needing attention before saving.',409);
      const result=await register.saveIdentifiers({requestId:payload.requestId,expectedIdentifierFingerprint:payload.expectedIdentifierFingerprint,confirmed:true,operations:review.operations,source:{draftId:draft.id,filename:draft.data.fileName,originalFingerprint:review.originalFingerprint,reviewFingerprint:review.contentFingerprint}},guard(session,()=>{const latest=session.identifierDraftNow(draft.id);if(latest.revision!==draft.revision||latest.contentFingerprint!==draft.contentFingerprint)fail('REGISTER_IDENTIFIERS_DRAFT_CHANGED','This file changed in another window. Review the latest saved draft.',409);}));owner(session);return send(res,200,result);
    }
    if(route==='/api/register/inventory/identifiers'){if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['requestId','expectedIdentifierFingerprint','confirmed','operations','source'].includes(key)))fail('REGISTER_IDENTIFIERS_REVIEW_REQUIRED','Review the extra codes before saving.');if(payload.source!==undefined)fail('REGISTER_IDENTIFIERS_REVIEW_REQUIRED','Imported codes must be saved from their reviewed import.');const result=await register.saveIdentifiers(payload,guard(session));owner(session);return send(res,200,result);}
    if(route==='/api/register/inventory/items')return send(res,200,await itemSave(register,payload,session));
    if(route==='/api/register/inventory/stock/preview'){
      if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['itemId','mode','quantity','reason'].includes(key)))fail('REGISTER_STOCK_INPUT','Choose the stock item, amount and reason shown on screen.');
      for(const[id,value]of stockPreviews)if(value.expiresAt<=now())stockPreviews.delete(id);while(stockPreviews.size>=16)stockPreviews.delete(stockPreviews.keys().next().value);
      const item=register.catalogItemReference(utilityId(payload.itemId)),checked=previewStockAdjustment(item,payload),value={id:randomUUID(),session:sessionKey(session),expiresAt:now()+5*60*1000,...checked};stockPreviews.set(value.id,value);owner(session);
      const {id,session:privateSession,itemFingerprint,...publicValue}=value;return send(res,200,{previewToken:id,...publicValue});
    }
    if(route==='/api/register/inventory/stock/commit'){
      if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['requestId','previewToken','confirmed'].includes(key))||payload.confirmed!==true)fail('REGISTER_STOCK_REVIEW_REQUIRED','Review the before and after stock counts, then confirm this change.');
      const requestId=utilityId(payload.requestId),previewToken=utilityId(payload.previewToken),saved=register.lookupStockAdjustment(requestId,previewToken);let adjustment=saved;
      if(!adjustment){const value=requireStockPreview(previewToken,session);adjustment=await register.adjustInventoryStock({requestId,previewToken,itemId:value.item.id,expectedItemFingerprint:value.itemFingerprint,mode:value.mode,quantity:value.quantity,reason:value.reason},guard(session,()=>{if(requireStockPreview(previewToken,session)!==value)fail('REGISTER_STOCK_REVIEW_EXPIRED','This stock review changed. Review the latest count again.',409);}));}
      owner(session);const catalog=fullCatalog(register);return send(res,200,{adjustment,item:register.catalogItemReference(adjustment.itemId),catalog:publicCatalog(catalog)});
    }
    if(route==='/api/register/inventory/categories'){const saved=await register.saveRetailCategory(payload,guard(session));owner(session);return send(res,200,{category:copy(saved.retailCategories.find(category=>category.id===utilityId(payload.category.id))),catalog:publicCatalog(saved)});}
    if(route==='/api/register/inventory/barcode'){
      if(payload.itemId!==undefined)utilityId(payload.itemId);
      const catalog=fullCatalog(register),used=new Set([...catalog.items.map(item=>item.barcode),...Object.keys(catalog.archiveReservations?.barcodes||{}),...(catalog.identifiers?.aliases||[]).map(row=>row.code)]);let barcode;
      do{barcode='SS'+randomUUID().replaceAll('-','').slice(0,14).toUpperCase();}while(used.has(barcode));
      owner(session);return send(res,200,{barcode,message:'Barcode ready. Save the item to assign it.'});
    }
    if(route==='/api/register/inventory/preview'){
      const catalog=fullCatalog(register),result=previewCatalogCsv(payload.csv,catalog,{retail:true,maxBytes:MAX_RETAIL_CSV_BYTES});
      let sourceRows=[];try{sourceRows=catalogCsvSourceRows(payload.csv,catalog,{maxBytes:MAX_RETAIL_CSV_BYTES});}catch{}
      owner(session);return send(res,200,publicPreview(remember(session,result,catalog,previewWarnings(result),{sourceCsv:payload.csv,sourceRows,edits:[],removedLines:[]})));
    }
    if(route==='/api/register/inventory/preview/amend'){
      if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['previewToken','edits','removedLines'].includes(key))||!Array.isArray(payload.edits)||!Array.isArray(payload.removedLines))fail('REGISTER_INVENTORY_REVIEW_INPUT','Choose the uploaded rows to edit or remove.');
      const value=requirePreview(payload.previewToken,session);if(value.saved)fail('REGISTER_INVENTORY_ALREADY_IMPORTED','This import is already saved. Edit the saved items in inventory.',409);if(value.committing)fail('REGISTER_INVENTORY_IMPORT_BUSY','This import is being saved. Check its saved result before changing rows.',409);
      const current=fullCatalog(register);sameCatalog(current,value.original.revision,catalogFingerprint(value.original));
      // Validate this request before merging it with earlier edits to the same upload.
      amendCatalogCsv(value.sourceCsv,value.original,{edits:payload.edits,removedLines:payload.removedLines,maxBytes:MAX_RETAIL_CSV_BYTES});
      const merged=new Map((value.edits||[]).map(edit=>[edit.line,copy(edit)]));for(const edit of payload.edits){const prior=merged.get(edit.line);merged.set(edit.line,{line:edit.line,fields:{...prior?.fields,...edit.fields}});}
      const edits=[...merged.values()],amended=amendCatalogCsv(value.sourceCsv,value.original,{edits,removedLines:payload.removedLines,maxBytes:MAX_RETAIL_CSV_BYTES});
      const result=amended.empty?{baseRevision:value.original.revision,catalogFingerprint:catalogFingerprint(value.original),addCount:0,updateCount:0,unchangedCount:0,preservedCount:value.original.items.length,errors:[],changes:[],canSave:false,items:copy(value.original.items),retailCategories:copy(value.original.retailCategories||[])}:previewCatalogCsv(amended.csv,value.original,{retail:true,maxBytes:MAX_RETAIL_CSV_BYTES});
      for(const row of result.changes)row.row=amended.lineMap.get(row.row)||row.row;for(const error of result.errors)if(error.row)error.row=amended.lineMap.get(error.row)||error.row;
      owner(session);if(requirePreview(value.id,session)!==value||value.saved||value.committing)fail('REGISTER_INVENTORY_REVIEW_EXPIRED','This review changed. Reopen the latest import before editing rows.',409);
      const next=remember(session,result,value.original,previewWarnings(result),{sourceCsv:value.sourceCsv,sourceRows:amended.sourceRows,edits,removedLines:[...payload.removedLines]});previews.delete(value.id);return send(res,200,publicPreview(next));
    }
    if(route==='/api/register/inventory/import'){
      if(payload.confirmed!==true||Object.keys(payload).some(key=>!['requestId','previewToken','confirmed','stockReason'].includes(key)))fail('REGISTER_INVENTORY_REVIEW_REQUIRED','Review the item changes before choosing Save inventory.');
      const requestId=utilityId(payload.requestId),previewToken=utilityId(payload.previewToken),submissionFingerprint=fingerprint({requestId,previewToken,confirmed:true,stockReason:payload.stockReason??null}),previous=await readCatalogImportReceipt(register,{requestId},{authorizeNow:()=>owner(session)});if(previous){if(previous.submissionFingerprint!==submissionFingerprint)fail('REGISTER_REQUEST_CONFLICT','This request already saved different import details. Open its original result.',409);owner(session);return send(res,200,{imported:true,receipt:previous,summary:previous.summary,catalog:publicCatalog(fullCatalog(register))});}
      const value=requirePreview(previewToken,session),result=value.result;
      if(value.saved){if(value.requestId!==requestId)fail('REGISTER_INVENTORY_ALREADY_IMPORTED','This review was already saved. Open inventory to see the saved items.',409);owner(session);return send(res,200,value.saved);}
      if(value.committing)fail('REGISTER_INVENTORY_IMPORT_BUSY','This import is already being saved. Check the saved result before trying again.',409);
      if(result.errors.length)fail('REGISTER_INVENTORY_IMPORT_INVALID','Fix every row shown in the review and upload the corrected file again.');
      const current=fullCatalog(register);sameCatalog(current,result.baseRevision,result.catalogFingerprint);
      let catalog=current;value.committing=true;
      try{const details=publicPreview(value),trusted=guard(session,()=>{if(requirePreview(value.id,session)!==value)fail('REGISTER_INVENTORY_PREVIEW_EXPIRED','This import review changed. Choose the file and review it again.',409);});trusted.catalogImportReceiptNow=()=>({contentFingerprint:details.contentFingerprint,submissionFingerprint,summary:details.summary});catalog=await register.saveCatalog({requestId,expectedRevision:result.baseRevision,expectedCatalogFingerprint:result.catalogFingerprint,items:result.items,stockChangeSource:'import',...(payload.stockReason===undefined?{}:{stockReason:payload.stockReason}),...(result.retailCategories?{retailCategories:result.retailCategories}:{})},trusted);
        owner(session);value.requestId=requestId;const receipt=await readCatalogImportReceipt(register,{requestId},{authorizeNow:()=>owner(session)});value.saved={imported:true,...(receipt?{receipt}:{}),summary:details.summary,catalog:publicCatalog(catalog)};return send(res,200,value.saved);
      }finally{value.committing=false;}
    }
    fail('REGISTER_INVENTORY_ROUTE_NOT_FOUND','This inventory action was not found.',404);
  }};
}
