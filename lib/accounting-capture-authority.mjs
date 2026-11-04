import {currentContinuityOperation} from './continuity-context.mjs';
import {accountingFail} from './accounting-export-format.mjs';
const changed=()=>accountingFail('ACCOUNTING_AUTHORITY_CHANGED','The shared store connection changed during this export. Reopen the preview on the current store.',409);
/** Captures the existing coordinated read operation; it does not acquire or
 * renew a lease, write a marker or start an external action. */
export function captureAccountingAuthority(){
 const original=currentContinuityOperation(),operation=original?.operation,controller=original?.controller;
 if(!original)return Object.freeze({binding:Object.freeze({mode:'standalone'}),check(){if(currentContinuityOperation()!==null)changed();return true;}});
 if(!operation?.open||typeof operation.assertWritable!=='function'||typeof controller?.nodeId!=='string'||typeof controller?.clusterId!=='string')changed();
 const permit=operation.assertWritable();if(!permit||permit.then||typeof permit.id!=='string'||!Number.isSafeInteger(permit.term)||permit.term<1){permit?.catch?.(()=>{});changed();}const requestId=operation.requestId,binding=Object.freeze({mode:'continuity',clusterId:controller.clusterId,nodeId:controller.nodeId,term:permit.term,leaseId:permit.id});
 return Object.freeze({binding,check(){const current=currentContinuityOperation();if(current!==original||current?.operation!==operation||current?.controller!==controller||!operation.open||operation.requestId!==requestId||controller.clusterId!==binding.clusterId||controller.nodeId!==binding.nodeId)changed();const latest=operation.assertWritable();if(!latest||latest.then||latest.id!==binding.leaseId||latest.term!==binding.term){latest?.catch?.(()=>{});changed();}return true;}});
}
