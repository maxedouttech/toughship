import {AsyncLocalStorage} from 'node:async_hooks';
import path from 'node:path';

// A request retains its first owner approval through every awaited protected
// write. A later unlock cannot quietly approve work from an earlier request.
const scope=new AsyncLocalStorage();
export const withOwnerAuthorization=work=>scope.run(new Map(),work);
export function bindOwnerAuthorization(key,check,{directory}={}){
 const proofs=scope.getStore();if(!proofs)return check();
 const previous=proofs.get(key);if(previous)return previous.check();
 check();proofs.set(key,{check,directory:directory?path.resolve(directory).toLowerCase():null});
}
export function assertOwnerAuthorization(filename){const target=filename?path.resolve(filename).toLowerCase():null;for(const proof of scope.getStore()?.values()||[]){if(target&&proof.directory&&target!==proof.directory&&!target.startsWith(proof.directory+path.sep))continue;proof.check();}}
