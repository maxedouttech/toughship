import path from 'node:path';
import {assertTestStoragePath} from './test-storage-scope.mjs';

function fail(code,message){const error=new TypeError(message);error.code=code;throw error;}

/** Resolve storage intent before any factory destructuring, cipher setup or IO.
 * Native storage never infers AppData. A real memory factory ignores directory
 * completely; even reading that property's getter would violate its contract.
 * The test-scope guard is real and mandatory, never replaced by a fallback. */
export function resolveStorageTarget(options,{name='Storage',supportsMemory=false}={}){
 if(!options||typeof options!=='object'||Array.isArray(options))fail('STORAGE_OPTIONS_INVALID',`${name} requires explicit storage options.`);
 if(typeof supportsMemory!=='boolean')fail('STORAGE_OPTIONS_INVALID','Choose whether this factory supports memory storage.');
 const hasMemory='memory' in options;
 if(hasMemory&&!supportsMemory)fail('STORAGE_MEMORY_UNSUPPORTED',`${name} does not support a memory option. Use its separate memory factory.`);
 const memory=hasMemory?options.memory:false;
 if(typeof memory!=='boolean')fail('STORAGE_OPTIONS_INVALID',`${name} requires memory to be true or false when supplied.`);
 if(memory)return Object.freeze({memory:true,directory:undefined});
 const directory=options.directory;
 if(typeof directory!=='string'||!directory.trim())fail('STORAGE_DIRECTORY_REQUIRED',`${name} requires an explicit nonblank native directory.`);
 const resolved=path.resolve(directory);assertTestStoragePath(resolved);
 return Object.freeze({memory:false,directory:resolved});
}
