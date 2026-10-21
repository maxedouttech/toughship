// Reuse the synthetic saved shipment from counter-ops-browser. Never call a real printer.
async page=>{
  await page.goto('http://127.0.0.1:4196');await page.locator('#packing-section').waitFor();
  await page.evaluate(async()=>{const data=await(await fetch('/api/shipments')).json();document.dispatchEvent(new CustomEvent('shipsimple:receipt-open',{detail:{jobId:data.shipments[0].id}}));window.print=()=>{};});await page.locator('#customer-receipt .receipt-charges').waitFor();
  for(const paper of ['letter','4x6']){await page.locator('#receipt-paper').selectOption(paper);await page.locator('#customer-receipt-dialog').getByRole('button',{name:'Print / save PDF',exact:true}).click();await page.emulateMedia({media:'print'});await page.pdf({path:'output/playwright/customer-receipt-'+paper+'.pdf',preferCSSPageSize:true,printBackground:true});await page.emulateMedia({media:'screen'});}
  return {rendered:['letter','4x6'],physicalPrints:0};
}
