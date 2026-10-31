import {spawn} from 'node:child_process';
import {once} from 'node:events';
const modes=['stations','recovery','notifications','clock','customers','extras','contacts','downloads'],failed=[];
async function cohort(mode){const child=spawn(process.execPath,['tests/audit270-mail-run.mjs'],{windowsHide:true,env:{...process.env,AUDIT270_MAIL_MODE:mode},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>output+=v);const[code]=await once(child,'exit');console.log(mode+': '+output.trim());if(code!==0)failed.push(mode);}
for(let index=0;index<modes.length;index+=3)await Promise.all(modes.slice(index,index+3).map(cohort));
const report=spawn(process.execPath,['tests/audit270-mail-report.mjs'],{windowsHide:true,stdio:'inherit'});const[reportCode]=await once(report,'exit');process.exitCode=failed.length||reportCode?1:0;
