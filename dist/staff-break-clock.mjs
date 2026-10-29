// The server supplies the saved break start and sample time. Browser wall-clock
// settings never decide when a recorded break began.
export function breakElapsedMs(shift,asOf,elapsedSinceSample=0){
  if(shift?.onBreak!==true||!Number.isSafeInteger(shift.breakStartedAt)||!Number.isSafeInteger(asOf)||!Number.isFinite(elapsedSinceSample))return null;
  return Math.max(0,asOf-shift.breakStartedAt+Math.max(0,elapsedSinceSample));
}
export function formatBreakDuration(milliseconds){
  const seconds=Math.floor(Math.max(0,Number.isFinite(milliseconds)?milliseconds:0)/1000),minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60),tail=String(seconds%60).padStart(2,'0')+' sec';
  return hours?`${hours} hr ${String(minutes%60).padStart(2,'0')} min ${tail}`:`${minutes} min ${tail}`;
}
