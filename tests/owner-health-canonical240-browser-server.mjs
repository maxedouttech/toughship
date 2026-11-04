import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
const fixture=await createCanonicalHealthFixture();console.log(JSON.stringify(fixture.metadata));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
