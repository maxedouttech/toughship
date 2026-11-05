import {spawn} from 'node:child_process';
import {createTestExecution} from './execution.mjs';

// Use this for both --test and direct pilot/fixture entry points. The marker
// is installed before the child imports any application module.
let execution;
try{
 const args=process.argv.slice(2);if(!args.length)throw Error('Usage: node scripts/test-safety/launch.mjs [--test] ENTRY.mjs [arguments]');
 execution=await createTestExecution();
 console.error('Isolated test run registered: '+execution.descriptor.root);
 const child=spawn(process.execPath,execution.nodeArguments(args),{cwd:process.cwd(),env:execution.environment,windowsHide:true,stdio:'inherit'});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(value,signal)=>resolve(signal?1:value??1));});
 // A generic direct pilot cannot prove that its descendants closed. Retain
 // the private run root without manufacturing a normal-closed receipt.
 console.error('Test run root retained for checked shutdown evidence: '+execution.descriptor.root);
 process.exitCode=code;
}catch(error){console.error(error.message);if(execution)console.error('Registered run root retained: '+execution.descriptor.root);else if(error.testRunRegistration)console.error('Incomplete test registration retained: '+JSON.stringify(error.testRunRegistration));process.exitCode=1;}
