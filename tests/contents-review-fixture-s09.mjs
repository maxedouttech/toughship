import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createCarrierCapabilitiesStore} from '../lib/carrier-capabilities-store.mjs';
import {createCarrierCapabilitiesApi} from '../lib/carrier-capabilities-api.mjs';
import {carrierLocation} from '../lib/carrier-capabilities.mjs';
import {emptyCarrierPrograms} from '../dist/carrier-capability-core.mjs';
import {createContentsReviewsStore} from '../lib/contents-reviews-store.mjs';
import {createContentsReviewsApi} from '../lib/contents-reviews-api.mjs';
import {contentsReviewEntry} from '../lib/contents-reviews-access.mjs';
import {contentsReviewFactsFromDraft} from '../dist/contents-review-core.mjs';
import {withOwnerAuthorization} from '../lib/owner-authorization.mjs';
export const request=value=>({requestId:randomUUID(),...value});
export function reviewFacts(){return contentsReviewFactsFromDraft({version:1,fields:{contents:'Used phone with a lithium battery; exact condition unknown',destinationStreet:'20 SYNTHETIC DESTINATION',destinationCity:'Sacramento',destinationState:'CA',destination:'95814',country:'US'},sender:{name:'SYNTHETIC CASE CUSTOMER',phone:'2095550101',address:{streetLines:['10 SYNTHETIC HOME','APT 2'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'}},recipientContact:{name:'SYNTHETIC RECIPIENT',phone:'2095550102',company:'',email:'recipient@example.test'},packages:[{weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',declaredValue:'100.00'},{weightLb:'5',weightOz:'0',length:'14',width:'10',height:'8',declaredValue:''}],contentsScreening:{version:1,answer:'unsure',categories:[]},customs:{version:1,reason:'GIFT',signer:'SYNTHETIC CUSTOMER',exportStatement:'Original uncertain battery information',invoiceNumber:'SYNTHETIC-ORIGINAL',boxes:[{items:[{description:'Used phone with lithium battery',quantity:'1',unitValue:'100.00',unitWeightOunces:'8',hsCode:'',countryOfManufacture:'US'}]},{items:[{description:'Unknown accessories',quantity:'2',unitValue:'20.00',unitWeightOunces:'4',hsCode:'',countryOfManufacture:'US'}]}]}});}
export async function contentsReviewFixture({storage,directory,cipher,programSource}={}){
 const store=createMemoryStore();await store.update(s=>{s.settings={...s.settings,configured:true,businessName:'SYNTHETIC REVIEW STORE',origin:{streetLines:['1 SYNTHETIC STORE'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles'}};});
 const rawStaff=await createStaffStore({memory:true}),staff=createStaffService(rawStaff),people=[];for(const [name,pin,role]of [['Original','246810','supervisor'],['Replacement','369852','counter']])people.push({...await staff.savePerson({managerUnlocked:true},request({name:'SYNTHETIC '+name,pin,role,active:true})),pin});await staff.configure({managerUnlocked:true},request({expectedRevision:0,enabled:true,autoLockMinutes:0}));
 const session={id:randomUUID(),managerUnlocked:true,managerLeaseId:randomUUID(),managerCredentialEpoch:randomUUID()},security={requireManager(s){if(!s.managerUnlocked)throw Object.assign(Error('Owner access required'),{status:401,code:'OWNER_REQUIRED'});},assertMutation(){},rateLimit(){}};
 await staff.signIn(session,{staffId:people[0].id,pin:people[0].pin});
 storage??=await createContentsReviewsStore({directory,memory:!directory,cipher,restrictPermissions:false});const programs=await createCarrierCapabilitiesStore({memory:true}),programApi=await createCarrierCapabilitiesApi({store,storage:programs}),api=await createContentsReviewsApi({store,storage,getPrograms:async()=>programSource?programSource(programs):programs});
 const access=owner=>contentsReviewEntry({session,security,staffEngineNow:()=>staff,settingsNow:()=>store.read().settings,owner,directory});
 async function call(route='/api/contents-reviews/context',payload,{owner=route.endsWith('/decision')}={}){return withOwnerAuthorization(async()=>{const scope=access(owner);let status,body;await api.handle({method:payload===undefined?'GET':'POST'},{writeHead(v){status=v;},end(v){body=JSON.parse(v);}},new URL('http://synthetic'+route),scope,payload);return {status,body};});}
 async function context(){return (await call()).body;}
 async function create(facts=reviewFacts()){const c=await context(),input=request({expectedRevision:c.revision,locationFingerprint:c.location.fingerprint,profileRevision:c.profile.revision,carrier:'fedex',facts});return {input,result:await call('/api/contents-reviews',input)};}
 async function program(){const location=carrierLocation(store.read().settings),owner={staffId:people[0].id,name:people[0].name},scope={check:()=>owner,owner,location,station:{id:'00000000-0000-4000-8000-000000000001',name:'Synthetic register'}};let result;await programApi.handle({method:'POST'},{writeHead(){},end(v){result=JSON.parse(v);}},new URL('http://synthetic/api/carrier-programs'),scope,request({expectedRevision:programs.read().revision,carrier:'fedex',programs:emptyCarrierPrograms(),portal:null,locationFingerprint:location.fingerprint}));return result;}
 return {store,storage,staff,rawStaff,people,session,security,programs,api,access,call,context,create,program,sign:async index=>staff.signIn(session,{staffId:people[index].id,pin:people[index].pin})};
}
