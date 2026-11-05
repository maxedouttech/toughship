// Negative-control entry: no application/native constructor or filesystem
// creation follows a missing inherited descriptor in this declared test file.
import {createTestExecution} from '../scripts/test-safety/execution.mjs';
try{await createTestExecution();console.error('A declared test unexpectedly allocated a run root.');process.exitCode=1;}catch(error){if(error.code!=='TEST_STORAGE_REGISTRATION_FAILED')throw error;console.log(JSON.stringify({rejected:true,code:error.code}));}
