import {access,mkdir,open} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {checkOwnedProfilePath,demoEnvironment,home,origin,readProfile,verifyHealth,version} from './demo-profile-config.mjs';

function detach(command,args,options){
  const child=spawn(command,args,{detached:true,...options});
  return new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('spawn',()=>{child.unref();resolve();});
  });
}

async function start(){
  const profile=await readProfile({initialize:true}),{scope}=profile;
  if(!await verifyHealth(scope)){
    const logPath=await checkOwnedProfilePath(scope,'test-counter.log','file',{allowMissing:true});
    const log=await open(logPath,'a');
    try{
      await detach(process.execPath,[path.join(home,'test-server.mjs')],{
        env:demoEnvironment(profile),windowsHide:true,stdio:['ignore',log.fd,log.fd]
      });
    }finally{await log.close();}
    let healthy=false;
    for(let attempt=0;attempt<60;attempt++){
      if(await verifyHealth(scope)){healthy=true;break;}
      await delay(250);
    }
    if(!healthy)throw Error('The Stripe demo could not start. See test-counter.log inside its isolated data folder.');
  }
  console.log('ShipSimple '+version+' Stripe demo ready: '+origin+'/');
  if(process.argv.includes('--server-only'))return;
  const candidates=[];
  for(const base of [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)){
    candidates.push(path.join(base,'Google','Chrome','Application','chrome.exe'),path.join(base,'Microsoft','Edge','Application','msedge.exe'));
  }
  let browser;
  for(const candidate of candidates){try{await access(candidate);browser=candidate;break;}catch{}}
  if(!browser)throw Error('Open '+origin+'/ in Chrome or Edge to use the Stripe demo.');
  const browserData=await checkOwnedProfilePath(scope,'Browser','directory',{allowMissing:true});
  await mkdir(browserData,{recursive:true});
  await checkOwnedProfilePath(scope,'Browser','directory');
  await detach(browser,['--user-data-dir='+browserData,'--no-first-run','--no-default-browser-check',
    '--disable-extensions','--new-window',origin+'/'],{stdio:'ignore'});
}

start().catch(error=>{console.error(error.message);process.exitCode=1;});
