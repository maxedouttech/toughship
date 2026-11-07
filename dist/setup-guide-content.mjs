// Plain guide copy only. Saved readiness and owner permissions come from the app.
export const SETUP_GUIDE_STEPS=Object.freeze([
 {
  id:'welcome',label:'Welcome',title:'Let’s get your store ready',
  copy:'One small step at a time. We’ll show what to enter and keep track of what still needs attention.',
  art:'./setup-art/welcome.svg',
  alt:'A store attendant behind a counter with parcels, a register, a label printer and mailbox doors.',
  caption:'Set up the first PC here, or connect this PC to a store that is already set up.'
 },
 {
  id:'store',label:'Your store',title:'Your store name and address',
  copy:'Enter the store’s return address and a contact person, then choose an owner PIN to protect setup.',
  art:'./setup-art/store.svg',
  alt:'A storefront and address pin beside a shield and key.',
  caption:'Use at least 6 digits for an owner PIN, or a passphrase with at least 10 characters.'
 },
 {
  id:'register',label:'Prices & tax',title:'Review prices and tax',
  copy:'Markup is added to the carrier’s cost. Save the store’s approved tax choices before taking payments.',
  art:'./setup-art/prices.svg',
  alt:'A parcel and price adjustment lead to a register and receipt.',
  caption:'Example: 20% markup adds $2 to a $10 carrier cost before fees and tax; it is not a 20% profit margin.',
  actionLabel:'Set up tax and payment choices',action:'register'
 },
 {
  id:'shipping',label:'Shipping',title:'How will you get shipping prices?',
  copy:'Keep using the store’s carrier websites for now, or connect approved carrier accounts for automatic rates and labels.',
  art:'./setup-art/shipping.svg',
  alt:'A package branches to a website window or a connected shipping network.',
  caption:'Website logins stay on the carrier sites; automatic shipping needs a separate approved account connection.',
  actionLabel:'Connect automatic shipping',action:'shipping'
 },
 {
  id:'printer',label:'Label printer',title:'Let’s check your label printer',
  copy:'Load 4 × 6 labels and choose this PC’s Zebra printer, then print and inspect its test label.',
  art:'./setup-art/printer.svg',
  alt:'A roll-label printer with a tall shipping label, measurement arrows and connection symbols.',
  caption:'Each register uses its own printer, and a 4 × 6 label is 4 inches wide and 6 inches tall.',
  actionLabel:'Set up this printer',action:'printer'
 },
 {
  id:'extras',label:'Products & mailboxes',title:'What else does your store offer?',
  copy:'Add retail items if you sell products, or add mailbox numbers if you rent mailboxes. You can return to these later.',
  art:'./setup-art/extras.svg',
  alt:'Packing supplies on a retail shelf next to a bank of mailbox doors.',
  caption:'Products and mailbox rentals are optional; adding mailbox numbers builds the mailbox wall automatically.'
 },
 {
  id:'backups',label:'Backups',title:'Keep a safe copy of your records',
  copy:'Choose a backup folder on a separate drive and save your first encrypted copy.',
  art:'./setup-art/backups.svg',
  alt:'A computer sends a protected document to a separate storage drive.',
  caption:'Keep the backup password safe and separate from the backup file; you’ll need it to restore that copy.',
  actionLabel:'Set up a backup',action:'backups'
 },
 {
  id:'finish',label:'Review',title:'Here’s where your setup stands',
  copy:'Review the saved checks below. Anything that still needs attention stays on your list, so you can finish it later.',
  art:'./setup-art/registers.svg',
  alt:'Linked register computers, each with a separate nearby label printer.',
  caption:'Saved setup does not prove live account access or that a printer is working right now.'
 }
].map(step=>Object.freeze(step)));
