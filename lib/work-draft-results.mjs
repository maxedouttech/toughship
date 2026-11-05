import {pickupBundleDraftMatchesReceipt} from '../dist/mail-pickup-bundle-core.mjs';
import {pickupDraftMatchesReceipt} from './pickup-scan.mjs';
import {readIdentifierReceipt,readCatalogImportReceipt} from './financial-proofs.mjs';
import {identifierImportContent} from '../dist/identifier-import-core.mjs';
import {createHash} from 'node:crypto';
import {decodeCustomerCsv,importDigest} from './customer-import-format.mjs';
import {shipmentDraftMatchesSavedJob} from '../dist/shipment-draft-core.mjs';
import {inventoryImportSourceContent} from '../dist/import-draft-core.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Load original business sources before the serialized draft mutation. The
 * returned proof stays synchronous so authorization can be checked again at
 * the final protected-file commit, including after a continuity lock waits. */
export async function prepareWorkDraftResultProof({result,getRegister,getAccounts,getShipments,getMail,getOperations,store}={}){
 if(!result||!uuid.test(result.id||''))return ()=>false;
 if(result.kind==='mail_pickup'){const engine=await getMail(),original=engine.snapshot().pickupBundles?.find(row=>row.id===result.id);return ({kind,id,draftId,data})=>kind==='mail_pickup'&&id===result.id&&original?.draftId===draftId&&pickupBundleDraftMatchesReceipt(data,original)&&engine.snapshot().pickupBundles?.some(row=>row.id===id&&hash(row)===hash(original));}
 if(result.kind==='carrier_pickup'){const engine=await getOperations(),original=engine.read().pickups?.find(row=>row.id===result.id);return ({kind,id,draftId,data})=>kind==='carrier_pickup'&&id===result.id&&original?.draftId===draftId&&pickupDraftMatchesReceipt(data,original)&&engine.read().pickups?.some(row=>row.id===id&&hash(row)===hash(original));}
 if(result.kind==='identifier_import'){const engine=await getRegister(),receipt=await readIdentifierReceipt(engine,{requestId:result.id});return ({kind,id,draftId,data})=>{if(kind!==result.kind||id!==result.id||data?.pendingCommit?.requestId!==id)return false;const content=hash(identifierImportContent(data));return !!receipt&&receipt.source?.draftId===draftId&&receipt.source.reviewFingerprint===content&&data.pendingCommit.contentFingerprint===content&&receipt.source.originalFingerprint===createHash('sha256').update(data.csv).digest('hex');};}
 if(result.kind==='inventory_import'){
  const engine=await getRegister(),receipt=await readCatalogImportReceipt(engine,{requestId:result.id});
  return ({kind,id,data})=>{
   if(kind!==result.kind||id!==result.id||data?.pendingCommit?.requestId!==id)return false;
   if(data.editor){const row=data.sourceRows?.find(row=>row.line===data.editor.line&&!row.removed);if(!row||Object.entries(data.editor.fields).some(([key,value])=>String(row.fields[key]??'')!==value))return false;}
   return !!receipt&&receipt.contentFingerprint===data.pendingCommit.contentFingerprint&&receipt.contentFingerprint===hash(inventoryImportSourceContent(data.sourceRows));
  };
 }
 if(result.kind==='customer_import'){
  const accounts=await getAccounts();
  return ({kind,id,data})=>{
   if(kind!==result.kind||id!==result.id||data?.pendingCommit?.requestId!==id||data.pendingCommit.target!==data.target)return false;
   const receipts=data.target==='accounts'?accounts.read().imports:store.read().customerImportReceipts;
   const receipt=receipts?.find(row=>row.requestId===id&&row.target===data.target);if(!receipt)return false;
   const fingerprint=importDigest({target:data.target,hash:decodeCustomerCsv(data.csvBase64).contentHash});
   return receipt.contentFingerprint===fingerprint&&(!data.pendingCommit.contentFingerprint||data.pendingCommit.contentFingerprint===fingerprint);
  };
 }
 if(result.kind==='shipment'){
  const engine=await getShipments(),proof=await engine.getDraftCompletionGuard(result.id);
  return ({kind,id,data})=>kind===result.kind&&id===result.id&&proof.assertCurrent()===true&&shipmentDraftMatchesSavedJob(data,proof.record);
 }
 return ()=>false;
}
