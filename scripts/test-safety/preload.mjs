import {requireTestStorageScope,testChildEnvironment} from '../../lib/test-storage-scope.mjs';
// NODE_OPTIONS reaches spawned Node processes; the explicit --import helper
// also protects reviewed children that build a narrow environment object.
requireTestStorageScope();
testChildEnvironment();
