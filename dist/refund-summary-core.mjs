const whole=value=>Number.isSafeInteger(value)&&value>=0;
function summary(record){
 if(!record?.refundPage)return null;
 const value=record.refundSummary,lines=record.lines||[],fail=()=>{throw Error('The saved refund totals need review. Reopen the original receipt before recording another refund.');};
 if(!value||!whole(value.count)||!whole(value.totalCents)||value.count!==record.refundPage.total||!Array.isArray(value.lines)||value.lines.length!==lines.length||new Set(value.lines.map(row=>row.lineId)).size!==value.lines.length)fail();
 let total=0;for(const row of value.lines){const original=lines.find(line=>line.id===row.lineId);if(!original||!['quantity','subtotalCents','taxCents','totalCents'].every(key=>whole(row[key]))||row.quantity>original.quantity||row.subtotalCents+row.taxCents!==row.totalCents||row.taxCents>original.taxCents||row.subtotalCents>original.subtotalCents)fail();total+=row.totalCents;}
 if(!whole(total)||total!==value.totalCents)fail();return value;
}
export function refundedQuantity(record,lineId){const complete=summary(record);if(complete)return complete.lines.find(row=>row.lineId===lineId)?.quantity??0;return (record?.refunds||[]).flatMap(saved=>saved.lines||[]).filter(saved=>saved.lineId===lineId).reduce((total,saved)=>total+saved.quantity,0);}
export function refundedTotalCents(record){const complete=summary(record);return complete?complete.totalCents:(record?.refunds||[]).reduce((total,row)=>total+row.totalCents,0);}
