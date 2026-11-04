// UNUSED source adapter. No writer, migration, API, retention or replay authority.
import {createHash} from 'node:crypto';
import {resolveCapturedRegisterPrefix} from './register-store.mjs';
import {REGISTER_MAPS,RegisterError,MAX_REGISTER_EVENT_BYTES} from './register.mjs';
import {openFinancialIndexPreview} from './financial-index-preview.mjs';
const size=value=>Buffer.byteLength(JSON.stringify(value)),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const changed=()=>fail('REGISTER_INDEX_LOGICAL_INCOMPLETE','The derived pointers do not reproduce the exact captured canonical state. Keep the original store; nothing was activated.',503);

/** expectedDigest must be independently trusted; it is never adopted from preview.
 * The opaque handle can only be minted by the canonical protected register store. */
export async function openFinancialIndexSourcePreview(handle,preview,{expectedDigest}={}){
  const source=resolveCapturedRegisterPrefix(handle);await source.verifyFiles();source.checkCurrent();
  const index=openFinancialIndexPreview(preview,{expectedDigest,head:source.head,sourceGeneration:source.sourceGeneration,readOriginalEvent:source.readOriginalEvent,assertValidatedSourceNow:source.checkCurrent});
  async function original(map,id){
    source.checkCurrent();if(!REGISTER_MAPS.includes(map)||typeof id!=='string')fail('REGISTER_INDEX_LOOKUP','Choose an original financial record.',400);
    const expected=source.canonicalRow(map,id),value=await index.get(map,id);source.checkCurrent();
    if(expected===null){if(value!==null)changed();return null;}
    if(!value||size(value)!==expected.bytes||hash(value)!==expected.sha256)changed();return value;
  }
  // The separately validated canonical state is the oracle for normalized row
  // bytes, original key order, map absence and complete JSON framing. No clone.
  let expectedRecords=0,checkedRecords=0;
  for(const map of REGISTER_MAPS){
    source.checkCurrent();if(index.has(map)!==source.has(map))changed();
    const canonical=source.canonicalRows(map);let next=canonical.next();
    try{for(const page of index.idPages(map,{pageSize:100}))for(const id of page){if(next.done||next.value.id!==id)changed();const locator=index.originalLocator(map,id);if(!locator||locator.bodyBytes!==next.value.bytes)changed();expectedRecords++;next=canonical.next();}if(!next.done)changed();}finally{canonical.return?.();}
  }
  // One original-event pass verifies all latest bodies. Re-reading an archived
  // block once per current row would be quadratic; keep only the existing one-block walk.
  for await(const event of source.events())for(const [map,changes]of Object.entries(event.patch))if(REGISTER_MAPS.includes(map))for(const [id,value]of Object.entries(changes)){
    const locator=index.originalLocator(map,id);if(!locator)changed();if(locator.latestSequence!==event.sequence)continue;
    const expected=source.canonicalRow(map,id);if(!expected||size(value)!==expected.bytes||hash(value)!==expected.sha256)changed();checkedRecords++;
  }
  if(checkedRecords!==expectedRecords)changed();source.checkCurrent();
  async function* scan(map,options={}){
    const {pageSize=100,pageBytes=MAX_REGISTER_EVENT_BYTES,predicate,where,order='original'}=options;
    if(Object.keys(options).some(key=>!['pageSize','pageBytes','predicate','where','order'].includes(key))||predicate!==undefined&&typeof predicate!=='function'||where!==undefined&&(!where||typeof where!=='object'||Array.isArray(where)||Object.keys(where).length!==1||!['saleId','shiftId','itemId','requestId'].includes(Object.keys(where)[0])||typeof Object.values(where)[0]!=='string'||!UUID.test(Object.values(where)[0])))fail('REGISTER_INDEX_PAGE','Use a supported original record filter.',400);
    if(order!=='original')fail('REGISTER_INDEX_ORDER_UNAVAILABLE','This unused source has no verified ordered relation index.',503);
    const relation=where?{key:Object.keys(where)[0],value:Object.values(where)[0]}:null;
    if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>500||!Number.isSafeInteger(pageBytes)||pageBytes<2||pageBytes>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_INDEX_PAGE','Use a supported bounded original record page.',400);
    let rows=[],bytes=2;try{
      for(const ids of index.idPages(map,{pageSize}))for(const id of ids){const row=await original(map,id);if(relation&&row[relation.key]!==relation.value)continue;if(predicate){const selected=predicate(structuredClone(row));source.checkCurrent();if(selected?.then){selected.catch?.(()=>{});fail('REGISTER_INDEX_PAGE','An original record filter must finish synchronously.',400);}if(!selected)continue;}const length=size(row);if(length+2>pageBytes)fail('REGISTER_INDEX_PAGE_BUDGET','One original record exceeds this page size. Nothing was truncated.',413);if(rows.length&&(rows.length===pageSize||bytes+length+1>pageBytes)){source.checkCurrent();yield rows;source.checkCurrent();rows=[];bytes=2;}rows.push(row);bytes+=length+(rows.length>1?1:0);}
      if(rows.length){source.checkCurrent();yield rows;source.checkCurrent();}await source.verifyFiles();
    }finally{source.checkCurrent();}
  }
  return Object.freeze({protocol:1,previewOnly:true,canActivate:false,absenceAuthorizesReplay:false,head:source.head,sourceGeneration:source.sourceGeneration,
    get:original,scan,has:map=>{source.checkCurrent();return index.has(map);},working:source.working,checkAccess:source.checkCurrent,checkCurrent:source.checkCurrent,
    logicalStateBytes(){source.checkCurrent();return source.logical.bytes;},
    logicalStateProof(){source.checkCurrent();return Object.freeze({complete:true,bytes:source.logical.bytes,sha256:source.logical.sha256,basis:'captured-canonical-v3-json'});},
    requestMembership:index.requestMembership,resolveMembership:index.resolveMembership,
  });
}
