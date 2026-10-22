const FIELD_IDS={name:'counter-sender-name',phone:'counter-sender-phone',street:'counter-sender-street',street2:'counter-sender-street2',city:'counter-sender-city',state:'counter-sender-state',zip:'counter-sender-zip'};
const isObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

export class SenderValidationError extends Error{
  constructor(fields){super(Object.values(fields)[0]||'Check the Customer / sender details.');this.name='SenderValidationError';this.code='INVALID_SENDER';this.status=400;this.fields=fields;this.errors=fields;}
}

/** Customer return details are separate from the store's physical shipping origin. */
export function normalizeSender(input,{allowIncomplete=false}={}){
  if(input===undefined||input===null)return undefined;
  const fields={};
  if(!isObject(input))throw new SenderValidationError({[FIELD_IDS.name]:'Enter the Customer / sender details as plain text.'});
  if(input.address!==undefined&&!isObject(input.address))throw new SenderValidationError({[FIELD_IDS.street]:'Enter the customer return address.'});
  const raw=input.address||{};
  const plain=(value,key,label,max)=>{
    if(value===undefined||value===null)return '';
    if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)){fields[FIELD_IDS[key]]=`Enter ${label} in ${max} characters or fewer using plain text.`;return '';}
    return value.trim().normalize('NFC');
  };
  const name=plain(input.name,'name','the customer name',70),phone=plain(input.phone,'phone','the customer phone number',25);
  let source=[];
  if(raw.streetLines!==undefined){
    if(!Array.isArray(raw.streetLines)||raw.streetLines.length>2)fields[FIELD_IDS.street]='Use one or two lines for the customer return street address.';
    else source=raw.streetLines;
  }
  const street=plain(source[0],'street','the return street address',100),street2=plain(source[1],'street2','the apartment or suite',100);
  const city=plain(raw.city,'city','the return city',80),state=plain(raw.state,'state','the two-letter return state',2).toUpperCase(),postalCode=plain(raw.postalCode,'zip','the return ZIP code',10);
  if(raw.countryCode!==undefined&&raw.countryCode!=='US')fields[FIELD_IDS.street]='Use a United States customer return address for a package sent from this store.';
  if(Object.keys(fields).length)throw new SenderValidationError(fields);
  if(![name,phone,street,street2,city,state,postalCode].some(Boolean))return undefined;
  if(!allowIncomplete){
    if(name.length<2)fields[FIELD_IDS.name]='Enter the customer / sender name.';
    if(!/^\+?[0-9 ()-]{7,25}$/.test(phone)||phone.replace(/\D/g,'').length<8)fields[FIELD_IDS.phone]='Enter the customer / sender phone number, including the area code.';
    if(!street||/^(?:(?:apt|apartment|suite|ste|unit|floor|fl|room|rm|building|bldg)\.?(?=\s|#|\d)\s*#?\s*[\p{L}\p{N}-]+|#\s*[\p{L}\p{N}-]+|\d+(?:st|nd|rd|th)?\s+(?:floor|fl)\.?)$/iu.test(street))fields[FIELD_IDS.street]='Enter the customer return street address on the first address line.';
    if(!city)fields[FIELD_IDS.city]='Enter the customer return city.';
    if(!/^[A-Z]{2}$/.test(state))fields[FIELD_IDS.state]='Enter the two-letter state for the customer return address.';
    if(!/^\d{5}(?:-\d{4})?$/.test(postalCode))fields[FIELD_IDS.zip]='Enter the five-digit or ZIP+4 customer return ZIP code.';
    if(Object.keys(fields).length)throw new SenderValidationError(fields);
  }
  return {name,phone,address:{streetLines:street2?[street,street2]:street?[street]:[],city,state,postalCode,countryCode:'US'}};
}
