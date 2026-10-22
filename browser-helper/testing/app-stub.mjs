export const getPackageSnapshot=()=>structuredClone(window.fixtureSnapshot);
export function importHelperQuote(value){if(window.failImport)throw Error('Simulated interrupted import');window.imports.push(value);}
export const announce=()=>{};
export const invalidateHelperQuotes=()=>{};
export function importHelperBoxDetails({packages}){(window.importedBoxDetails??=[]).push(structuredClone(packages));}
export function setHelperBoxImportGuard(check){window.helperBoxImportGuard=check;}
