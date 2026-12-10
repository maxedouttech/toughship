import {randomUUID} from 'node:crypto';
import {calculateQuote} from '../dist/quote-core.mjs';
import {getEasyPostTestLabel,getEasyPostTestRates,validateEasyPostTestKey} from './easypost.mjs';
import {easyPostTestPngToZpl,validateEasyPostTestLabelPng} from './easypost-test-label.mjs';
import * as nativePrinter from './printer.mjs';
import {printerSnapshot,UUID} from './station-print-core.mjs';
import {stationFromSession} from './station-context.mjs';
import {SecurityError} from './security.mjs';
import {labelPreviewArtwork} from './shipping-label-preview.mjs';

export const EASYPOST_TEST_PATH='/api/providers/easypost/test/';
const TTL=15*60*1000;
const MAX_RUNS=32;
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const reject=(status,code,message)=>{throw new SecurityError(status,message,code);};
const expired=()=>reject(409,'EASYPOST_TEST_EXPIRED','This test ended. Enter the Test API Key to start a new sample.');
const busy=()=>reject(409,'EASYPOST_TEST_BUSY','Wait for the current test action to finish.');
const printUnknown=()=>reject(409,'EASYPOST_TEST_PRINT_UNKNOWN','ShipSimple could not confirm the print result. Check the Zebra and its Windows print queue before starting another test.');

export function createEasyPostTestApi({store,security,fetchImpl,printer=nativePrinter,practice,now=Date.now}){
  const runs=new Map();
  let closed=false;

  function forget(run){
    if(runs.get(run.sessionId)===run)runs.delete(run.sessionId);
    clearTimeout(run.timer);
    delete run.apiKey;
    delete run.label;
  }

  function ownerCheck(session){
    if(closed)expired();
    session.ownerCredentialRequestCheckNow({owner:true});
    security.requireManager(session);
    if(practice)reject(409,'EASYPOST_TEST_PRACTICE','Open the installed store workspace to run the EasyPost test.');
    if(store.read().restoreReviewRequired||store.read().maintenanceRestorePending||store.read().rescueReviewRequired)reject(409,'EASYPOST_TEST_RECOVERY_REQUIRED','Finish store recovery before running a shipping test.');
  }

  function sessionBinding(session){
    return [session.managerLeaseId,stationFromSession(session).stationId,session.ownerCredentialStaffNow()?.signInKey];
  }

  function assertRun(run,session){
    ownerCheck(session);
    if(runs.get(session.id)!==run)expired();
    const binding=sessionBinding(session);
    if(run.expiresAt<=now()||run.binding.some((part,index)=>part!==binding[index])){forget(run);expired();}
  }

  function requireRun(id,session){
    const run=runs.get(session.id);
    if(typeof id!=='string'||!UUID.test(id)||run?.id!==id)expired();
    assertRun(run,session);
    return run;
  }

  function selectedPrinter(){
    const base=store.read().shipping||{};
    const config=printer.shippingConfig?.(base)??base;
    return typeof config.printerName==='string'&&config.printerName&&[203,300].includes(config.dpi)&&config.widthInches===4&&config.heightInches===6?{name:config.printerName,dpi:config.dpi}:null;
  }

  async function rates(payload,session){
    const apiKey=validateEasyPostTestKey(payload.apiKey);
    const existing=runs.get(session.id);
    if(existing?.busy&&existing.expiresAt>now())busy();
    if(existing)forget(existing);
    for(const old of runs.values())if(old.expiresAt<=now())forget(old);
    if(runs.size>=MAX_RUNS)reject(429,'EASYPOST_TEST_CAPACITY','Too many sample tests are open. Wait a moment and try again.');
    const run={id:randomUUID(),sessionId:session.id,binding:sessionBinding(session),apiKey,expiresAt:now()+TTL,busy:true};
    run.timer=setTimeout(()=>forget(run),TTL);
    run.timer.unref();
    runs.set(session.id,run);
    try{
      const markupPercent=String(store.read().settings?.markupPercent??'').trim()||'20';
      const sample=await getEasyPostTestRates(apiKey,{fetchImpl,assertCurrent:()=>assertRun(run,session)});
      run.shipmentId=sample.shipmentId;
      run.quotes=new Map();
      for(const rate of sample.rates){
        const price=calculateQuote(rate.baseCents,markupPercent,0);
        if(!price)continue;
        const quote={id:randomUUID(),carrier:rate.carrier,serviceName:rate.serviceName,...price};
        run.quotes.set(quote.id,{rate,quote});
      }
      if(!run.quotes.size){
        forget(run);
        return {runId:null,expiresAt:null,markupPercent,quotes:[],printer:selectedPrinter()};
      }
      return {runId:run.id,expiresAt:run.expiresAt,markupPercent,quotes:[...run.quotes.values()].map(({quote})=>quote),printer:selectedPrinter()};
    }catch(error){forget(run);throw error;}
    finally{run.busy=false;}
  }

  async function label(payload,session){
    const run=requireRun(payload.runId,session),quote=run.quotes?.get(payload.quoteId);
    if(run.busy)busy();
    if(!quote)reject(400,'EASYPOST_TEST_RATE_REQUIRED','Choose one of the displayed sample rates.');
    if(run.labelQuoteId&&run.labelQuoteId!==payload.quoteId)reject(409,'EASYPOST_TEST_QUOTE_CHANGED','This run already requested another test label. Start a new test to choose a different service.');
    if(!run.label){
      run.busy=true;
      const recover=!!run.labelQuoteId;
      run.labelQuoteId=payload.quoteId;
      try{
        const label=await getEasyPostTestLabel(run.apiKey,run.shipmentId,quote.rate,{recover,fetchImpl,assertCurrent:()=>assertRun(run,session)});
        try{validateEasyPostTestLabelPng(label.image,{labelSize:label.labelSize});}catch{reject(409,'EASYPOST_TEST_LABEL_FORMAT','EasyPost returned a label image ShipSimple could not print. Start a new test and choose another service.');}
        run.label=label;
        delete run.apiKey;
      }finally{run.busy=false;}
    }
    return {runId:run.id,status:'ready',printer:selectedPrinter()};
  }

  async function print(payload,session){
    const run=requireRun(payload.runId,session);
    if(payload.confirmed!==true)reject(400,'EASYPOST_TEST_CONFIRM_PRINT','Confirm printing one test label on this register.');
    if(run.busy)busy();
    if(run.printResult)return run.printResult;
    if(run.printAttempt)printUnknown();
    if(!run.label)reject(409,'EASYPOST_TEST_LABEL_REQUIRED','Make the sample label before printing.');
    const selected=selectedPrinter();
    if(!selected)reject(409,'EASYPOST_TEST_PRINTER_REQUIRED','Choose a 4 × 6 Zebra in this register’s printer setup.');
    const assertCurrent=()=>{
      try{
        assertRun(run,session);
        const current=selectedPrinter();
        if(current?.name!==selected.name||current.dpi!==selected.dpi)reject(409,'EASYPOST_TEST_PRINTER_CHANGED','This register’s Zebra changed. Check printer setup and try again.');
        return true;
      }catch(error){error.needsManualCheck=false;throw error;}
    };
    run.busy=true;
    try{
      const list=await printer.listPrinters();
      assertCurrent();
      const expectedPrinter=printerSnapshot(list.find(item=>item.name===selected.name));
      if((!expectedPrinter.labelProtocol||expectedPrinter.labelProtocol==='zpl')&&expectedPrinter.dpi!==selected.dpi)reject(409,'EASYPOST_TEST_PRINTER_CHANGED','The selected printer resolution changed. Check this register’s printer setup.');
      let dataBase64;
      try{dataBase64=easyPostTestPngToZpl(run.label.image,{dpi:selected.dpi,labelSize:run.label.labelSize});}catch{reject(409,'EASYPOST_TEST_LABEL_FORMAT','The sample label could not fit this 4 × 6 label printer. Start a new test and choose another service.');}
      const requestId=randomUUID();
      run.printAttempt=requestId;
      try{
        const result=await printer.printZpl({printerName:selected.name,dataBase64,documentName:'ShipSimple EasyPost TEST ONLY - NOT POSTAGE'},{expectedDpi:selected.dpi,expectedPrinter,...(expectedPrinter.labelProtocol?{labelProtocol:expectedPrinter.labelProtocol}:{}),operation:{sourceKind:'test',sourceId:run.id,attemptId:requestId,sequenceNumber:1,requestId},assertCurrent});
        if(result?.status!=='queued'||!Number.isSafeInteger(result.windowsJobId)||result.windowsJobId<=0)printUnknown();
        run.printResult={status:'queued',windowsJobId:result.windowsJobId};
      }catch(error){
        if(error.needsManualCheck===false){delete run.printAttempt;throw error;}
        printUnknown();
      }
      assertRun(run,session);
      return run.printResult;
    }finally{run.busy=false;}
  }

  async function handle(req,res,url,session,payload={}){
    ownerCheck(session);
    const action=url.pathname.slice(EASYPOST_TEST_PATH.length);
    if(url.search)reject(400,'EASYPOST_TEST_ROUTE','Open the shipping test again.');
    if(req.method==='GET'&&action==='status')return send(res,200,{printer:selectedPrinter()});
    const preview=/^preview\/([a-f0-9-]{36})$/.exec(action);
    if(req.method==='GET'&&preview){
      const run=requireRun(preview[1],session);
      if(!run.label)reject(409,'EASYPOST_TEST_LABEL_REQUIRED','Create a test label first.');
      const original=run.label;
      const rendered=await labelPreviewArtwork({format:'PNG',dataBase64:original.image.toString('base64')});
      assertRun(run,session);
      if(run.label!==original)expired();
      return send(res,200,{sequence:1,count:1,kind:rendered.image?'test':'details',...rendered});
    }
    const fields={rates:['apiKey'],label:['runId','quoteId'],print:['runId','confirmed'],run:['runId']};
    if(!Object.hasOwn(fields,action)||req.method!==(action==='run'?'DELETE':'POST'))return send(res,404,{code:'EASYPOST_TEST_ROUTE',error:'This shipping test action was not found.'});
    if(Object.keys(payload).some(key=>!fields[action].includes(key)))reject(400,'EASYPOST_TEST_INPUT','Use only the sample shipping details in Test mode.');
    security.rateLimit(session,`easypost-test-${action}`,{limit:8,windowMs:60000});
    if(action==='run'){
      const run=runs.get(session.id);
      if(run?.id===payload.runId)forget(run);
      return send(res,200,{ended:true});
    }
    return send(res,200,await ({rates,label,print}[action])(payload,session));
  }

  return {handle,forgetSession(session){const run=runs.get(session.id);if(run)forget(run);},close(){closed=true;for(const run of runs.values())forget(run);}};
}
