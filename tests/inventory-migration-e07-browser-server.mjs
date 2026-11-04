import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
const fixture=await createMultiRegister233Fixture({enforceRelease:true,preservationExcludedStoreFields:['inventoryMigrationMappings']});console.log(JSON.stringify({...fixture.metadata,strictReleaseChecks:true}));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
