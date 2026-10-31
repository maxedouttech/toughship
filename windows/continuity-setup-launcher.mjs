import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launch} from './launcher.mjs';

function openPage(url){return new Promise((resolve,reject)=>{const child=spawn('explorer.exe',[url],{windowsHide:true,detached:true,stdio:'ignore'});child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});});}
export async function launchStoreBackupSetup({launchApp=launch,openBrowser=openPage,platform=process.platform}={}){
 if(platform!=='win32')throw Error('Store backup device setup is available in the installed Windows app.');
 const address=await launchApp({openBrowser:false}),url=new URL('/witness-status.html?setup=1',address);
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password)throw Error('ShipSimple did not confirm this PC’s local setup address.');
 await openBrowser(url.href);return url.href;
}
async function failure(message){if(process.platform!=='win32'){console.error(message);return;}await new Promise(resolve=>{const directory=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0'),script="Add-Type -AssemblyName PresentationFramework; $message=[Console]::In.ReadToEnd(); [System.Windows.MessageBox]::Show($message,'ShipSimple backup device setup','OK','Error') | Out-Null",child=spawn(path.join(directory,'powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Command','[Console]::InputEncoding=[Text.Encoding]::UTF8; '+script],{windowsHide:true,env:{...process.env,PSModulePath:path.join(directory,'Modules')},stdio:['pipe','ignore','ignore']});child.on('error',resolve);child.on('exit',resolve);child.stdin.on('error',()=>{});child.stdin.end(message);});}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{await launchStoreBackupSetup();}catch(error){await failure(error.message||'Store backup device setup could not open.');process.exitCode=1;}}
