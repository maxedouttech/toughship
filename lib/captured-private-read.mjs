import {createHash} from 'node:crypto';
export class CapturedPrivateReadError extends Error{constructor(code,message,status=409){super(message);this.name='CapturedPrivateReadError';this.code=code;this.status=status;}}
/** Only bounded, already validated private families use this guard. Financial
 * originals use their captured Reader/head instead. Models replace state on
 * commit; a byte-identical no-op replacement keeps the original read valid. */
export function capturePrivateRead(getState,{maxBytes}={}){
 if(typeof getState!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<2)throw TypeError('A private snapshot needs its validated bounded model.');let observed=getState(),invalid=false;
 const changed=()=>new CapturedPrivateReadError('SOURCE_SNAPSHOT_CHANGED','Saved private records changed. Review the current records before continuing.');
 const digest=value=>{if(!value||typeof value!=='object'||value.settings&&value.catalog&&value.sales)throw new CapturedPrivateReadError('SOURCE_SNAPSHOT_INVALID','This read needs a bounded private family, not a full financial projection.',503);const json=JSON.stringify(value);if(Buffer.byteLength(json)>maxBytes)throw new CapturedPrivateReadError('SOURCE_SNAPSHOT_INVALID','The private snapshot exceeds its validated bound.',503);return createHash('sha256').update(json).digest('hex');},original=digest(observed),guard={};
 Object.defineProperties(guard,{digest:{value:original},assertCurrent:{value(){if(invalid)throw changed();const current=getState();if(current!==observed){if(digest(current)!==original){invalid=true;throw changed();}observed=current;}return true;}}});return Object.freeze(guard);
}
