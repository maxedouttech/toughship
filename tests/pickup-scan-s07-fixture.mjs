import {randomUUID,createHash} from 'node:crypto';
import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';
import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function createPickupScanS07Fixture(){
 requireTestStorageScope();
 return createCanonicalHealthFixture({shipments:0,tempPrefix:'shipsimple-health-canonical240-s07-',additionalTestFiles:['tests/pickup-scan-s07-fixture.mjs','tests/pickup-scan-s07-flow.mjs','tests/pickup-scan-s07-run.mjs'],fixtureExtension:{async prepare({request}){
  const found=await request(0,'/api/operations/search',{query:'SYNTHETIC PRIVATE CLAIM CUSTOMER'}),unrelated=found.records[0],original=hash((await request(0,'/api/operations/intakes/'+unrelated.id)).record),groups=[];
  for(let index=0;index<3;index++){const trackingNumbers=[String(794999188861+index*2),String(794999188862+index*2)],response=await request(0,'/api/operations/intakes',{requestKey:randomUUID(),type:'dropoff',carrier:'fedex',packageCount:2,trackingNumbers,customerName:'SYNTHETIC scan group '+(index+1),note:'SYNTHETIC original receive note'});groups.push({id:response.record.id,trackingNumbers});}
  return {metadata:{groups},async status(){return {unrelatedOperationPreserved:hash((await request(0,'/api/operations/intakes/'+unrelated.id)).record)===original};}};
 }}});
}
