import {validateHistoricalTestStorageScope,assertHistoricalTestStorageScope} from '../../lib/test-storage-evidence.mjs';
import {lstat,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

const FORMAT='shipsimple-disposable-browser-store-v1';
const PREFIXES=['shipsimple-cancellation-s05-','shipsimple-contents-review-s09-','shipsimple-practice-lessons-e15-','shipsimple-carrier-programs-s03-','shipsimple-accounting-reader-r01-','shipsimple-health-canonical240-','shipsimple-owner-health-a06-','shipsimple-retail-tags-e20-','shipsimple-capacity-r01-browser-','shipsimple-shipment-draft236-','shipsimple-recovery-r02-browser-','shipsimple-rescue-browser-r13-','shipsimple-rescue-activation-','shipsimple-commissioning-browser-r15-','shipsimple-identifiers-e06-','shipsimple-purchasing-e14-'];
function requireValue(value,message){if(!value)throw Error(message);}
function boundary(root){
 requireValue(typeof root==='string'&&path.isAbsolute(root),'A concrete disposable browser root is required');
 const absolute=path.resolve(root);
 requireValue(absolute===root&&path.dirname(absolute)===path.resolve(os.tmpdir())&&PREFIXES.some(prefix=>path.basename(absolute).startsWith(prefix)&&path.basename(absolute).length>prefix.length),'Browser evidence escaped its owned temporary root');
 return absolute;
}
export async function inspectDisposableBrowserRoot(root){
 const absolute=boundary(root),parsed=path.parse(absolute);let current=parsed.root;
 for(const part of absolute.slice(parsed.root.length).split(path.sep)){
  current=path.join(current,part);const info=await lstat(current);
  requireValue(info.isDirectory()&&!info.isSymbolicLink(),'A linked disposable browser root is not allowed');
  requireValue(path.resolve(await realpath(current)).toLowerCase()===current.toLowerCase(),'Disposable browser root resolved through a link');
 }
 const info=await lstat(absolute);
 return {device:String(info.dev),inode:String(info.ino),createdMs:info.birthtimeMs};
}
export async function createDisposableBrowserEvidence(root){return {format:FORMAT,root:path.resolve(root),nonce:randomUUID(),syntheticOnly:true,realStoreTouched:false,encryptedTemporaryFiles:true,identity:await inspectDisposableBrowserRoot(root)};}
export async function confirmDisposableBrowserEvidence(proof){
 requireValue(proof?.format===FORMAT&&proof.syntheticOnly===true&&proof.realStoreTouched===false&&proof.encryptedTemporaryFiles===true&&/^[a-f0-9-]{36}$/i.test(proof.nonce),'Disposable browser evidence is incomplete');
 requireValue(JSON.stringify(await inspectDisposableBrowserRoot(proof.root))===JSON.stringify(proof.identity),'Disposable browser root identity changed');return true;
}
export async function disposableBrowserRootRemoved(proof){boundary(proof?.root);try{await lstat(proof.root);return false;}catch(error){if(error.code==='ENOENT')return true;throw error;}}
function historicalBoundary(root,scope){
 assertHistoricalTestStorageScope(scope);requireValue(typeof root==='string'&&path.isAbsolute(root),'A concrete historical browser root is required');const absolute=path.resolve(root);requireValue(absolute===root&&path.dirname(absolute)===scope.tempDirectory&&PREFIXES.some(prefix=>path.basename(absolute).startsWith(prefix)&&path.basename(absolute).length>prefix.length),'Browser evidence escaped its recorded original temporary root');return absolute;
}
async function historicalRootRemoved(proof,scope){const absolute=historicalBoundary(proof?.root,scope);try{assertHistoricalTestStorageScope(scope);await lstat(absolute);assertHistoricalTestStorageScope(scope);return false;}catch(error){assertHistoricalTestStorageScope(scope);if(error.code==='ENOENT')return true;throw error;}}
export function validateBrowserTestStorageScope(summary,options={}){
 const recorded=[];if(Object.hasOwn(options,'testStorageScope'))recorded.push(options.testStorageScope);if(Object.hasOwn(summary,'testStorageScope'))recorded.push(summary.testStorageScope);if(summary.toolchain&&Object.hasOwn(summary.toolchain,'testStorageScope'))recorded.push(summary.toolchain.testStorageScope);
 if(recorded.length&&(Object.hasOwn(summary,'toolchain')||summary.toolchain!==undefined))requireValue(summary.toolchain&&typeof summary.toolchain==='object'&&!Array.isArray(summary.toolchain)&&Object.hasOwn(summary.toolchain,'testStorageScope')&&summary.toolchain.testStorageScope!==undefined,'QA evidence must retain its own original storage descriptor whenever a scope is recorded');
 let historical;if(recorded.length){historical=validateHistoricalTestStorageScope(recorded[0]);for(const value of recorded.slice(1)){const other=validateHistoricalTestStorageScope(value);requireValue(JSON.stringify(other.descriptor)===JSON.stringify(historical.descriptor),'Browser proof and QA original storage descriptors disagree');}}return historical||null;
}
export async function verifyDisposableBrowserSummary(summary,options={}){
 const historical=validateBrowserTestStorageScope(summary,options);
 const proof=summary.fixture?.isolation;
 requireValue(proof?.format===FORMAT&&proof.syntheticOnly===true&&proof.realStoreTouched===false&&proof.encryptedTemporaryFiles===true&&/^[a-f0-9-]{36}$/i.test(proof.nonce),'Browser evidence must describe its disposable protected store');
 if(historical)historicalBoundary(proof.root,historical);else boundary(proof.root);
 requireValue(proof.identity&&/^\d+$/.test(proof.identity.device)&&/^\d+$/.test(proof.identity.inode)&&Number.isFinite(proof.identity.createdMs),'Disposable browser identity is missing');
 requireValue(summary.memoryOnly===false&&summary.realStoreTouched===false&&summary.disposableRootConfirmedBeforeBrowser===true,'Protected-file browser evidence must exclude memory-only and real-store claims');
 requireValue(JSON.stringify(proof)===JSON.stringify(summary.stats?.isolation)&&JSON.stringify(proof)===JSON.stringify(summary.cleanup?.isolation),'Disposable browser fixture, readback and cleanup identities disagree');
 requireValue(summary.cleanup.rootRemoved===true&&await(historical?historicalRootRemoved(proof,historical):disposableBrowserRootRemoved(proof)),'Disposable browser store cleanup was not independently confirmed');return true;
}
