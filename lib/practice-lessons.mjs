import {createHash} from 'node:crypto';
import {initialLessonProgress,lessonCommand,observeLessonOutcome,lessonView,PRACTICE_LESSONS} from '../dist/practice-lessons-core.mjs';
const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));return true;};
export function createPracticeLessons({security,samples}){
  const sessions=new WeakMap();
  function person(session){const p=session?.counterPermissionCheckNow?.('counter');if(p?.then)p.catch?.(()=>{});if(!p||p.kind!=='staff'||p.authenticated!==true||p.then)throw Object.assign(Error('Sign in to practice before opening a lesson.'),{status:401,code:'PRACTICE_LESSON_SIGN_IN'});return {id:p.staffId,viewer:{id:p.staffId,signInKey:createHash('sha256').update(JSON.stringify(['staff-view-v1',p.authGeneration])).digest('hex'),role:p.role,policyRevision:p.policyRevision??null},key:JSON.stringify([p.staffId,p.role,p.signedInAt,p.authGeneration,p.authVersion,p.policyRevision,p.permissions])};}
  function capture(session){const original=person(session);let people=sessions.get(session);if(!people){people=new Map();sessions.set(session,people);}if(!people.has(original.id))people.set(original.id,initialLessonProgress());const progress=people.get(original.id);return {progress,staffId:original.id,viewer:original.viewer,check(){if(person(session).key!==original.key)throw Object.assign(Error('The person practicing changed. Open the lesson again.'),{status:409,code:'PRACTICE_LESSON_PERSON_CHANGED'});}};}
  return {
    observe(req,res,url,session){
      if(!/^\/api\/(?:register\/(?:carts|sales)|mail-services\/packages|mail-services\/leases|mail-services\/charges)(?:\/|$)/.test(url.pathname))return;let scope;try{scope=capture(session);}catch{return;}
      const end=res.end;res.end=function(body,...args){res.end=end;if(res.statusCode===200&&(typeof body==='string'||Buffer.isBuffer(body))&&Buffer.byteLength(body)<=2*1024*1024){try{const value=JSON.parse(String(body));observeLessonOutcome(scope.progress,{method:req.method,path:url.pathname,body:value,staffId:scope.staffId,samples});}catch{}}return end.call(this,body,...args);};
    },
    async handle(req,res,url,session){
      if(url.pathname!=='/api/practice/lessons')return false;try{const scope=capture(session);
        if(req.method==='POST'){security.assertMutation(req,session);const parts=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw Object.assign(Error('Choose one short practice action.'),{status:413});parts.push(chunk);}scope.check();let input;try{input=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Object.assign(Error('Choose a practice lesson.'),{status:400});}lessonCommand(scope.progress,input);}
        else if(req.method!=='GET')return send(res,405,{error:'Use the current practice lesson.'});scope.check();return send(res,200,{viewer:scope.viewer,lessons:PRACTICE_LESSONS,progress:lessonView(scope.progress),samples,practiceOnly:true,certifiesEquipment:false,certifiesCompliance:false});
      }catch(error){return send(res,error.status||500,{error:error.message,code:error.code||'PRACTICE_LESSON_FAILED'});}
    },
  };
}
