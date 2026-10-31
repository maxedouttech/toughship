import {createMailbox218Fixture} from './register218-mailbox-fixture.mjs';
const fixture=await createMailbox218Fixture();console.log(JSON.stringify(fixture.metadata));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.close().then(()=>process.exit(0)));
