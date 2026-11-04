import path from 'node:path';
import {createHash} from 'node:crypto';
import {listPrinters,printZpl} from './printer.mjs';
import {createImportedLabelsStore} from './imported-labels-store.mjs';
import {ImportedLabelsError,normalizeImportedLabel,importedLabelFingerprint,importedLabelId,importedLabelZpl,publicImportedLabel,MAX_IMPORTED_LABEL_FILE_BYTES,MAX_IMPORTED_LABEL_PAGES} from './imported-labels.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const fail=(code,message,status=400)=>{throw new ImportedLabelsError(code,message,status);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function createImportedLabelsApi({store,security,importedLabelsStore,memory=false,cipher,restrictPermissions=true,printer={listPrinters,printZpl},now=Date.now}={}){
  let pending,active=null;const operations=new Map();
  const getStore=()=>pending??=importedLabelsStore?Promise.resolve(importedLabelsStore):createImportedLabelsStore({directory:store.directory?path.join(store.directory,'imported-labels'):undefined,memory,cipher,restrictPermissions});
  const config=()=>printer.shippingConfig?.(store.read().shipping||{})??(store.read().shipping||{});
  const stamp=()=>new Date(now()).toISOString();
  const actor=session=>String(session?.counterActor?.authenticated?session.counterActor.name:session?.managerUnlocked?'Owner':'Counter staff').slice(0,80);
  const printerState=()=>{const s=config(),data=store.read();return {name:s.printerName||'',dpi:[203,300].includes(s.dpi)?s.dpi:203,ready:!!s.printerName&&!!s.verifiedAt&&[203,300].includes(s.dpi)&&s.widthInches===4&&s.heightInches===6&&!data.shippingHold&&!data.restoreReviewRequired&&!data.maintenanceRestorePending,held:!!data.shippingHold,restoreReviewRequired:!!data.restoreReviewRequired||!!data.maintenanceRestorePending};};
  const printerFingerprint=()=>hash(config());
  const authorizeNow=session=>{if(typeof session?.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('counter');if(proof&&typeof proof.then==='function'){Promise.resolve(proof).catch(()=>{});fail('IMPORTED_LABEL_ACCESS_REQUIRED','Sign in again before printing a saved label.',401);}if(proof?.kind!=='disabled'&&proof?.authenticated!==true)fail('IMPORTED_LABEL_ACCESS_REQUIRED','Sign in again before printing a saved label.',401);session.counterActor=proof;}else if(typeof session?.counterPermissionCheck==='function')fail('IMPORTED_LABEL_ACCESS_REQUIRED','The current staff check is unavailable. Sign in again.',401);};
  async function checkPrinter(expected){const s=config(),p=(await printer.listPrinters()).find(item=>item.name===s.printerName);if(!p||!p.isZebra||p.model!=='ZD421'||! /\bZPL\b/i.test(p.driverName)||p.dpi!==s.dpi||expected!==printerFingerprint()||!printerState().ready)fail('IMPORTED_LABEL_PRINTER_CHANGED','The Zebra setup changed or is not ready. Ask a manager to check the 4 × 6 printer.',409);return s;}
  async function print(id,payload,session){
    const records=await getStore(),requestId=importedLabelId(payload.requestId),inputFingerprint=hash({id,confirmed:payload.confirmed===true,printerChecked:payload.printerChecked===true,reprint:payload.reprint===true}),key=id+':'+requestId;
    const running=operations.get(key);if(running){if(running.fingerprint!==inputFingerprint)fail('IMPORTED_LABEL_REQUEST_CHANGED','This print request already used different details.',409);const result=await running.promise;authorizeNow(session);return result;}
    const existing=records.get(id).attempts.find(item=>item.id===requestId);
    if(existing){if(existing.fingerprint!==inputFingerprint)fail('IMPORTED_LABEL_REQUEST_CHANGED','This print request already used different details. Check the printer before making another copy.',409);authorizeNow(session);return publicImportedLabel(records.get(id),{active:active===id,includePages:true});}
    if(payload.confirmed!==true)fail('IMPORTED_LABEL_PRINT_CONFIRMATION','Review the label and choose Print on Zebra to print one copy.');
    if(active)fail('IMPORTED_LABEL_PRINT_BUSY','Another imported label is being sent to Windows. Wait for its result.',409);
    const record=records.get(id),state=printerState();if(!state.ready)fail('IMPORTED_LABEL_PRINTER_REQUIRED',state.restoreReviewRequired?'A manager must review restored records before printing.':'A manager must configure and physically test the 4 × 6 Zebra before printing.',409);
    if(record.dpi!==state.dpi)fail('IMPORTED_LABEL_DPI_CHANGED','This saved label was prepared for another printer resolution. Import the original file again for the current Zebra.',409);
    if(record.attempts.length&&(payload.reprint!==true||payload.printerChecked!==true))fail('IMPORTED_LABEL_QUEUE_CHECK_REQUIRED','Check the Windows queue and the physical printer, then confirm that another copy is needed.',409);
    if(record.attempts.length>=64)fail('IMPORTED_LABEL_ATTEMPT_LIMIT','This label has reached its saved-copy limit. Ask the setup person to review it.',409);
    const expected=printerFingerprint();active=id;
    const operation=(async()=>{
      let began=false,attempt;
      try{
        const c=await checkPrinter(expected);if(typeof session?.counterPermissionCheck==='function')await session.counterPermissionCheck('counter');authorizeNow(session);
        if(!printerState().ready||expected!==printerFingerprint())fail('IMPORTED_LABEL_PRINTER_CHANGED','Printer or shipping status changed. Check the current shipment and try again.',409);
        attempt={id:requestId,fingerprint:inputFingerprint,startedAt:stamp(),actorName:actor(session),printerName:c.printerName,dpi:c.dpi,reprint:record.attempts.length>0,status:'printing',pages:record.pages.map(page=>({sequenceNumber:page.sequenceNumber,status:'pending',windowsJobId:null}))};
        await records.update(id,next=>{authorizeNow(session);if(!printerState().ready||expected!==printerFingerprint())fail('IMPORTED_LABEL_PRINTER_CHANGED','Printer or shipping status changed. Check the current shipment and try again.',409);if(next.attempts.length!==record.attempts.length)fail('IMPORTED_LABEL_REQUEST_CHANGED','Saved print history changed. Check it before another copy.',409);next.attempts.push(structuredClone(attempt));next.updatedAt=stamp();},{authorizeNow:()=>authorizeNow(session)});began=true;
        for(const page of record.pages){
          const progress=attempt.pages[page.sequenceNumber-1];progress.status='printing';await records.update(id,next=>{next.attempts[next.attempts.length-1]=attempt;next.updatedAt=stamp();},{authorizeNow:()=>authorizeNow(session)});
          // The durable "printing" marker precedes every spooler call. No retry
          // is automatic, including interruption between spool and saved result.
          const assertCurrent=()=>{try{authorizeNow(session);if(!printerState().ready||expected!==printerFingerprint()||config().dpi!==record.dpi)fail('IMPORTED_LABEL_PRINTER_CHANGED','Printer, shipping hold or recovery status changed. Check the saved label before printing.',409);const current=records.get(id),saved=current.attempts.at(-1);if(active!==id||current.fingerprint!==record.fingerprint||current.originalSha256!==record.originalSha256||current.dpi!==record.dpi||saved?.id!==requestId||saved.fingerprint!==inputFingerprint||saved.status!=='printing'||saved.pages[page.sequenceNumber-1]?.status!=='printing'||current.attempts.length!==record.attempts.length+1)fail('IMPORTED_LABEL_REQUEST_CHANGED','The saved original or print attempt changed. Check its history before another copy.',409);}catch(error){error.needsManualCheck=false;throw error;}};
          assertCurrent();const result=await printer.printZpl({printerName:c.printerName,dataBase64:importedLabelZpl(page,c.dpi),documentName:`ShipSimple imported label ${page.sequenceNumber} of ${record.pages.length}`},{expectedDpi:record.dpi,operation:{sourceKind:'imported',sourceId:id,attemptId:requestId,sequenceNumber:page.sequenceNumber,requestId},assertCurrent});
          if(result?.status!=='queued'||!Number.isSafeInteger(result.windowsJobId)||result.windowsJobId<=0)throw Object.assign(Error('Unconfirmed print'),{needsManualCheck:true});
          progress.status='queued';progress.windowsJobId=result.windowsJobId;await records.update(id,next=>{next.attempts[next.attempts.length-1]=attempt;next.updatedAt=stamp();});
        }
        attempt.status='queued';attempt.finishedAt=stamp();await records.update(id,next=>{next.attempts[next.attempts.length-1]=attempt;next.updatedAt=stamp();});
      }catch(error){
        if(!began)throw error;
        const current=attempt.pages.find(page=>page.status==='printing'),currentUncertain=error?.needsManualCheck!==false,uncertain=currentUncertain||attempt.pages.some(page=>page.status==='queued');
        if(current){current.status=currentUncertain?'unknown':'failed';current.windowsJobId=Number.isSafeInteger(error?.windowsJobId)&&error.windowsJobId>0?error.windowsJobId:null;}
        attempt.status=uncertain?'unknown':'failed';attempt.finishedAt=stamp();
        try{await records.update(id,next=>{next.attempts[next.attempts.length-1]=attempt;next.updatedAt=stamp();});}catch{fail('IMPORTED_LABEL_PRINT_UNCONFIRMED','The print result could not be saved. Check the Windows queue and every physical label before requesting another copy.',503);}
      }finally{active=null;}
      authorizeNow(session);return publicImportedLabel(records.get(id),{includePages:true});
    })();
    operations.set(key,{fingerprint:inputFingerprint,promise:operation});try{return await operation;}finally{operations.delete(key);}
  }
  return {getStore,isBusy:()=>!!active,publicState:()=>({printer:printerState(),maxFileBytes:MAX_IMPORTED_LABEL_FILE_BYTES,maxPages:MAX_IMPORTED_LABEL_PAGES}),async handle(req,res,url,session,payload={}){
    const route=url.pathname;if(!route.startsWith('/api/imported-labels'))return false;
    try{
      authorizeNow(session);
      if(req.method==='GET'&&route==='/api/imported-labels'){
        const records=await getStore();authorizeNow(session);
        return send(res,200,{...this.publicState(),labels:records.list().map(record=>publicImportedLabel(record,{active:active===record.id}))});
      }
      const match=route.match(/^\/api\/imported-labels\/([a-f0-9-]{36})(?:\/(print|original))?$/);
      if(req.method==='GET'&&match){const record=(await getStore()).get(match[1]);authorizeNow(session);if(match[2]==='original')return send(res,200,{filename:record.filename,mime:record.mime,dataBase64:record.originalBase64,sha256:record.originalSha256});if(!match[2])return send(res,200,publicImportedLabel(record,{active:active===record.id,includePages:true}));}
      if(req.method!=='POST')fail('IMPORTED_LABEL_ROUTE_NOT_FOUND','This imported-label action was not found.',404);
      security.assertMutation(req,session);security.rateLimit(session,'imported-labels',{limit:30,windowMs:60000});
      if(store.read().restoreReviewRequired||store.read().maintenanceRestorePending)fail('RESTORE_REVIEW_REQUIRED','A manager must review restored records before importing or printing labels.',409);
      if(route==='/api/imported-labels'){
        const id=importedLabelId(payload.requestId),normalized=normalizeImportedLabel(payload,{dpi:printerState().dpi}),fingerprint=importedLabelFingerprint(normalized),records=await getStore();authorizeNow(session);let existing;
        try{existing=records.get(id);}catch(error){if(error.code!=='IMPORTED_LABEL_NOT_FOUND')throw error;}
        if(existing){if(existing.fingerprint!==fingerprint)fail('IMPORTED_LABEL_REQUEST_CHANGED','This import already saved a different file. Choose the saved label or start a new import.',409);return send(res,200,publicImportedLabel(existing,{active:active===id,includePages:true}));}
        const record={version:1,id,createdAt:stamp(),updatedAt:stamp(),actorName:actor(session),fingerprint,...normalized,attempts:[]};await records.create(record,{authorizeNow:()=>authorizeNow(session)});authorizeNow(session);return send(res,200,publicImportedLabel(record,{includePages:true}));
      }
      if(match?.[2]==='print')return send(res,200,await print(match[1],payload,session));
      fail('IMPORTED_LABEL_ROUTE_NOT_FOUND','This imported-label action was not found.',404);
    }catch(error){if(error instanceof ImportedLabelsError)return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
  }};
}
