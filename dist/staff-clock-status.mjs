import {breakElapsedMs,formatBreakDuration} from './staff-break-clock.mjs';
export function clockHeaderStatus(staff,elapsedSinceSample=0){
 if(!staff?.current)return {phase:'unknown',text:'Clock status unavailable',button:'Time clock',action:null};
 const shift=staff.current.shift;if(!shift)return {phase:'out',text:'Clocked out',button:'Clock in',action:'in'};
 if(shift.onBreak){const elapsed=breakElapsedMs(shift,staff.asOf,elapsedSinceSample);return {phase:'break',text:elapsed===null?'On break — check time clock':'Break · '+formatBreakDuration(elapsed),button:elapsed===null?'Time clock':'End break',action:elapsed===null?null:'break_end'};}
 if(!Number.isFinite(shift.workedMs))return {phase:'working',text:'Clocked in',button:'Time clock',action:null};
 const minutes=Math.floor(Math.max(0,Number.isFinite(shift.workedMs)?shift.workedMs+Math.max(0,elapsedSinceSample):0)/60000),hours=Math.floor(minutes/60);return {phase:'working',text:'Working · '+(hours?hours+' hr ':'')+(minutes%60)+' min',button:'Time clock',action:null};
}
export const clockEmployeeKey=staff=>{const p=staff?.current;return p?JSON.stringify([p.id,p.name,p.role,p.signInKey]):null;};
