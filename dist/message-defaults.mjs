// Receipt messages contain courtesy text only; the ledger supplies every amount.
export const RECEIPT_MESSAGES=Object.freeze([
 {id:'friendly',name:'Friendly thank-you',text:'Thank you for choosing our store. Please keep this receipt for your records. We look forward to helping you again.'},
 {id:'short',name:'Short thank-you',text:'Thank you for your business. Please keep this receipt for your records.'},
 {id:'shipping',name:'Shipping thank-you',text:'Thank you for shipping with us. Please keep this receipt and your tracking number for your records.'}
]);
export const DEFAULT_RECEIPT_MESSAGE=RECEIPT_MESSAGES[0].text;
