import {receiptLogoFromStore} from './receipt-branding.mjs';
export const STORE_ACCENTS=Object.freeze(['default','blue','forest','plum','clay']);
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
export class StoreAppearanceError extends Error{constructor(code,message,status=400){super(message);this.name='StoreAppearanceError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new StoreAppearanceError(code,message,status);};
export function validateStoreAppearance(value){
 if(!plain(value)||Object.keys(value).some(k=>!['version','revision','accent','welcomeMessage'].includes(k))||value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||value.revision>=Number.MAX_SAFE_INTEGER||!STORE_ACCENTS.includes(value.accent)||typeof value.welcomeMessage!=='string'||value.welcomeMessage.length>120||/[\u0000-\u001f\u007f<>]/u.test(value.welcomeMessage)||value.welcomeMessage!==value.welcomeMessage.trim())fail('STORE_LOOK_INVALID','Choose a store color and a short, plain welcome message.');
 return structuredClone(value);
}
export const defaultStoreAppearance=()=>({version:1,revision:0,accent:'default',welcomeMessage:''});
export function publicStoreBranding(data){const appearance=data?.storeAppearance===undefined?defaultStoreAppearance():validateStoreAppearance(data.storeAppearance);return {...appearance,name:typeof data?.settings?.businessName==='string'?data.settings.businessName.trim().slice(0,100):'',logo:receiptLogoFromStore(data)};}
export function createStoreAppearanceApi({store,security}={}){
 const owner=session=>{security.requireManager(session);const proof=session.counterPermissionCheckNow?.('owner');if(proof?.then){proof.catch?.(()=>{});fail('STORE_LOOK_ACCESS','Unlock owner access again before saving.',401);}if(session.counterPermissionCheckNow&&(proof?.kind!=='owner'||proof.authenticated!==true))fail('STORE_LOOK_ACCESS','Unlock owner access again before saving.',401);};
 return {async handle(req,res,url,session,payload){if(url.pathname!=='/api/store-appearance')return false;owner(session);if(req.method==='POST'){if(!plain(payload)||Object.keys(payload).some(k=>!['expectedRevision','accent','welcomeMessage'].includes(k))||!Number.isSafeInteger(payload.expectedRevision))fail('STORE_LOOK_RELOAD','Reopen the store look before saving.');const next=validateStoreAppearance({version:1,revision:payload.expectedRevision+1,accent:payload.accent,welcomeMessage:payload.welcomeMessage});await store.update(data=>{owner(session);const old=data.storeAppearance||defaultStoreAppearance();validateStoreAppearance(old);if(old.revision!==payload.expectedRevision)fail('STORE_LOOK_CHANGED','Another register changed the store look. Reopen it to see the saved choices.',409);data.storeAppearance=next;});owner(session);}else if(req.method!=='GET')return false;res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(publicStoreBranding(store.read())));return true;}};
}
