import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
const fixture=await createShippingBrowserFixture();
await fixture.store.update(data=>{data.carriers={};data.shipping.enabledCarriers=[];});
fixture.server.listen(4195,'127.0.0.1',()=>console.log('ISOLATED HELPER QA http://127.0.0.1:4195 — no API accounts, no carrier network, no Windows printing'));
