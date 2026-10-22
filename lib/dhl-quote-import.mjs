import {BrowserHelperError} from './browser-helper.mjs';
import {normalizeCarrierQuoteImport} from './carrier-quote-import.mjs';

/** Preserve the original DHL import contract while sharing one strict carrier proof schema. */
export function normalizeDhlQuoteImport(payload){
  if(payload&&typeof payload==='object'&&!Array.isArray(payload)&&payload.carrier!=='dhl')throw new BrowserHelperError('BOX_IMPORT_CARRIER_UNSUPPORTED','Read the quote from the DHL page.',400);
  try{return normalizeCarrierQuoteImport(payload);}
  catch(error){
    if(error instanceof BrowserHelperError&&error.code==='INVALID_CARRIER_QUOTE')throw new BrowserHelperError('INVALID_DHL_QUOTE',error.message.replace(/\bcarrier\b/g,'DHL'),error.status);
    throw error;
  }
}
