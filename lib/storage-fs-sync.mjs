import * as native from 'node:fs';
import {assertStorageFilePath,assertStorageMetadataPath} from './storage-fs.mjs';

// These storage readers keep their synchronous source-hash semantics. Program
// and runtime source readers deliberately keep their native filesystem imports.
const one=(operation,check=assertStorageFilePath)=>(target,...args)=>{check(target);return operation(target,...args);};
export const readFileSync=one(native.readFileSync),readdirSync=one(native.readdirSync),existsSync=one(native.existsSync);
export const lstatSync=one(native.lstatSync,assertStorageMetadataPath),statSync=one(native.statSync,assertStorageMetadataPath),realpathSync=one(native.realpathSync,assertStorageMetadataPath);
