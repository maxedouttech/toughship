import {createHash} from 'node:crypto';
import {bindRegisterReadAccess} from './register.mjs';
import {captureAccountingAuthority} from './accounting-capture-authority.mjs';
import {currentStation,assertStationCurrent} from './station-context.mjs';
import {accountHistoryRange,readAccountCustomerHistory} from './account-customer-history-reader.mjs';
import {CustomerAccountsError} from './customer-accounts.mjs';

const route=/^\/api\/customer-accounts\/customers\/([a-f0-9-]{36})\/history$/i;
export const isAccountCustomerHistoryRoute=url=>route.test(url.pathname);
const fail=(code,message,status=409)=>{throw new CustomerAccountsError(code,message,status);};
const changed=()=>fail('ACCOUNT_HISTORY_CHANGED','Customer records or access changed. Show the latest history.');
const required=()=>fail('ACCOUNT_HISTORY_READER_REQUIRED','This history needs its supported original account and receipt readers.',503);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function createAccountCustomerHistoryApi({store,security,getAccounts,getFinancialReader,now=Date.now}={}){
 return {async handle(req,res,url,session){
  try{
  const match=url.pathname.match(route);if(!match)return false;
  if(req.method!=='GET')fail('ACCOUNT_HISTORY_READ_ONLY','Customer history is read-only.',405);
  // Original identity/physical/read authority is captured before lazy services.
  session?.privateOutputAssertNow?.();const access=bindRegisterReadAccess(session,'counter'),authority=captureAccountingAuthority(),physical=currentStation(),guards=[];
  const checkAuthority=()=>{session?.privateOutputAssertNow?.();access.check();authority.check();assertStationCurrent(physical);const current=currentStation();if(current.stationId!==physical.stationId||current.deviceId!==undefined&&current.deviceId!==physical.deviceId||current.deviceGeneration!==undefined&&current.deviceGeneration!==physical.deviceGeneration)changed();return true;};
  const check=()=>{checkAuthority();for(const guard of guards)guard.assertCurrent();return true;};
  const load=async work=>{check();let result;try{result=await work();}catch(error){check();throw error;}check();return result;};check();
  security.rateLimit(session,'account-history',{limit:60,windowMs:60000});
  const input={};for(const[key,value]of url.searchParams){if(!['from','to','offset','source','originalKind','originalId'].includes(key)||Object.hasOwn(input,key))fail('ACCOUNT_HISTORY_QUERY','Use each history filter once.',400);input[key]=value;}
  if(input.source!==undefined&&!/^[a-f0-9]{64}$/.test(input.source))fail('ACCOUNT_HISTORY_QUERY','Reopen the original history page.',400);
  if(typeof store.captureShippingOverviewReadGuard!=='function'||typeof getFinancialReader!=='function')required();
  const settingsGuard=store.captureShippingOverviewReadGuard();if(!settingsGuard||!['assertCurrent','assertDeliveryCurrent'].every(k=>typeof settingsGuard[k]==='function'))required();guards.push(settingsGuard);
  const settings=store.read().settings||{},settingsDigest=digest(settings),range=accountHistoryRange(input,settings.origin?.timeZone||'America/Los_Angeles',now());check();
  const accounts=await load(getAccounts);if(typeof accounts?.captureHistoryReadGuard!=='function')required();
  const accountSource=accounts.captureHistoryReadGuard({authorizeNow:()=>{checkAuthority();settingsGuard.assertCurrent();return true;}});if(!accountSource||!['assertCurrent','assertDeliveryCurrent'].every(k=>typeof accountSource[k]==='function'))required();guards.push(accountSource);
  const reader=await load(()=>getFinancialReader({session:access.session,permission:'counter',authorizeNow:check}));
  const delivery=()=>{check();reader.checkCurrent();settingsGuard.assertDeliveryCurrent();accountSource.assertDeliveryCurrent();if(digest(store.read().settings)!==settingsDigest)changed();return check();};
  const data=await load(()=>readAccountCustomerHistory({accountSource,registerReader:reader,customerId:match[1],range,authorizeNow:check})),json=JSON.stringify(data);
  delivery();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(json);return true;
  }catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')fail('ACCOUNT_HISTORY_SOURCE_CHANGED','Customer records or store settings changed. Show the latest history.');throw error;}
 }};
}
