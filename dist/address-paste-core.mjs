const US=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const CA=new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' '));
const fail=message=>{throw Error(message);};
export function parsePastedAddress(raw,{sender=false}={}){
  if(typeof raw!=='string'||raw.length>4000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/u.test(raw))fail('Paste one address using ordinary text, up to 4,000 characters.');
  const lines=raw.split(/\r?\n/).map(v=>v.trim().replace(/[\t ]+/g,' ')).filter(Boolean);
  if(lines.length<2||lines.length>12||lines.some(v=>v.length>180))fail('Paste one complete US or Canadian address, with a city, state or province, and postal code.');
  let country='',phone='',email='',locality=null;const rest=[];
  for(const line of lines){
    if(/^(?:USA?|UNITED STATES(?: OF AMERICA)?)$/i.test(line)){if(country&&country!=='US')fail('This pasted text contains more than one country.');country='US';continue;}
    if(/^CANADA$/i.test(line)){if(country&&country!=='CA')fail('This pasted text contains more than one country.');country='CA';continue;}
    const emailMatch=line.replace(/^e-?mail\s*:\s*/i,'');if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailMatch)){if(email)fail('There is more than one email. Keep the one for this person.');email=emailMatch;continue;}
    const phoneMatch=line.replace(/^(?:phone|telephone|tel|mobile|cell)\s*[:.]?\s*/i,'');if(/^\+?[\d ().-]{7,25}$/.test(phoneMatch)&&[10,11].includes(phoneMatch.replace(/\D/g,'').length)){if(phone)fail('There is more than one phone number. Keep the one for this person.');phone=phoneMatch.replaceAll('.','-');continue;}
    const us=line.match(/^(.+?)[, ]+([A-Za-z]{2})\s+(\d{5})(?:[- ]?(\d{4}))?$/),ca=line.match(/^(.+?)[, ]+([A-Za-z]{2})\s+([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])\s?(\d[ABCEGHJ-NPRSTV-Z]\d)$/i);
    const place=us&&US.has(us[2].toUpperCase())?{city:us[1].replace(/,\s*$/,''),state:us[2].toUpperCase(),postalCode:us[3]+(us[4]?'-'+us[4]:''),countryCode:'US'}:ca&&CA.has(ca[2].toUpperCase())?{city:ca[1].replace(/,\s*$/,''),state:ca[2].toUpperCase(),postalCode:(ca[3]+' '+ca[4]).toUpperCase(),countryCode:'CA'}:null;
    if(place){if(locality)fail('This looks like two addresses. Paste only the sender or only the recipient.');locality=place;continue;}
    rest.push(line);
  }
  if(!locality)fail('Include a city, two-letter state or province, and ZIP or postal code on one line, for example Modesto, CA 95354.');
  if(country&&country!==locality.countryCode)fail('The country and postal code do not match. Check this address.');
  if(sender&&locality.countryCode!=='US')fail('The customer return address currently needs a United States address. Enter the actual US return address in the sender fields.');
  const streetIndex=rest.findIndex(v=>/^\d+[A-Za-z0-9/-]*\s+\S|^P\.?\s*O\.?\s+BOX\s+\S/i.test(v));
  if(streetIndex<0)fail('Include a street number and street name, or a PO Box. Use the individual fields if the street format is different.');
  const headers=rest.slice(0,streetIndex),streetLines=rest.slice(streetIndex);
  if(headers.length>2||streetLines.length>2||streetLines.length===2&&!/^(?:APT\.?|APARTMENT|UNIT|SUITE|STE\.?|#|FLOOR|FL\.?|BUILDING|BLDG\.?)\s*\S/i.test(streetLines[1]))fail('The name, company or apartment lines are unclear. Keep one name, an optional company, one street, and an optional apartment or suite.');
  const contact={name:headers[0]||'',company:headers[1]||'',phone,email},address={...locality,streetLines};
  if(sender&&contact.company)fail("The sender form has one name field. Paste the person's name and return address without a separate company line.");
  if(contact.name.length>70||contact.company.length>70||contact.email.length>100||address.city.length>80||streetLines.some(v=>v.length>100))fail('One address field is too long. Use the individual fields to enter the complete correct details.');
  return {contact,address,missing:['name','phone'].filter(k=>!contact[k]),notice:'Check every field, especially apartment or suite. This fills the form; it does not verify delivery or save a contact.'};
}
export function pastedAddressFields(parsed,previous={}){
  const samePerson=!parsed.contact.name;
  return {name:parsed.contact.name||(samePerson?previous.name||'':''),phone:parsed.contact.phone||(samePerson?previous.phone||'':''),company:parsed.contact.company||(samePerson?previous.company||'':''),email:parsed.contact.email||(samePerson?previous.email||'':''),street:parsed.address.streetLines[0],unit:parsed.address.streetLines[1]||'',city:parsed.address.city,state:parsed.address.state,postalCode:parsed.address.postalCode,countryCode:parsed.address.countryCode};
}

// Saved profiles already have separate name, company, email and phone fields.
// Parse just the address, leaving the comma in "City, ST 12345" intact.
export function savedSenderFields(profile) {
  const contact = {name:profile.name || '', phone:(profile.phone || '').replaceAll('.', '-')};
  const incomplete = {...contact, street:'', unit:'', city:'', state:'', postalCode:''};
  const address = String(profile.address || '').replace(/,\s*(?!\s*[a-z]{2}\s+\d{5}\b)/gi, '\n');
  try {
    const parsed = parsePastedAddress(address, {sender:true});
    if (Object.values(parsed.contact).some(Boolean)) return incomplete;
    return {...pastedAddressFields(parsed), ...contact};
  } catch {
    return incomplete;
  }
}
