import {parseMoneyToCents} from '../../dist/quote-core.mjs';

export class CarrierError extends Error {
  constructor(code, message) { super(message); this.name = 'CarrierError'; this.code = code; }
}

export const parseUsd = value => parseMoneyToCents(value);
const ALLOWED_HOSTS = new Set(['apis.fedex.com','apis-sandbox.fedex.com','onlinetools.ups.com','wwwcie.ups.com','express.api.dhl.com','apis.usps.com','apis-tem.usps.com']);

/** Rate adapters may contact only these official HTTPS API hosts. Responses never become error text. */
export async function requestJson(url, init = {}, options = {}) {
  const target = new URL(url);
  if(target.protocol !== 'https:' || target.port || target.username || target.password || !ALLOWED_HOSTS.has(target.hostname)) {
    throw new CarrierError('INVALID_ENDPOINT','This carrier connection has an invalid API address.');
  }
  const timeout = AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs || 12000,30000)));
  const signals = [timeout, options.signal].filter(Boolean);
  const signal = signals.length > 1 ? AbortSignal.any(signals) : timeout;
  const maxBytes = Math.max(1024, Math.min(Number(options.maxResponseBytes) || 2_000_000, 10 * 1024 * 1024));
  try {
    const response = await (options.fetchImpl || fetch)(target.href, {...init, redirect:'error', signal});
    if(!response.ok){
      if(response.status===401 || response.status===403)throw new CarrierError('AUTH_FAILED','The carrier rejected this API connection. Check the credentials, account permissions, and environment in Store setup.');
      if(response.status===429)throw new CarrierError('RATE_LIMITED','The carrier is busy with too many requests. Wait a moment and try again.');
      if(response.status>=500)throw new CarrierError('CARRIER_UNAVAILABLE','The carrier service is temporarily unavailable. Try again or use its website.');
      throw new CarrierError('SHIPMENT_REJECTED','The carrier could not price this shipment. Check the address, service options, and account access, or confirm it on the carrier website.');
    }
    const length = Number(response.headers?.get('content-length') || 0);
    if(length > maxBytes)throw new CarrierError('INVALID_RESPONSE','The carrier returned an unexpectedly large response.');
    let text;
    if(response.body?.getReader){
      const reader=response.body.getReader(); const decoder=new TextDecoder(); let size=0; const chunks=[];
      try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw new CarrierError('INVALID_RESPONSE','The carrier returned an unexpectedly large response.');}chunks.push(decoder.decode(value,{stream:true}));}chunks.push(decoder.decode());text=chunks.join('');}
      finally {reader.releaseLock();}
    }else{text=await response.text();if(Buffer.byteLength(text)>maxBytes)throw new CarrierError('INVALID_RESPONSE','The carrier returned an unexpectedly large response.');}
    try{return JSON.parse(text);}catch{throw new CarrierError('INVALID_RESPONSE','The carrier returned an unreadable response. Please try again.');}
  }catch(error){
    if(error instanceof CarrierError)throw error;
    if(signal.aborted)throw new CarrierError(options.signal?.aborted?'CANCELLED':'TIMEOUT',options.signal?.aborted?'The rate search was cancelled.':'The carrier took too long to respond. Try again or use its website.');
    throw new CarrierError('NETWORK_ERROR','Could not reach the carrier. Check the internet connection and try again.');
  }
}
