// Run against tests/address-browser-server.mjs only. Invented addresses and intercepted lookups.
async page => {
  const base = 'http://127.0.0.1:4195';
  const checks = [], errors = [], postalRequests = [], streetRequests = [];
  const assert = (ok, message) => {if (!ok) throw Error(message); checks.push(message);};
  const until = async (condition, description) => {const end = Date.now() + 7000; while (!condition()) {if (Date.now() > end) throw Error('Timed out: ' + description); await page.waitForTimeout(25);}};
  const fill = (id, value) => page.locator('#' + id).fill(value);
  const value = (id, expected) => page.waitForFunction(({id, expected}) => document.getElementById(id)?.value === expected, {id, expected}, {timeout: 7000});
  const read = id => page.locator('#' + id).inputValue();
  const postalStatus = id => page.locator('#' + id).locator('..').locator('[role=status]').last();
  const result = (postalCode, city, state) => ({places: [{city, state, postalCode, countryCode: 'US'}], message: 'Invented address QA fixture'});
  const placeData = {'95814': ['Sacramento', 'CA'], '10001': ['New York', 'NY'], '10002': ['New York', 'NY'], '60601': ['Chicago', 'IL'], '33101': ['Miami', 'FL'], '02108': ['Boston', 'MA'], '85281': ['Tempe', 'AZ']};
  const postalPlans = new Map(), streetPlans = new Map();
  const respond = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)}).catch(() => {});
  const addressResult = (line, city, state, postalCode, countryCode = 'US') => ({suggestions: [{id: line, label: line, address: {streetLines: [line], city, state, postalCode, countryCode}}]});
  const holdPostal = code => {let release; const gate = new Promise(resolve => {release = resolve;}); postalPlans.set(code, async route => {await gate; const place = placeData[code]; await respond(route, result(code, ...place));}); return release;};
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/address/postal', async route => {
    const payload = route.request().postDataJSON(); postalRequests.push(payload);
    if (postalPlans.has(payload.postalCode)) return postalPlans.get(payload.postalCode)(route, payload);
    const place = placeData[payload.postalCode]; await respond(route, place ? result(payload.postalCode, ...place) : {places: [], message: 'No fixture place'});
  });
  await page.route('**/api/address/suggest', async route => {
    const payload = route.request().postDataJSON(); streetRequests.push(payload);
    if (streetPlans.has(payload.query)) return streetPlans.get(payload.query)(route, payload);
    await respond(route, payload.query.startsWith('123 Main') ? addressResult('123 Main Street', 'New York', 'NY', '10001') : payload.query.startsWith('99 Return') ? addressResult('99 Return Avenue', 'Sacramento', 'CA', '95814') : {suggestions: []});
  });
  const fresh = async () => {await page.goto(base); await page.locator('#counter-sender-street[role=combobox]').waitFor();};
  const preference = async enabled => page.evaluate(async enabled => {const {api, refreshConnectedState} = await import('/connected.mjs'); await api('/api/unlock', {pin: '824691'}); await api('/api/counter/preferences', {onlineAddressSuggestions: enabled}); await api('/api/lock', {}); await refreshConnectedState({invalidateQuotes: false});}, enabled);

  await fresh(); await preference(true); await fresh(); await page.setViewportSize({width: 1920, height: 1080});
  const origin = await read('origin');
  await fill('counter-sender-name', 'Jordan Sender'); await fill('counter-sender-phone', '2095550133');
  await fill('counter-recipient-name', 'Alex Recipient'); await fill('counter-recipient-phone', '2125550188');
  await fill('counter-sender-street', '99 Return'); await fill('destinationStreet', '123 Main');
  await page.waitForTimeout(650);
  assert(streetRequests.length === 0, 'Street help waits for ZIP or city/state instead of searching the whole country');
  await fill('counter-sender-zip', '9581'); await page.waitForTimeout(450);
  assert(postalRequests.length === 0, 'An unfinished ZIP does not request or guess a city');
  await fill('counter-sender-zip', '95814'); await value('counter-sender-city', 'Sacramento'); await value('counter-sender-state', 'CA');
  await fill('destination', '10001'); await value('destinationCity', 'New York'); await value('destinationState', 'NY');
  assert(await read('origin') === origin && await read('counter-recipient-name') === 'Alex Recipient' && await read('counter-sender-name') === 'Jordan Sender', 'ZIP autofill keeps customer, recipient and store shipping roles separate');
  assert(postalRequests.every(payload => Object.keys(payload).sort().join(',') === 'country,postalCode'), 'City lookup sends only country and ZIP, with no identity or street details');
  await fill('destinationStreet2', 'Suite 9'); await fill('destinationStreet', '123 Main');
  await page.locator('#destinationStreet-suggestions [role=option]').first().click({timeout: 7000});
  assert(await read('destinationStreet') === '123 Main Street' && await read('destinationCity') === 'New York' && await read('destinationState') === 'NY' && await read('destination') === '10001', 'Choosing a delivery street fills street, city, state and ZIP together');
  assert(await read('destinationStreet2') === 'Suite 9' && await read('counter-recipient-name') === 'Alex Recipient' && await read('counter-recipient-phone') === '2125550188', 'A street choice preserves apartment and recipient identity');
  assert(streetRequests.some(payload => payload.query === '123 Main' && payload.postalCode === '10001' && payload.city === 'New York' && payload.state === 'NY' && payload.country === 'US'), 'Street lookup includes the entered delivery area');
  assert(streetRequests.every(payload => Object.keys(payload).every(key => ['query', 'postalCode', 'city', 'state', 'country'].includes(key))), 'Street lookup excludes names, phone numbers, email and apartment details');
  await fill('counter-sender-street2', 'Unit 4'); await fill('counter-sender-street', '99 Return');
  await page.locator('#counter-sender-street-suggestions [role=option]').first().click({timeout: 7000});
  assert(await read('counter-sender-street') === '99 Return Avenue' && await read('counter-sender-street2') === 'Unit 4' && await read('counter-sender-name') === 'Jordan Sender' && await read('destinationStreet') === '123 Main Street', 'Customer return street help preserves its unit, identity and the recipient address');
  await fill('destination', '60601'); await value('destinationCity', 'Chicago'); await value('destinationState', 'IL');
  assert(await read('destination') === '60601', 'Changing ZIP after a street choice updates its automatically filled city and state');
  await fill('destinationCity', 'Customer Preferred City'); await fill('destination', '10002');
  await postalStatus('destination').filter({hasText: /Kept the city/}).waitFor();
  assert(await read('destinationCity') === 'Customer Preferred City', 'A later ZIP lookup preserves a city the operator typed');
  await fresh();
  const typedStreetDuringPostal = holdPostal('95814'); const beforeTyping = postalRequests.length;
  await fill('counter-sender-zip', '95814'); await until(() => postalRequests.length > beforeTyping, 'held postal request');
  await fill('counter-sender-street', '99 Return'); typedStreetDuringPostal(); await value('counter-sender-city', 'Sacramento');
  assert(await read('counter-sender-state') === 'CA', 'City autofill still completes when the operator starts typing the street while ZIP lookup runs');
  postalPlans.delete('95814');

  await fresh(); await fill('destination', '10001'); await value('destinationCity', 'New York');
  let releaseStreet; const oldStreetGate = new Promise(resolve => {releaseStreet = resolve;});
  streetPlans.set('123 Main', async route => {await oldStreetGate; await respond(route, addressResult('123 Main Street', 'New York', 'NY', '10001'));});
  const beforeOldStreet = streetRequests.length; await fill('destinationStreet', '123 Main'); await until(() => streetRequests.length > beforeOldStreet, 'street request in flight');
  await fill('destinationStreet', '124 New'); releaseStreet(); await page.waitForTimeout(650);
  assert(await read('destinationStreet') === '124 New' && await page.locator('#destinationStreet-suggestions [role=option]').count() === 0, 'A delayed street response cannot offer a previous address after the operator changes the street');
  streetPlans.delete('123 Main');

  await fresh();
  const releaseOldZip = holdPostal('33101'), beforeStale = postalRequests.length;
  await fill('destination', '33101'); await until(() => postalRequests.length > beforeStale, 'old ZIP in flight');
  await fill('destination', '60601'); await value('destinationCity', 'Chicago'); releaseOldZip(); await page.waitForTimeout(150);
  assert(await read('destinationCity') === 'Chicago' && await read('destinationState') === 'IL' && await read('destination') === '60601', 'A delayed response for an earlier ZIP cannot replace the current ZIP city');
  postalPlans.delete('33101');

  await fresh();
  const releaseManualCity = holdPostal('33101'), beforeManual = postalRequests.length;
  await fill('destination', '33101'); await until(() => postalRequests.length > beforeManual, 'manual city during lookup');
  await fill('destinationCity', 'Entered While Loading'); releaseManualCity(); await page.waitForTimeout(150);
  assert(await read('destinationCity') === 'Entered While Loading', 'A pending ZIP response cannot overwrite city text entered while loading');
  postalPlans.delete('33101');

  await fresh();
  const releaseCountry = holdPostal('33101'), beforeCountry = postalRequests.length;
  await fill('destination', '33101'); await until(() => postalRequests.length > beforeCountry, 'country change during lookup');
  await page.locator('#country').selectOption('CA'); releaseCountry(); await page.waitForTimeout(150);
  assert(await read('destinationCity') === '' && await read('destinationState') === '' && await read('country') === 'CA', 'Changing destination country rejects a pending US city lookup');
  postalPlans.delete('33101');

  await fresh();
  const releaseReset = holdPostal('33101'), beforeReset = postalRequests.length;
  await fill('counter-sender-zip', '33101'); await until(() => postalRequests.length > beforeReset, 'reset during lookup');
  await page.getByRole('button', {name: 'New shipment', exact: true}).click(); await page.locator('#confirm-reset').click(); releaseReset(); await page.waitForTimeout(150);
  assert(await read('counter-sender-zip') === '' && await read('counter-sender-city') === '' && await read('destinationCity') === '', 'Starting the next customer rejects pending address responses');
  postalPlans.delete('33101');

  postalPlans.set('63021', route => respond(route, {places: [{city: 'Ballwin', state: 'MO', postalCode: '63021', countryCode: 'US'}, {city: 'Manchester', state: 'MO', postalCode: '63021', countryCode: 'US'}]}));
  await fill('destinationCity', 'Previously Entered City'); await fill('destinationState', 'CA');
  await fill('destination', '63021'); await page.locator('#destination-city-choice').waitFor({state: 'visible'});
  assert(await read('destinationCity') === 'Previously Entered City', 'A ZIP with several cities waits for an explicit city choice');
  await page.setViewportSize({width: 390, height: 1000});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The city-choice control fits a narrow screen without horizontal scrolling');
  await page.locator('#destination-city-choice').scrollIntoViewIfNeeded(); await page.screenshot({path: 'output/playwright/address-city-choice-mobile.png'}); await page.setViewportSize({width: 1920, height: 1080});
  await page.locator('#destination-city-choice').selectOption('1'); await value('destinationCity', 'Manchester');
  assert(await read('destinationState') === 'MO', 'An explicit ZIP city choice replaces the old city and state with the chosen place');

  await fresh();
  let busyCount = 0;
  postalPlans.set('85281', route => ++busyCount === 1 ? respond(route, {error: 'Please wait briefly', code: 'ADDRESS_LOOKUP_BUSY', retryAfterMs: 800}, 429) : respond(route, result('85281', 'Tempe', 'AZ')));
  await fill('destination', '85281'); await value('destinationCity', 'Tempe');
  assert(busyCount === 2 && await read('destinationState') === 'AZ', 'A busy city lookup retries once without requiring another click');
  postalPlans.set('99999', route => respond(route, {error: 'Simulated unavailable service'}, 503));
  await fill('destination', '99999'); await postalStatus('destination').filter({hasText: /unavailable/}).waitFor();
  await fill('destinationCity', 'Manual City'); await fill('destinationState', 'CA');
  assert(await read('destinationCity') === 'Manual City' && await page.locator('#destinationCity').isEnabled(), 'When lookup fails, city and state remain available for manual entry');
  postalPlans.set('00000', route => respond(route, {places: [], available: false, message: 'Simulated provider outage'}));
  await fill('destination', '00000'); await postalStatus('destination').filter({hasText: /unavailable/}).waitFor();
  assert(!(await postalStatus('destination').innerText()).includes('not found'), 'A provider outage is described as unavailable, not as an invalid customer ZIP');

  await page.evaluate(async () => {const {api} = await import('/connected.mjs'); await api('/api/counter/contacts', {name: 'Saved Recipient QA', phone: '6175550110', address: {streetLines: ['88 Recipient Court'], city: 'Boston', state: 'MA', postalCode: '02108', countryCode: 'US', residential: true}});});
  await preference(false); await fresh();
  const beforeOffPostal = postalRequests.length, beforeOffStreet = streetRequests.length;
  await fill('counter-sender-zip', '95814'); await fill('counter-sender-street', '99 Return'); await fill('destination', '02108'); await fill('destinationStreet', '88 Recipient Co'); await page.waitForTimeout(650);
  assert(postalRequests.length === beforeOffPostal && streetRequests.length === beforeOffStreet, 'Turning online help off stops both postal and street lookups for sender and recipient');
  await page.locator('#destinationStreet-suggestions [role=option]').first().click({timeout: 7000});
  assert(await read('destinationCity') === 'Boston' && await read('counter-recipient-name') === '', 'A saved street still fills the address offline without borrowing its saved recipient identity');
  await fill('counter-customer-search', 'Saved Recipient QA'); await page.getByRole('option', {name: 'Saved Recipient QA', exact: false}).click();
  assert(await read('counter-recipient-name') === 'Saved Recipient QA' && await read('counter-recipient-phone') === '6175550110' && await read('counter-sender-street') === '99 Return', 'The separate saved-recipient picker still restores contact details without changing the sender');
  await page.evaluate(async () => {const {api} = await import('/connected.mjs'); await api('/api/counter/contacts', {name: 'Saved Alias QA', phone: '2125550110', address: {streetLines: ['1010 Tenth Street'], city: 'Brooklyn', state: 'NY', postalCode: '11201', countryCode: 'US', residential: true}});});
  await fill('counter-recipient-name', 'Current Recipient'); await fill('destination', '11201'); await fill('destinationCity', 'New York'); await fill('destinationState', 'NY'); await fill('destinationStreet2', 'Floor 2'); await fill('destinationStreet', '1010 10th St');
  await page.locator('#destinationStreet-suggestions [role=option]').first().click({timeout: 7000});
  assert(await read('destinationStreet') === '1010 Tenth Street' && await read('destinationCity') === 'Brooklyn' && await read('destinationStreet2') === 'Floor 2' && await read('counter-recipient-name') === 'Current Recipient', 'Saved street matching accepts ordinal spelling and a city alias within the exact ZIP without changing identity or unit');
  assert(errors.length === 0, 'Address workflows produce no browser exceptions');
  await preference(true); await fresh(); await fill('destination', '10001'); await value('destinationCity', 'New York');
  await page.locator('#shipping-people').scrollIntoViewIfNeeded(); await page.screenshot({path: 'output/playwright/address-autofill-desktop.png'});
  return {passed: checks.length, checks, postalCalls: postalRequests.length, streetCalls: streetRequests.length, actualCarrierCalls: 0, actualPurchases: 0, actualPrints: 0};
}
