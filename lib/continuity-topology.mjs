import {createHmac,randomUUID} from 'node:crypto';
import {networkId,networkIdentity,networkAddress,networkSecret,normalizeNetworkClient,networkFail,STORE_NETWORK_DEVICE_TTL} from './store-network-core.mjs';
import {validateStationPrintSnapshot} from './station-print-store.mjs';
import {storeStations} from './store-stations.mjs';

const copy=value=>structuredClone(value),sharedFields=['hub','devices','pairings','stations','stationRequests','lastSetup'];
export function assertContinuityNetworkChange({enabled,action,stationId,protectedStationIds}={}){
 if(!enabled)return;
 if(['configure','disable','join','resume','repair'].includes(action)||action==='revoke'&&(!Array.isArray(protectedStationIds)||!protectedStationIds.length||protectedStationIds.includes(stationId)))networkFail('NETWORK_CONTINUITY_MANAGED','Automatic backup is using this store connection. Open Keep the store running and ask the setup person to review it before changing the connected PCs.',409);
}
export function continuityTopologyEntries(network,print){return [{path:'@continuity/logical-hub',data:{format:'shipsimple-logical-hub-v1',...Object.fromEntries(sharedFields.filter(k=>network[k]!==undefined).map(k=>[k,copy(network[k])]))}},{path:'@continuity/print-hub',data:copy(print)}];}
export function validateContinuityTopology(entries,{allowLoopbackForTests=false,now=Date.now}={}){
 if(!Array.isArray(entries)||entries.length!==2||new Set(entries.map(row=>row?.path)).size!==2)networkFail('NETWORK_CONTINUITY_EXTRA_INVALID','Both shared connection and printer records are needed.',503);
 const logical=entries.find(row=>row.path==='@continuity/logical-hub')?.data,print=entries.find(row=>row.path==='@continuity/print-hub')?.data;
 if(!logical||logical.format!=='shipsimple-logical-hub-v1'||Object.keys(logical).some(k=>!['format',...sharedFields].includes(k))||!logical.hub||!Array.isArray(logical.devices)||!Array.isArray(logical.pairings)||logical.devices.length>200||logical.pairings.length>16)networkFail('NETWORK_CONTINUITY_EXTRA_INVALID','The checked store connection is invalid.',503);
 const hub=logical.hub,origin=networkAddress(hub.origin,{allowLoopback:allowLoopbackForTests});if(origin!=='https://'+hub.host+':'+hub.port)networkFail('NETWORK_CONTINUITY_EXTRA_INVALID','The checked store address is invalid.',503);networkSecret(hub.tokenKey);networkIdentity(hub.identity,hub.host,{now:now()});
 const stationIds=new Set(storeStations({...logical,version:1}).map(row=>row.id)),ids=new Set();for(const device of logical.devices){networkId(device.id);networkId(device.stationId);if(ids.has(device.id)||!stationIds.has(device.stationId)||typeof device.stationName!=='string'||!Number.isSafeInteger(device.generation)||device.generation<1||!Number.isSafeInteger(device.expiresAt)||device.expiresAt<0)networkFail('NETWORK_CONTINUITY_EXTRA_INVALID','A checked register connection is invalid.',503);ids.add(device.id);}
 validateStationPrintSnapshot(print);return {logical:copy(logical),print:copy(print)};
}
export async function prepareContinuityIdentity(network,{hosts,standbyDeviceId,localStationId,createIdentity,allowLoopbackForTests=false,now=Date.now,assertWritable}={}){
 if(typeof assertWritable!=='function'||network.mode!=='hub'||!network.hub?.enabled)networkFail('NETWORK_CONTINUITY_SETUP_REQUIRED','Open the current main register setup before connecting the backup.',409);
 assertWritable();
 const validHosts=[...new Set(hosts)];if(validHosts.length<1||validHosts.length>2||!validHosts.includes(network.hub.host))networkFail('NETWORK_CONTINUITY_ADDRESS_INVALID','Choose this main PC and its backup PC.',409);for(const host of validHosts)networkAddress('https://'+host+':4174',{allowLoopback:allowLoopbackForTests});
 const selected=network.devices.find(row=>row.id===standbyDeviceId&&!row.revokedAt&&row.expiresAt>now());if(!selected)networkFail('NETWORK_CONTINUITY_SPARE_REQUIRED','Connect the backup register first.',409);
 const identity=networkIdentity(await createIdentity({hosts:validHosts,allowLoopbackForTests}),network.hub.host,{now:now()});assertWritable();const hub={...copy(network.hub),identity},devices=copy(network.devices),id=networkId(localStationId),name=storeStations(network).find(row=>row.id===id)?.name;if(!name)networkFail('NETWORK_CONTINUITY_STATION_INVALID','This register needs a saved name before connecting the backup.',409);
 let localDevice=devices.find(row=>row.stationId===id&&!row.revokedAt&&row.expiresAt>now());if(!localDevice){localDevice={id:randomUUID(),stationId:id,stationName:name,generation:1,createdAt:now(),expiresAt:Math.min(now()+STORE_NETWORK_DEVICE_TTL,identity.validUntil),revokedAt:null};devices.push(localDevice);}
 const clientConfigs={};for(const device of devices.filter(row=>!row.revokedAt&&row.expiresAt>now())){const token=createHmac('sha256',networkSecret(hub.tokenKey)).update('device:'+device.id+':'+device.generation).digest('base64url');clientConfigs[device.id]=normalizeNetworkClient({version:1,hubOrigin:hub.origin,certificatePem:identity.certificatePem,fingerprintSha256:identity.fingerprintSha256,deviceId:device.id,stationId:device.stationId,stationName:device.stationName,deviceGeneration:device.generation,token,expiresAt:Math.min(device.expiresAt,identity.validUntil)},{allowLoopback:allowLoopbackForTests,allowPrimaryStation:true,now:now()});}
 return {identity,hub,devices,clientConfigs,localDevice:copy(localDevice),standbyDevice:copy(selected),logical:{format:'shipsimple-logical-hub-v1',...Object.fromEntries(sharedFields.filter(k=>network[k]!==undefined).map(k=>[k,copy(network[k])])),hub,devices}};
}
