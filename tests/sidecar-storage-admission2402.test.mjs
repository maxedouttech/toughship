// SOURCE-ONLY definitions until root reviews the combined safety group.
// No persistent constructor is ever given an admitted native target here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';
import {createCarrierBillingStore} from '../lib/carrier-billing-store.mjs';
import {createCarrierCloseoutStore} from '../lib/carrier-closeout-store.mjs';
import {createCommissioningStore} from '../lib/commissioning-store.mjs';
import {createContinuityStore} from '../lib/continuity-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createImportedLabelsStore} from '../lib/imported-labels-store.mjs';
import {createInventoryPurchasingStore} from '../lib/inventory-purchasing-store.mjs';
import {createLabelDesignerStore} from '../lib/label-designer-store.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailboxFormsStore} from '../lib/mailbox-forms-store.mjs';
import {createNotificationsStore} from '../lib/notifications-store.mjs';
import {createOperationsStore} from '../lib/operations.mjs';
import {createPackageShelfLabelsStore} from '../lib/package-shelf-labels-store.mjs';
import {createRecordHistoryStore} from '../lib/record-history-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRetailTagBatchStore} from '../lib/retail-tag-batches-store.mjs';
import {createReturnChargesStore} from '../lib/return-charges-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStocktakeStore} from '../lib/stocktake-store.mjs';
import {createWorkDraftsStore} from '../lib/work-drafts-store.mjs';
import {createClusterUpdateJournal} from '../lib/cluster-update-journal.mjs';
import {createContinuityReplica} from '../lib/continuity-replica.mjs';
import {createCapacityObservationsStore} from '../lib/capacity-observations.mjs';
import {createRecoveryEvidenceStore} from '../lib/recovery-evidence.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {createContinuityCapacityReader} from '../lib/continuity-capacity.mjs';
import {readContinuityBootstrap} from '../lib/continuity-runtime.mjs';
import {openManagedHostStore,prepareManagedHost} from '../windows/managed-host-store.mjs';
import {runManagedHost} from '../windows/managed-host-run.mjs';
import {createDirectoryUpdateNode} from '../windows/cluster-update-node.mjs';

const unusedCipher=Object.freeze({id:'SYNTHETIC-MEMORY-ADMISSION-ONLY',encrypt(){throw Error('Memory admission must not encrypt a persistent record');},decrypt(){throw Error('Memory admission must not read a persistent record');}});
const mixed=[
 ['carrier bills',createCarrierBillingStore],['carrier closeouts',createCarrierCloseoutStore],
 ['store trial evidence',createCommissioningStore],['continuity metadata',createContinuityStore,()=>({initialData:{synthetic:true}})],
 ['customer accounts',createCustomerAccountsStore],['imported labels',createImportedLabelsStore],
 ['stock orders',createInventoryPurchasingStore],['custom labels',createLabelDesignerStore],
 ['mail extras',createMailServicesExtrasStore],['mail custody',createMailServicesStore],
 ['mailbox forms',createMailboxFormsStore],['notifications',createNotificationsStore],
 ['counter operations',createOperationsStore],['shelf labels',createPackageShelfLabelsStore],
 ['earlier history',createRecordHistoryStore],['register journal',createRegisterStore],
 ['retail tag batches',createRetailTagBatchStore],['return charges',createReturnChargesStore],
 ['employees',createStaffStore],['station print queue',createStationPrintStore],
 ['stock counts',createStocktakeStore],['unfinished typing',createWorkDraftsStore],
 ['update journal',createClusterUpdateJournal],
 ['continuity replica',createContinuityReplica,()=>({clusterId:randomUUID(),nodeId:randomUUID(),privateKey:'SYNTHETIC-NOT-USED',witnessPublicKey:'SYNTHETIC-NOT-USED'})]
];
const native=[
 ['capacity observations',createCapacityObservationsStore],['recovery evidence',createRecoveryEvidenceStore],
 ['continuity source',createContinuitySource],['continuity capacity reader',createContinuityCapacityReader],
 ['continuity bootstrap',readContinuityBootstrap],['managed host metadata',openManagedHostStore],
 ['managed host preparation',prepareManagedHost],['managed host lock',runManagedHost],
 ['update node journal',createDirectoryUpdateNode,'metadataDirectory']
];

function heavyOptions(values){let touched=0;const options={...values};for(const key of ['cipher','restrictPermissions','initialData','writeAtomic','identityNow','now'])Object.defineProperty(options,key,{enumerable:true,get(){touched++;throw Error('Admission must refuse before reading '+key);}});return {options,touches:()=>touched};}
async function rejectsBeforeHeavy(factory,values,code,label){const sample=heavyOptions(values);await assert.rejects(async()=>factory(sample.options),{code},label);assert.equal(sample.touches(),0,label+' must keep cipher/native option getters untouched');}

for(const [name,factory]of mixed){
 test(name+': missing, invalid and outside native targets refuse before cipher/native option getters',async()=>{for(const directory of [undefined,null,'',' ',42,false,{}])await rejectsBeforeHeavy(factory,{directory},'STORAGE_DIRECTORY_REQUIRED',name+' invalid directory');await rejectsBeforeHeavy(factory,{directory:requireTestStorageScope().root+'-sidecar-unowned'},'TEST_STORAGE_OUTSIDE_ROOT',name+' outside directory');});
 test(name+': invalid memory types refuse before directory and native options',async()=>{for(const memory of [undefined,null,0,1,'true',{},[]]){const sample=heavyOptions({memory});let directoryTouches=0;Object.defineProperty(sample.options,'directory',{get(){directoryTouches++;throw Error('Invalid memory must not read directory');}});await assert.rejects(async()=>factory(sample.options),{code:'STORAGE_OPTIONS_INVALID'});assert.equal(directoryTouches,0);assert.equal(sample.touches(),0);}});
}
for(const [name,factory,seed=()=>({})]of mixed){
 test(name+': real memory ignores own and inherited directory getters',async()=>{for(const inherited of [false,true]){let touched=0;const holder={get directory(){touched++;throw Error('Memory mode must ignore directory');}},options=inherited?Object.create(holder):{};if(!inherited)Object.defineProperty(options,'directory',{get:()=>holder.directory,enumerable:true});Object.assign(options,seed(),{memory:true,cipher:unusedCipher});const storage=await factory(options);assert.ok(storage&&typeof storage==='object',name+' must return its actual memory store');assert.equal(touched,0,name+' must not evaluate ignored directory');}});
}
for(const [name,factory,field='directory']of native){
 test(name+': missing, invalid and outside native targets refuse before cipher/native option getters',async()=>{for(const value of [undefined,null,'',' ',42,false,{}])await rejectsBeforeHeavy(factory,{[field]:value},'STORAGE_DIRECTORY_REQUIRED',name+' invalid directory');await rejectsBeforeHeavy(factory,{[field]:requireTestStorageScope().root+'-sidecar-unowned'},'TEST_STORAGE_OUTSIDE_ROOT',name+' outside directory');});
 test(name+': every unsupported memory property refuses before directory and native options',async()=>{for(const memory of [true,false,undefined,null,0,'true']){const sample=heavyOptions({memory});let directoryTouches=0;Object.defineProperty(sample.options,field,{get(){directoryTouches++;throw Error('Unsupported memory must refuse first');}});await assert.rejects(async()=>factory(sample.options),{code:'STORAGE_MEMORY_UNSUPPORTED'});assert.equal(directoryTouches,0);assert.equal(sample.touches(),0);}const sample=heavyOptions({});Object.defineProperty(sample.options,'memory',{get(){throw Error('Unsupported memory getter must not run');}});await assert.rejects(async()=>factory(sample.options),{code:'STORAGE_MEMORY_UNSUPPORTED'});assert.equal(sample.touches(),0);});
}
