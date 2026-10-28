// Shared, local-only mailbox setup rules. No dates, prices or payments are inferred.
export function parseMailboxNumbers(value,{limit=100}={}){
 if(typeof value!=='string'||value.length>5000)throw Error('Enter mailbox numbers in 5,000 characters or fewer.');
 const pieces=value.split(/[,;\r\n]+/).map(s=>s.trim()).filter(Boolean),numbers=[],seen=new Set();
 if(!pieces.length)throw Error('Enter a mailbox number, or a range such as 101-110.');
 const add=number=>{if(number.length>40||/[\u0000-\u001f\u007f-\u009f<>]/u.test(number))throw Error('Use plain mailbox numbers or names, up to 40 characters each.');const key=number.toLocaleLowerCase('en-US');if(seen.has(key))throw Error('Mailbox '+number+' appears more than once. Remove the repeated number.');seen.add(key);numbers.push(number);if(numbers.length>limit)throw Error('Add up to '+limit+' mailboxes at a time.');};
 for(const piece of pieces){const range=piece.match(/^(\d+)\s*[-–]\s*(\d+)$/);if(!range){add(piece.normalize('NFC'));continue;}const start=Number(range[1]),end=Number(range[2]);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||end-start>=limit)throw Error('Use an increasing range of up to '+limit+' numbers, such as 101-110.');const padded=range[1].length>1&&range[1].startsWith('0'),endPadded=range[2].length>1&&range[2].startsWith('0');if((padded||endPadded)&&range[1].length!==range[2].length)throw Error('Keep leading zeros the same length, such as 001-010.');for(let n=start;n<=end;n++)add(padded?String(n).padStart(range[1].length,'0'):String(n));}
 return numbers;
}
export function rentalPeriodLabel(plan){
 const count=plan?.periodCount,unit=plan?.periodUnit;
 if(unit==='months'&&count===1)return 'Every month';if(unit==='months'&&count===3)return 'Every 3 months';if(unit==='months'&&count===6)return 'Every 6 months';if(unit==='months'&&count===12)return 'Every year';
 return count&&['months','days'].includes(unit)?'Every '+count+' '+(count===1?unit.slice(0,-1):unit):'Choose a rental period';
}
export function mailboxSetupState(state){
 const boxes=(state?.mailboxes||[]).filter(b=>b.active),plans=(state?.ratePlans||[]).filter(p=>p.enabled),missing=[...new Set(boxes.filter(b=>!plans.some(p=>p.size===b.size)).map(b=>b.size))];
 return {boxCount:boxes.length,planCount:plans.length,missingSizes:missing,ready:boxes.length>0&&missing.length===0};
}
