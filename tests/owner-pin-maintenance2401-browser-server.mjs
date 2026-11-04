import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
const fixture=await createCanonicalHealthFixture({shipments:0,additionalTestFiles:['tests/owner-pin-maintenance2401-browser-server.mjs','tests/owner-pin-maintenance2401-browser-flow.mjs','tests/owner-pin-replies-maintenance2401-browser-flow.mjs','tests/owner-pin-maintenance2401-run.mjs']});
console.log(JSON.stringify(fixture.metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
