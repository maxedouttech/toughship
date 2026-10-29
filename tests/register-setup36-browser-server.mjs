import {writeFile} from 'node:fs/promises';
import {createBrowserNetwork29Fixture} from './browser-network29-server.mjs';
const fixture=await createBrowserNetwork29Fixture({additionalClients:1});
await writeFile('output/register-setup36-fixture.json',JSON.stringify({...fixture.publicState,pid:process.pid}));
console.log(JSON.stringify({...fixture.publicState,pid:process.pid}));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
