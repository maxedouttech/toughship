/** Address-only browser QA. Memory storage and no carrier / printer network. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createCounterData} from '../lib/counter-data.mjs';

const fixture = await createShippingBrowserFixture();
await fixture.store.update(data => {data.carriers = {}; data.shipping.enabledCarriers = [];});
await createCounterData({store: fixture.store}).setPreferences({onlineAddressSuggestions: true});
fixture.server.listen(4195, '127.0.0.1', () => console.log('Isolated address QA: http://127.0.0.1:4195 — memory only; no external carrier or printer.'));
