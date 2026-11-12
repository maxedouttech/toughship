import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeShipment,validateSettings} from '../lib/shipment.mjs';
const settings=validateSettings({origin:{streetLines:['123 Test St'],city:'Modesto',state:'CA',postalCode:'95354'},markupPercent:'20',flatFee:'0'});
const p={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
test('server uses the protected store origin and converts packed weight without understating it',()=>{const s=normalizeShipment({...p,origin:'00000'},settings);assert.equal(s.origin.postalCode,'95354');assert.equal(s.weight.pounds,2.1875);assert.equal(s.destination.residential,true);});
test('automatic requests require city/state, and reject options without comparable support',()=>{for(const bad of [{destinationCity:''},{destinationState:''},{addressType:'poBox'},{packaging:'carrier'},{signature:'unknown'},{declaredValue:'1.001'}])assert.throws(()=>normalizeShipment({...p,...bad},settings));});
test('international goods require actual customs details and manufacture country',()=>{const intl={...p,country:'CA',destination:'M5V 2T6',destinationCity:'Toronto',destinationState:'ON',customsConfirmed:true,contents:'Cotton shirts',customsValue:'45.50',manufactureCountry:'VN'};assert.equal(normalizeShipment(intl,settings).contents.valueCents,4550);for(const bad of [{customsConfirmed:false},{contents:''},{customsValue:'0'},{manufactureCountry:''}])assert.throws(()=>normalizeShipment({...intl,...bad},settings));});
test('invalid or unconfigured pricing never becomes a rate request',()=>{assert.throws(()=>normalizeShipment(p,{configured:false}));assert.throws(()=>validateSettings({...settings,markupPercent:'-1'}));assert.throws(()=>validateSettings({...settings,flatFee:'0.001'}));assert.throws(()=>validateSettings({...settings,origin:{...settings.origin,state:'California'}}));});
test('store settings preserve an optional suite and still require a valid first address line',()=>{
 const validate=streetLines=>validateSettings({...settings,origin:{...settings.origin,streetLines}}).origin.streetLines;
 assert.deepEqual(validate(['123 Test St',' Suite 204 ']),['123 Test St','Suite 204']);
 assert.deepEqual(validate(['123 Test St','']),['123 Test St']);
 assert.throws(()=>validate(['','Suite 204']),error=>Boolean(error.errors?.originStreet));
 assert.throws(()=>validate(['123 Test St','Suite <204>']),error=>Boolean(error.errors?.originStreetUnit));
});
