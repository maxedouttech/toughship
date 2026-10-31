import {BackupError} from './backups.mjs';

const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};

/** The parent API owns host/origin/CSRF and bounded body parsing. Every route,
 * including the encrypted download, independently requires manager access. */
export function createBackupApi({backups,security}={}) {
  if(!backups||!security)throw new Error('Backup routes require backup storage and manager security.');
  return {
    async handle(req,res,url,session,payload) {
      const route=url.pathname;
      if(!route.startsWith('/api/backups/'))return false;
      security.requireManager(session);
      const authorizeNow=()=>security.requireManager(session);
      try {
        if(req.method==='GET'&&route==='/api/backups/status'){const result=await backups.status();authorizeNow();json(res,200,result);return true;}
        const download=route.match(/^\/api\/backups\/([a-f0-9-]{36})\/download$/);
        if(req.method==='GET'&&download){if(typeof backups.download!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Use the installed Windows counter to download backups.',409);const result=await backups.download(download[1]);authorizeNow();res.writeHead(200,{'Content-Type':'application/vnd.shipsimple.backup+json','Content-Disposition':`attachment; filename="${result.filename}"`,'Content-Length':result.bytes.length,'Cache-Control':'no-store'});res.end(result.bytes);return true;}
        if(req.method!=='POST'){json(res,404,{code:'BACKUP_ACTION_NOT_FOUND',error:'That backup action is not available.'});return true;}
        const methods={'/api/backups/setup':'setup','/api/backups/create':'create','/api/backups/inspect':'inspect','/api/backups/restore':'stageRestore','/api/backups/copy-settings':'configureCopy','/api/backups/copy':'copyLatest','/api/backups/test-recovery':'testRecovery'};
        const method=methods[route];if(!method){json(res,404,{code:'BACKUP_ACTION_NOT_FOUND',error:'That backup action is not available.'});return true;}
        if(typeof backups[method]!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Use the installed Windows counter to back up or recover local records.',409);
        security.rateLimit?.(session,`backups:${method}`,{limit:['inspect','stageRestore','testRecovery'].includes(method)?8:20,windowMs:15*60*1000});
        const result=await backups[method](payload,{authorizeNow});authorizeNow();json(res,200,result);return true;
      } catch(error) {
        if(!(error instanceof BackupError))throw error;
        json(res,error.status,{code:error.code,error:error.message});return true;
      }
    },
  };
}
