/** ISOLATED guided website workflow QA only. All data stays in memory.
 * No real accounts, postage purchases, POS calls or Windows print queue exist.
 * Never include this fixture in a store's installed application.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';

export async function createGuidedBrowserFixture() {
  const fixture=await createShippingBrowserFixture({log:()=>{}});
  await fixture.store.update(data=>{
    data.carriers={};data.shipping.enabledCarriers=[];
    data.packingCatalog={revision:1,items:[
      {id:'box-small',name:'Small box',unitPriceCents:350,unitCostCents:120,enabled:true},
      {id:'padding',name:'Padding / bubble wrap',unitPriceCents:200,unitCostCents:50,enabled:true},
    ]};
  });
  const original=fixture.server.listeners('request')[0];
  fixture.server.removeAllListeners('request');
  fixture.server.on('request',async(req,res)=>{
    if(req.method==='GET'&&req.url==='/api/qa/guided') {
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({isolated:true,counters:fixture.counters,hold:fixture.store.read().shippingHold||null,records:await fixture.shipmentStore.listAll()}));
      return;
    }
    original(req,res);
  });
  return fixture;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const fixture=await createGuidedBrowserFixture();
  fixture.server.listen(4195,'127.0.0.1',()=>console.log('ISOLATED guided workflow QA: http://127.0.0.1:4195 — memory only; no carrier, POS or printer.'));
}
