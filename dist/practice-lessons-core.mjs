// Teaching progress only. This module cannot create a sale, charge or device job.
export const PRACTICE_LESSONS=Object.freeze([
  {id:'items',title:'Add two products',icon:'barcode',time:'1 minute'},
  {id:'cash',title:'Take cash & give change',icon:'cash',time:'1 minute'},
  {id:'unfinished',title:'Come back to a sale',icon:'receipt',time:'1 minute'},
  {id:'package',title:'Receive & hand back a package',icon:'parcel',time:'1 minute'},
  {id:'mailbox',title:'Rent & renew a mailbox',icon:'mailbox',time:'2 minutes'},
]);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export function initialLessonProgress(){return {revision:0,active:null,done:[],cartId:null,cashCartId:null,unfinishedCartId:null,closedConfirmed:false,packageId:null,leaseId:null,rentalChargeId:null,renewalChargeId:null,rentalPaid:false,renewalPaid:false,selfReported:[]};}
export function lessonCommand(state,input){
  if(!input||Object.keys(input).some(key=>!['action','lessonId','expectedRevision'].includes(key))||input.expectedRevision!==state.revision)throw Object.assign(Error('The practice step changed. Show the current lesson and try again.'),{code:'PRACTICE_LESSON_CHANGED',status:409});
  if(input.action==='start'&&PRACTICE_LESSONS.some(item=>item.id===input.lessonId)){state.active=input.lessonId;state.done=state.done.filter(id=>id!==input.lessonId);if(input.lessonId==='unfinished'){state.unfinishedCartId=null;state.closedConfirmed=false;}if(input.lessonId==='package')state.packageId=null;if(input.lessonId==='cash')state.cashCartId=state.cartId;if(input.lessonId==='mailbox'){state.renewalChargeId=null;state.renewalPaid=false;}}
  else if(input.action==='resume'&&input.lessonId===state.active){}
  else if(input.action==='stop')state.active=null;
  else if(input.action==='closed'&&state.active==='unfinished'&&uuid(state.unfinishedCartId)){state.closedConfirmed=true;if(!state.selfReported.includes('closed-register'))state.selfReported.push('closed-register');}
  else throw Object.assign(Error('Choose a current practice lesson.'),{code:'PRACTICE_LESSON_ACTION',status:400});state.revision++;return state;
}
export function observeLessonOutcome(state,{method,path,body,staffId,samples}){
  if(!state.active||!body||typeof body!=='object')return;const before=JSON.stringify(state),done=id=>{if(!state.done.includes(id))state.done.push(id);};
  const cart=body.cart||body,hasProducts=value=>Array.isArray(value?.lines)&&samples.itemIds.every(id=>value.lines.some(line=>line.itemId===id&&line.quantity===1));
  if(/^\/api\/register\/carts(?:\/|$)/.test(path)&&uuid(cart.id)&&cart.status==='open'&&hasProducts(cart)){
    if(state.active==='items'){state.cartId=cart.id;done('items');}
    if(state.active==='cash')state.cashCartId=cart.id;
    if(state.active==='unfinished'){if(!state.unfinishedCartId)state.unfinishedCartId=cart.id;else if(state.closedConfirmed&&method==='GET'&&path==='/api/register/carts/'+state.unfinishedCartId&&cart.id===state.unfinishedCartId)done('unfinished');}
  }
  if(state.active==='cash'&&(/\/pay$/.test(path)||method==='GET'&&/^\/api\/register\/sales\//.test(path))&&uuid(body.id)&&body.cartId===state.cashCartId&&hasProducts(body)&&body.actor?.staffId===staffId&&body.payment?.status==='paid'&&body.totalCents===300&&body.tenderedCents===500&&body.changeCents===200&&body.tenders?.length===1&&body.tenders[0].method==='cash')done('cash');
  const parcel=body.package;if(state.active==='package'&&parcel?.trackingNumber===samples.trackingNumber&&uuid(parcel.id)){if(!state.packageId&&method==='POST'&&path==='/api/mail-services/packages')state.packageId=parcel.id;if(parcel.id===state.packageId&&parcel.status==='picked_up'&&/\/pickup$/.test(path))done('package');}
  if(state.active==='mailbox'){
    if(method==='POST'&&path==='/api/mail-services/leases'&&body.lease?.mailboxId===samples.mailboxId&&uuid(body.lease.id)&&body.charge?.amountCents===500){state.leaseId=body.lease.id;state.rentalChargeId=body.charge.id;}
    if(path==='/api/mail-services/leases/'+state.leaseId+'/renew'&&body.lease?.id===state.leaseId&&body.charge?.kind==='renewal'&&body.charge?.amountCents===500)state.renewalChargeId=body.charge.id;
    const charge=body.charge;if(charge?.recordId===state.leaseId&&charge.status==='paid'&&charge.amountCents===500&&uuid(charge.saleId)&&/\/confirm-payment$/.test(path)){if(charge.id===state.rentalChargeId)state.rentalPaid=true;if(charge.id===state.renewalChargeId&&state.rentalPaid){state.renewalPaid=true;done('mailbox');}}
  }
  if(JSON.stringify(state)!==before)state.revision++;
}
export function lessonView(state){
  const id=state.active,complete=!!id&&state.done.includes(id),details=PRACTICE_LESSONS.find(item=>item.id===id);let instruction='Choose a short lesson. You can stop at any time.',action=null;
  if(id==='items'){instruction='In the Register, add one Practice tape and one Practice marker. Type each sample barcode and press Enter, or tap the items.';action='register';}
  if(id==='cash'){instruction='Use the two sample products ($3.00 total). Enter $5.00 cash received, finish the pretend cash sale, then check the $2.00 change.';action='register';}
  if(id==='unfinished'){instruction=!state.unfinishedCartId?'Start a sample sale and add Practice tape and Practice marker.':!state.closedConfirmed?'Close the Register. Then confirm below that you practiced leaving the sale unfinished.':'Reopen your original sample sale. Its two items should still be there.';action=!state.unfinishedCartId?'new-sale':state.closedConfirmed?'resume-sale':'confirm-closed';}
  if(id==='package'){instruction=state.packageId?'Open your saved sample package, choose Pick up, and record the sample customer collecting it. Identity checks here are pretend.':'Open Incoming packages, choose Receive a package, and enter the sample tracking number, customer and shelf shown below.';action='packages';}
  if(id==='mailbox'){instruction=!state.leaseId?'Rent sample mailbox 101 to Sample Customer. The sample monthly plan costs $5.00.':!state.rentalPaid?'Choose Pay in register. Record $5.00 pretend cash, then return to the rental so the original payment is linked.':!state.renewalChargeId?'Choose Renew rental on your original sample mailbox. Prepare its $5.00 renewal payment.':'Pay the $5.00 renewal in the Register, then return to your original rental. Sample paperwork is not a real compliance review.';action='mailboxes';}
  if(complete){instruction='Practice step completed. No real money, postage, package handover or equipment check occurred.';action=null;}
  return {...structuredClone(state),title:details?.title||'Practice lessons',icon:details?.icon||'help',instruction,action,complete,evidence:state.selfReported.length?'Canonical sample records + explicitly confirmed navigation':'Canonical sample records only',certifiesEquipment:false,certifiesCompliance:false};
}
