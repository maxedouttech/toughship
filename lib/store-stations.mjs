import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from './station-context.mjs';
import {networkFail,networkId,networkName,networkObject} from './store-network-core.mjs';

export const STORE_STATION_LIMIT=16;
export const STORE_DEVICE_HISTORY_LIMIT=32;
export function storeStations(data){return structuredClone(data.stations||[{id:PRIMARY_STATION_ID,name:'Register 1',main:true,revision:0},{id:SECONDARY_STATION_ID,name:'Register 2',main:false,revision:0}]);}
export function validateStoreStations(data){
 if(data.stations===undefined)return;
 if(!Array.isArray(data.stations)||data.stations.length<1||data.stations.length>STORE_STATION_LIMIT)networkFail('NETWORK_STORAGE_UNAVAILABLE','The saved register list could not be read.',503);
 const ids=new Set(),names=new Set();let main=0;
 for(const entry of data.stations){if(!networkObject(entry)||networkId(entry.id)!==entry.id||networkName(entry.name)!==entry.name||typeof entry.main!=='boolean'||entry.main!==(entry.id===PRIMARY_STATION_ID)||!Number.isSafeInteger(entry.revision)||entry.revision<0||ids.has(entry.id)||names.has(entry.name.toLocaleLowerCase('en-US')))networkFail('NETWORK_STORAGE_UNAVAILABLE','The saved register list could not be read.',503);ids.add(entry.id);names.add(entry.name.toLocaleLowerCase('en-US'));if(entry.main)main++;}
 if(main!==1||!Array.isArray(data.stationRequests)||data.stationRequests.length>64)networkFail('NETWORK_STORAGE_UNAVAILABLE','The saved register list could not be read.',503);
 for(const request of data.stationRequests)if(!networkObject(request)||networkId(request.id)!==request.id||!['add','rename'].includes(request.action)||networkId(request.stationId)!==request.stationId||typeof request.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(request.fingerprint))networkFail('NETWORK_STORAGE_UNAVAILABLE','The saved register list could not be read.',503);
}
