/** Isolated operations/packing/receipt QA: no credentials, carrier network or physical printer. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
const fixture=await createShippingBrowserFixture();
await fixture.store.update(data=>{data.carriers={};data.shipping.enabledCarriers=[];});
fixture.server.listen(4196,'127.0.0.1',()=>console.log('Isolated counter operations QA: http://127.0.0.1:4196'));
