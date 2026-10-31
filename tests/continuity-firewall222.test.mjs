import test from 'node:test';import assert from 'node:assert/strict';import {buildStoreNetworkFirewallScript} from '../windows/store-network-firewall.mjs';
test('the two exact store ports have separate private-local Windows rules bound to the installed runtime',()=>{
 const scripts=[4174,4175].map(port=>buildStoreNetworkFirewallScript({runtimePath:'C:\\Synthetic Store\\runtime\\node.exe',port}));
 for(const[at,port]of [4174,4175].entries()){assert.ok(scripts[at].includes("$name='ShipSimple-StoreHub-"+port+"'"));assert.match(scripts[at],/-Profile Private/);assert.match(scripts[at],/-RemoteAddress LocalSubnet/);assert.match(scripts[at],/-Program \$value.runtimePath/);assert.match(scripts[at],/-LocalPort \$value.port/);assert.doesNotMatch(scripts[at],/-Profile (?:Any|Public)|-RemoteAddress Any|Invoke-Expression/i);}
 assert.notEqual(scripts[0],scripts[1]);for(const port of [4173,4176,0,65536,'4175'])assert.throws(()=>buildStoreNetworkFirewallScript({runtimePath:'C:\\Synthetic Store\\runtime\\node.exe',port}),{code:'NETWORK_FIREWALL_INVALID'});
});
