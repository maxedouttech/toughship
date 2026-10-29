import {writeFile} from 'node:fs/promises';
import {createBrowserNetwork29Fixture} from './browser-network29-server.mjs';
const fixture=await createBrowserNetwork29Fixture();await writeFile('output/browser-network30-fixture.json',JSON.stringify(fixture.publicState));console.log(JSON.stringify(fixture.publicState));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
