import {FINANCIAL_READER_PROTOCOL,FINANCIAL_READER_LIMITS} from './financial-reader.mjs';
import {RegisterError} from './register.mjs';
const fail=(code,message,status=503)=>{throw new RegisterError(code,message,status);};
const synchronous=(proof)=>{if(proof===false||proof?.then){proof?.catch?.(()=>{});fail('REGISTER_READER_ACCESS_CHANGED','The original financial read is no longer authorized.',401);}};
export function financialLinkReader(reader){if(reader?.protocol!==FINANCIAL_READER_PROTOCOL||['get','scan','working','has','checkAccess','checkCurrent'].some(key=>typeof reader[key]!=='function'))throw TypeError('Link validation requires one immutable, bounded financial reader.');synchronous(reader.checkAccess());return reader;}
export function checkFinancialLinks(reader,{current=false}={}){synchronous((current?reader.checkCurrent:reader.checkAccess).call(reader));}
export async function* financialLinkPages(reader,map,predicate){
 for await(const page of reader.scan(map,{pageSize:100,pageBytes:FINANCIAL_READER_LIMITS.pageBytes,predicate})){
  checkFinancialLinks(reader);if(!Array.isArray(page)||page.length>FINANCIAL_READER_LIMITS.pageRecords)fail('REGISTER_READER_PAGE','The financial source did not return a bounded page.');let bytes=2;for(const record of page){bytes+=Buffer.byteLength(JSON.stringify(record))+1;if(bytes>FINANCIAL_READER_LIMITS.pageBytes)fail('REGISTER_READER_PAGE','The financial source page exceeds its supported size.');}yield page;checkFinancialLinks(reader);
 }
 checkFinancialLinks(reader);
}
