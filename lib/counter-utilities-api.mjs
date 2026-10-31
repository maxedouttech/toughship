import {randomUUID,createHash} from 'node:crypto';
import {listPrinters,printZpl} from './printer.mjs';
import {CounterUtilitiesError,HANDLING_PRESETS,RETAIL_LABEL_SIZES,RETAIL_LABEL_MAX_QUANTITY,MAX_CATALOG_CSV_BYTES,createHandlingLabelZpl,createRetailLabelZpl,previewCatalogCsv,catalogFingerprint,exportCatalogCsv,catalogCsvTemplate,utilityId} from './counter-utilities.mjs';
import {assertCatalogOwnerNow} from './retail-inventory.mjs';

const TTL=15*60*1000;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const fail=(code,message,status=400)=>{throw new CounterUtilitiesError(code,message,status);};
export function createCounterUtilitiesApi({store,security,getRegisterStore,printer={listPrinters,printZpl},now=Date.now}={}){
  const previews=new Map(),attempts=new Map(),reviewNeeded=new Set();
  const sessionKey=session=>String(session?.id||'local-session');
  function authorizePrintNow(session){if(typeof session?.counterPermissionCheckNow==='function'){const actor=session.counterPermissionCheckNow('counter');if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});fail('UTILITY_ACCESS_REQUIRED','Sign in again before printing.',401);}session.counterActor=actor;}else if(typeof session?.counterPermissionCheck==='function')fail('UTILITY_ACCESS_REQUIRED','The current staff check is unavailable. Sign in again.',401);else security.requireManager(session);}
  function assertPrintCurrent(value,session){try{authorizePrintNow(session);const data=store.read();if(data.restoreReviewRequired||data.maintenanceRestorePending)fail('RESTORE_REVIEW_REQUIRED','Finish recovery and owner review before printing handling labels.',409);if(data.shippingHold)fail('PURCHASE_ON_HOLD','Finish or resolve the shipping purchase before printing.',409);if(previews.get(value.id)!==value||value.session!==sessionKey(session)||value.expiresAt<=now()||value.printFingerprint!==printFingerprint()||!printerState().printReady||value.label.dpi!==settings().dpi)fail('UTILITY_PRINTER_CHANGED','This label or its printer setup changed. Make a new preview before printing.',409);value.retailSource?.assertCurrent();}catch(error){error.needsManualCheck=false;throw error;}}
  const settings=()=>printer.shippingConfig?.(store.read().shipping||{})??(store.read().shipping||{});
  const printerState=()=>{const config=settings(),held=!!store.read().shippingHold;return {configured:!!config.printerName,verified:!!config.verifiedAt,dpi:[203,300].includes(config.dpi)?config.dpi:null,name:config.printerName||'',held,printReady:!!config.printerName&&!!config.verifiedAt&&[203,300].includes(config.dpi)&&config.widthInches===4&&config.heightInches===6&&!held};};
  const printFingerprint=()=>{const c=settings();return digest({printerName:c.printerName,dpi:c.dpi,widthInches:c.widthInches,heightInches:c.heightInches,verifiedAt:c.verifiedAt});};
  const prune=()=>{for(const[id,preview]of previews)if(preview.expiresAt<=now()&&!preview.printing)previews.delete(id);while(previews.size>128)previews.delete(previews.keys().next().value);while(attempts.size>256)attempts.delete(attempts.keys().next().value);};
  function draft(kind,session,data){prune();const id=randomUUID(),value={id,kind,session:sessionKey(session),expiresAt:now()+TTL,...data};previews.set(id,value);return value;}
  function getDraft(id,kind,session){prune();const value=previews.get(utilityId(id));if(!value||value.kind!==kind||value.session!==sessionKey(session)||value.expiresAt<=now())fail('UTILITY_PREVIEW_EXPIRED','This preview expired or the app restarted. Preview it again before continuing.',409);return value;}
  async function register(){if(typeof getRegisterStore!=='function')fail('REGISTER_NOT_CONNECTED','The local product register is not available.');return getRegisterStore();}
  async function bindRetailItem(value,session){
    if(value===undefined)return undefined;
    assertCatalogOwnerNow(security,session);
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['id','name','barcode'].includes(key))||typeof value.name!=='string'||typeof value.barcode!=='string')fail('UTILITY_RETAIL_ITEM_INVALID','Open the saved inventory item again before making its barcode label.');
    const id=utilityId(value.id),service=await register(),source={id,name:value.name,barcode:value.barcode};
    const assertCurrent=()=>{assertCatalogOwnerNow(security,session);const item=service.catalog({manager:true}).items.find(row=>row.id===source.id);if(!item||item.active===false||item.name!==source.name||item.barcode!==source.barcode)fail('UTILITY_RETAIL_ITEM_CHANGED','This item, its barcode or its selling status changed. Open the latest inventory item and make a new label preview. Nothing was printed.',409);};
    assertCurrent();return {...source,assertCurrent};
  }
  function publicImport(value){const{items,catalogFingerprint:hash,...safe}=value;return safe;}
  const publicState=session=>({presets:HANDLING_PRESETS,retailLabelSizes:RETAIL_LABEL_SIZES,retailLabelMaxBarcodeCharacters:24,retailLabelMaxQuantity:RETAIL_LABEL_MAX_QUANTITY,printer:printerState(),manager:session?.managerUnlocked===true,maxCsvBytes:MAX_CATALOG_CSV_BYTES,maxCatalogItems:500,customPrintReviewRequired:reviewNeeded.has(sessionKey(session))});
  return {publicState,async handle(req,res,url,session,payload={}){
    const route=url.pathname;if(!route.startsWith('/api/counter-utilities'))return false;
    try{
      if(req.method==='GET'){
        if(route==='/api/counter-utilities/state')return send(res,200,publicState(session));
        if(route==='/api/counter-utilities/catalog/template'){security.requireManager(session);return send(res,200,{csvText:catalogCsvTemplate(),filename:'ShipSimple-product-template.csv'});}
        if(route==='/api/counter-utilities/catalog/export'){assertCatalogOwnerNow(security,session);const catalog=(await register()).catalog({manager:true});assertCatalogOwnerNow(security,session);return send(res,200,{csvText:exportCatalogCsv(catalog),filename:'ShipSimple-product-catalog.csv',revision:catalog.revision});}
      }
      if(req.method!=='POST')fail('UTILITY_ROUTE_NOT_FOUND','This counter tool was not found.',404);
      security.assertMutation(req,session);security.rateLimit(session,'counter-utilities',{limit:60,windowMs:60000});
      if(route==='/api/counter-utilities/labels/preview'){
        const{retailItem,labelSizeId,quantity,...labelInput}=payload,retailSource=await bindRetailItem(retailItem,session),state=printerState();
        if(!retailSource&&labelSizeId!==undefined)fail('UTILITY_RETAIL_ITEM_REQUIRED','Open a saved item in Items & stock to choose a retail sticker size. Handling labels stay 4 × 6 inches.');
        if(!retailSource&&Object.prototype.hasOwnProperty.call(payload,'quantity'))fail('UTILITY_RETAIL_ITEM_REQUIRED','Open a saved item in Items & stock to print multiple retail stickers. Handling and shipping labels stay one copy.');
        const label=retailSource?createRetailLabelZpl(labelInput,{dpi:state.dpi||203,labelSizeId:labelSizeId===undefined?'4x6':labelSizeId,productName:retailSource.name,quantity:quantity===undefined?1:quantity}):createHandlingLabelZpl(labelInput,{dpi:state.dpi||203});
        if(retailSource&&label.label.barcode!==retailSource.barcode)fail('UTILITY_RETAIL_ITEM_CHANGED','Keep the saved item barcode on this label. To change it, edit and save the inventory item first.');
        retailSource?.assertCurrent();const value=draft('label',session,{label,printFingerprint:printFingerprint(),...(retailSource?{retailSource}:{})});
        return send(res,200,{previewId:value.id,...label,expiresAt:value.expiresAt,printReady:state.printReady,previewKind:'approximate-browser',message:retailSource?'Retail sticker only — no postage. Load the selected label size at this register and check the first printed sticker.':'Handling label only — no postage. Browser preview is approximate; the Zebra creates the Code 128 barcode.'});
      }
      if(route==='/api/counter-utilities/labels/print'){
        const key=sessionKey(session)+':'+utilityId(payload.requestId),hasQuantity=Object.prototype.hasOwnProperty.call(payload,'quantity'),fingerprintFor=quantity=>digest({previewId:payload.previewId,confirmed:payload.confirmed,printerChecked:payload.printerChecked===true,stockSizeConfirmed:payload.stockSizeConfirmed===true,quantity});
        const checkQuantity=(quantity,retail)=>{if(hasQuantity&&(!retail||payload.quantity!==quantity))fail('UTILITY_PRINT_QUANTITY_CHANGED','This print request must keep the preview’s original number of stickers. Make a new preview to change the quantity.',409);};
        const previous=attempts.get(key);if(previous){checkQuantity(previous.quantity,previous.retail);if(previous.fingerprint!==fingerprintFor(previous.quantity))fail('UTILITY_PRINT_REQUEST_CHANGED','This print request already saved different details. Check the printer before creating another copy.',409);const result=await previous.promise;authorizePrintNow(session);return send(res,200,result);}
        const value=getDraft(payload.previewId,'label',session);if(value.printAttempt)fail('UTILITY_LABEL_ALREADY_USED','This preview already started a print. Check the printer and create a new preview only when another copy is needed.',409);
        const quantity=value.retailSource?value.label.quantity:1;checkQuantity(quantity,!!value.retailSource);const fingerprint=fingerprintFor(quantity);
        if(payload.confirmed!==true)fail('UTILITY_PRINT_CONFIRMATION','Choose Print one label to confirm this one copy.');
        if(value.retailSource&&payload.stockSizeConfirmed!==true)fail('UTILITY_RETAIL_STOCK_CONFIRMATION',`Load ${value.label.widthInches} × ${value.label.heightInches} inch labels in this register’s Zebra, then confirm the loaded sticker size. Nothing was printed.`);
        assertPrintCurrent(value,session);const state=printerState();if(state.held)fail('PURCHASE_ON_HOLD','Finish or resolve the current shipping purchase before printing a handling label.',409);
        if(!state.printReady)fail('PRINTER_SETUP_REQUIRED','A manager must configure and physically test the 4 × 6 Zebra ZD421 before direct printing.',409);
        if(value.printFingerprint!==printFingerprint())fail('UTILITY_PRINTER_CHANGED','The printer settings changed. Preview this label again.',409);
        if(reviewNeeded.has(sessionKey(session))&&payload.printerChecked!==true)fail('UTILITY_PRINT_QUEUE_CHECK_REQUIRED','Check the Windows queue and physical printer before requesting another handling label.',409);
        const config=settings(),installed=(await printer.listPrinters()).find(item=>item.name===config.printerName);if(!installed||installed.model!=='ZD421'||!installed.isZebra||!/\bZPL\b/i.test(installed.driverName)||installed.dpi!==config.dpi)fail('PRINTER_NOT_READY','The configured Zebra queue or resolution no longer matches. Ask a manager to check the printer.',409);
        const afterInventory=attempts.get(key);if(afterInventory){if(afterInventory.fingerprint!==fingerprint)fail('UTILITY_PRINT_REQUEST_CHANGED','This print request already used different details.',409);const result=await afterInventory.promise;authorizePrintNow(session);return send(res,200,result);}
        if(value.printAttempt)fail('UTILITY_LABEL_ALREADY_USED','This preview already started a print. Check the queue before another copy.',409);
        assertPrintCurrent(value,session);
        // The preview is consumed before invoking the spooler. No automatic print retry.
        value.printAttempt=key;value.printing=true;
        const operation=(async()=>{try{const result=await printer.printZpl({printerName:config.printerName,dataBase64:value.label.zplBase64,documentName:value.retailSource?`ShipSimple retail stickers (${quantity})`:'ShipSimple handling label'},{expectedDpi:value.label.dpi,...(value.retailSource?{retailQuantity:quantity}:{}),operation:{sourceKind:'utility',sourceId:value.id,attemptId:utilityId(payload.requestId),sequenceNumber:1,requestId:utilityId(payload.requestId)},assertCurrent:()=>assertPrintCurrent(value,session)});if(result?.status!=='queued'||!Number.isSafeInteger(result.windowsJobId)||result.windowsJobId<=0)throw Object.assign(new Error('Unconfirmed spool response'),{needsManualCheck:true});reviewNeeded.delete(sessionKey(session));return {status:'queued',windowsJobId:result.windowsJobId,...(value.retailSource?{quantity}:{}),requiresQueueCheck:false,message:value.retailSource?`${quantity} retail sticker${quantity===1?'':'s'} sent to this register’s Windows queue. Check the stickers and scan the barcode. Load 4 × 6 labels again before shipping.`:'One handling label was sent to the Windows queue. Check the physical label. No postage was purchased.'};}catch(error){const uncertain=error?.needsManualCheck!==false;reviewNeeded.add(sessionKey(session));return {status:uncertain?'unknown':'failed',windowsJobId:error?.windowsJobId||null,...(value.retailSource?{quantity}:{}),requiresQueueCheck:true,message:uncertain?(value.retailSource&&quantity>1?`Some or all of this ${quantity}-sticker batch may have printed. Check the physical stickers and Windows queue before requesting a new batch. Nothing will retry automatically.`:'The print result is uncertain. Check the Windows queue and printer before making another copy. Nothing will retry automatically.'):'The label could not be queued. Check the printer before requesting another copy.'};}finally{value.printing=false;}})();
        attempts.set(key,{fingerprint,promise:operation,quantity,retail:!!value.retailSource});const result=await operation;authorizePrintNow(session);return send(res,200,result);
      }
      if(route==='/api/counter-utilities/catalog/preview'){
        assertCatalogOwnerNow(security,session);const catalog=(await register()).catalog({manager:true}),result=previewCatalogCsv(payload.csvText,catalog),value=draft('catalog',session,{result});assertCatalogOwnerNow(security,session);
        return send(res,200,{previewId:value.id,...publicImport(result),expiresAt:value.expiresAt});
      }
      if(route==='/api/counter-utilities/catalog/import'){
        assertCatalogOwnerNow(security,session);if(payload.confirmed!==true)fail('CATALOG_IMPORT_CONFIRMATION','Review the changes and confirm before saving the catalog.');
        const value=getDraft(payload.previewId,'catalog',session),requestId=utilityId(payload.requestId),result=value.result;if(value.saved){if(value.requestId!==requestId)fail('CATALOG_IMPORT_ALREADY_SAVED','This preview was already saved. Export or preview again before more changes.',409);return send(res,200,value.saved);}
        if(!result.canSave||result.errors.length)fail('CATALOG_IMPORT_INVALID','Fix every CSV error and preview again before saving.');
        if(payload.expectedRevision!==result.baseRevision)fail('CATALOG_CHANGED','The preview revision changed. Preview the CSV again.',409);
        const service=await register(),current=service.catalog({manager:true});if(catalogFingerprint(current)!==result.catalogFingerprint)fail('CATALOG_CHANGED','Catalog prices or stock changed after this preview. Preview the file again so current stock is preserved.',409);
        const catalog=await service.saveCatalog({requestId,expectedRevision:result.baseRevision,expectedCatalogFingerprint:result.catalogFingerprint,items:result.items,stockChangeSource:'import',stockReason:payload.stockReason||'Inventory import'},{catalogActorNow:()=>session.inventoryActor||session.counterActor,catalogAuthorizationCheckNow:()=>{assertCatalogOwnerNow(security,session);if(getDraft(value.id,'catalog',session)!==value)fail('UTILITY_PREVIEW_EXPIRED','This preview changed. Preview the CSV again before saving.',409);}});assertCatalogOwnerNow(security,session);value.requestId=requestId;value.saved={catalog,addCount:result.addCount,updateCount:result.updateCount,preservedCount:result.preservedCount};return send(res,200,value.saved);
      }
      fail('UTILITY_ROUTE_NOT_FOUND','This counter tool was not found.',404);
    }catch(error){if(error instanceof CounterUtilitiesError)return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
  }};
}
