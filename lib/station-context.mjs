import {AsyncLocalStorage} from 'node:async_hooks';

export const PRIMARY_STATION_ID='00000000-0000-4000-8000-000000000001';
export const PRIMARY_STATION_NAME='Register 1';
export const SECONDARY_STATION_ID='00000000-0000-4000-8000-000000000002';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const context=new AsyncLocalStorage();
export class StationError extends Error{constructor(code,message,status=409){super(message);this.name='StationError';this.code=code;this.status=status;}}
export function normalizeStationId(value){if(typeof value!=='string'||!UUID.test(value))throw new StationError('STATION_REQUIRED','Open this register again before continuing.');return value.toLowerCase();}
export function stationName(value=PRIMARY_STATION_NAME){if(typeof value!=='string'||!value.trim()||value.trim().length>40||/[\u0000-\u001f\u007f<>]/u.test(value))throw new StationError('STATION_REQUIRED','Choose a register name using up to40 plain characters.');return value.trim().normalize('NFC');}
export function assertStationCurrent(value){if(typeof value?.assertCurrent==='function'){const result=value.assertCurrent();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new StationError('STATION_CHECK_REQUIRED','Reconnect this register before continuing.');}if(result!==true)throw new StationError('STATION_REVOKED','This register is no longer connected. Ask the owner to reconnect it.',401);}return true;}
export function stationFromSession(session){const value={stationId:normalizeStationId(session?.stationId??PRIMARY_STATION_ID),stationName:stationName(session?.stationName??PRIMARY_STATION_NAME),sharedStore:session?.sharedStore===true,...(typeof session?.stationAuthorizationCheckNow==='function'?{assertCurrent:session.stationAuthorizationCheckNow}:{})};assertStationCurrent(value);return value;}
export function runWithStation(value,action){const active=Object.freeze({stationId:normalizeStationId(value?.stationId??PRIMARY_STATION_ID),stationName:stationName(value?.stationName??PRIMARY_STATION_NAME),...(typeof value?.assertCurrent==='function'?{assertCurrent:value.assertCurrent}:{}),sharedStore:value?.sharedStore===true,...(value?.deviceId?{deviceId:value.deviceId,deviceGeneration:value.deviceGeneration}:{})});assertStationCurrent(active);return context.run(active,action);}
export function currentStation(){const value=context.getStore()||{stationId:PRIMARY_STATION_ID,stationName:PRIMARY_STATION_NAME};assertStationCurrent(value);return value;}
