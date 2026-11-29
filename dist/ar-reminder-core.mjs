function escapeHtml(value){
  return String(value??'')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}

function money(cents){
  const n=Number.isSafeInteger(cents)?cents:0;
  return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
}

export function buildArReminderNotice({business={},invoice={},today=''}={}){
  const asOf=today||new Date().toISOString().slice(0,10);
  const dueDate=invoice.dueDate||'';
  let daysPastDue=0;
  if(dueDate&&/^\d{4}-\d{2}-\d{2}$/.test(dueDate)&&dueDate<asOf){
    const diff=Date.parse(asOf+'T00:00:00Z')-Date.parse(dueDate+'T00:00:00Z');
    if(Number.isFinite(diff))daysPastDue=Math.max(1,Math.floor(diff/86400000));
  }

  let tier='upcoming',heading='Payment Reminder',lead='';
  if(daysPastDue>60){
    tier='final_90';
    heading='Past-Due Balance — Final Reminder';
    lead=`Our records show invoice ${invoice.number} is now ${daysPastDue} days past due. Please remit payment promptly or contact us right away to arrange settlement.`;
  }else if(daysPastDue>30){
    tier='second_60';
    heading='Second Payment Reminder';
    lead=`Invoice ${invoice.number} is ${daysPastDue} days past due. If you have already submitted payment, please let us know so we can match it to your account.`;
  }else if(daysPastDue>=1){
    tier='friendly_30';
    heading='Friendly Payment Reminder';
    lead=`Just a friendly reminder that invoice ${invoice.number} is ${daysPastDue} day${daysPastDue===1?'':'s'} past its due date (${dueDate}).`;
  }else{
    lead=dueDate
      ? `This is a courtesy summary of your open invoice ${invoice.number}, due on ${dueDate}.`
      : `This is a courtesy summary of your open invoice ${invoice.number}.`;
  }

  const storeName=business.businessName||business.name||'ShipSimple';
  const contactBits=[business.origin?.contact?.phone||business.phone,business.origin?.contact?.email||business.email].filter(Boolean).join(' · ');
  const customerName=invoice.customer?.name||'Valued Customer';
  const balance=money(invoice.balanceCents);
  const subject=`${heading}: Invoice ${invoice.number} (${balance}) — ${storeName}`;

  const bodyLines=[
    `Hello ${customerName},`,
    '',
    lead,
    '',
    `Invoice number: ${invoice.number}`,
    `Issued date: ${invoice.issuedDate||'—'}`,
    ...(dueDate?[`Due date: ${dueDate}`]:[]),
    `Invoice total: ${money(invoice.totalCents)}`,
    `Amount paid: ${money(invoice.paidCents||0)}`,
    `Remaining balance: ${balance}`,
    '',
    `Please stop by the counter or contact ${storeName}${contactBits?` (${contactBits})`:''} to take care of this balance.`,
    '',
    `Thank you,`,
    storeName,
  ];
  const body=bodyLines.join('\n');

  const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title>
<style>
body{font-family:'Segoe UI',Arial,sans-serif;color:#1b2c33;margin:20mm;max-width:170mm;line-height:1.55;font-size:13px}
h1{font-size:20px;margin:0 0 4px}
.sub{color:#526871;margin:0 0 18px;border-bottom:2px solid #1b2c33;padding-bottom:8px}
.badge{display:inline-block;padding:4px 10px;border-radius:4px;font-weight:700;font-size:12px;background:${daysPastDue>30?'#fde8e4':'#eef5f3'};color:${daysPastDue>30?'#8d2a16':'#15574a'};margin-bottom:14px}
table{width:100%;border-collapse:collapse;margin:16px 0}
td{padding:8px 10px;border-bottom:1px solid #d7e2e6}
td:last-child{text-align:right;font-weight:700}
.total td{font-size:15px;border-top:2px solid #1b2c33;border-bottom:2px solid #1b2c33}
.foot{margin-top:24px;font-size:11px;color:#526871;border-top:1px dashed #9fb3ba;padding-top:10px}
</style></head><body>
<h1>${escapeHtml(storeName)}</h1>
<p class="sub">${escapeHtml(contactBits||'Account Billing Notice')} · Date: ${escapeHtml(asOf)}</p>
<span class="badge">${escapeHtml(heading)}</span>
<p>Hello ${escapeHtml(customerName)},</p>
<p>${escapeHtml(lead)}</p>
<table>
<tr><td>Invoice number</td><td>${escapeHtml(invoice.number)}</td></tr>
<tr><td>Issued date</td><td>${escapeHtml(invoice.issuedDate||'—')}</td></tr>
${dueDate?`<tr><td>Due date</td><td>${escapeHtml(dueDate)}</td></tr>`:''}
<tr><td>Invoice total</td><td>${escapeHtml(money(invoice.totalCents))}</td></tr>
<tr><td>Amount paid</td><td>${escapeHtml(money(invoice.paidCents||0))}</td></tr>
<tr class="total"><td>Remaining balance due</td><td>${escapeHtml(balance)}</td></tr>
</table>
<p>Please visit our counter or reach out to ${escapeHtml(storeName)}${contactBits?` at ${escapeHtml(contactBits)}`:''} to settle this balance.</p>
<p>Thank you for your business,<br><strong>${escapeHtml(storeName)}</strong></p>
<p class="foot">This printed notice reflects local saved register records as of ${escapeHtml(asOf)}. No automated message was sent.</p>
</body></html>`;

  return {tier,heading,daysPastDue,subject,body,html};
}
