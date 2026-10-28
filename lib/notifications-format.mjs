import {createHash} from 'node:crypto';

export const NOTIFICATIONS_FORMAT='shipsimple-notifications-v1';
export const MAX_NOTIFICATIONS_BYTES=12*1024*1024-65536;
export const MAX_NOTIFICATIONS_PROTECTED_BYTES=16*1024*1024;
export const MAX_NOTIFICATION_MESSAGES=2000;
export const MAX_NOTIFICATION_CONSENTS=2000;
export const NOTIFICATION_KINDS=Object.freeze(['receipt','invoice','package','renewal','delivery']);
export const TEMPLATE_VERSION=1;
export class NotificationsError extends Error{constructor(code,message,status=400){super(message);this.name='NotificationsError';this.code=code;this.status=status;}}
export const notificationFail=(code,message,status)=>{throw new NotificationsError(code,message,status);};
export const notificationDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const clone=value=>structuredClone(value);
export const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
export function notificationId(value){if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))notificationFail('NOTIFICATION_REFERENCE_INVALID','Choose a saved source record.');return value.toLowerCase();}
export function notificationText(value,label,max=150,required=false){if(value===undefined||value===null)value='';if(typeof value!=='string')notificationFail('NOTIFICATION_TEXT_INVALID',`Enter ${label} as plain text.`);value=value.trim().normalize('NFC');if(value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)||required&&!value)notificationFail('NOTIFICATION_TEXT_INVALID',`Enter ${label} in ${max} characters or fewer, without control characters.`);return value;}
export function notificationEmail(value){value=notificationText(value,'one email address',254,true);if(!/^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~.]+@[A-Za-z0-9.-]+$/.test(value))notificationFail('NOTIFICATION_EMAIL_INVALID','Enter one ordinary email address, without a display name, comma or brackets.');const [local,domain]=value.split('@');if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||!domain.includes('.')||domain.split('.').some(label=>!label||label.length>63||!(/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/).test(label)))notificationFail('NOTIFICATION_EMAIL_INVALID','Check the email address. Multiple recipients and quoted addresses are not supported.');return local+'@'+domain.toLowerCase();}
export const emailKey=value=>notificationEmail(value).toLowerCase();
export function notificationRef(value){if(!object(value)||Object.keys(value).some(key=>!['kind','id'].includes(key))||!NOTIFICATION_KINDS.includes(value.kind))notificationFail('NOTIFICATION_SOURCE_INVALID','Choose a receipt, invoice, received package, renewal or saved shipment.');return {kind:value.kind,id:notificationId(value.id)};}
export function notificationKinds(value){if(!Array.isArray(value)||value.length>NOTIFICATION_KINDS.length||new Set(value).size!==value.length||value.some(kind=>!NOTIFICATION_KINDS.includes(kind)))notificationFail('NOTIFICATION_POLICY_INVALID','Choose each email type at most once.');return NOTIFICATION_KINDS.filter(kind=>value.includes(kind));}
export function smtpSettings(input,previous=null){
  if(!object(input)||Object.keys(input).some(key=>!['host','port','username','password','fromEmail','fromName','replyTo'].includes(key)))notificationFail('SMTP_SETTINGS_INVALID','Use the SMTP host, TLS port, login and sender fields only.');
  const host=notificationText(input.host,'the public SMTP hostname',253,true).toLowerCase();if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)||/\.(?:localhost|local|internal|test|invalid)$/.test(host))notificationFail('SMTP_HOST_INVALID','Use your email provider’s public SMTP hostname. Local relays, IP addresses and URLs are not supported.');
  const port=Number(input.port);if(![465,587].includes(port))notificationFail('SMTP_TLS_REQUIRED','Choose TLS port465 or STARTTLS port587. Unencrypted SMTP is not supported.');
  if(previous&&host!==previous.host&&(!input.username||!input.password))notificationFail('SMTP_LOGIN_REQUIRED','The provider hostname changed. Enter its login and app password again; saved credentials are never reused with a different hostname.');
  const username=input.username===''||input.username===undefined?previous?.username:notificationText(input.username,'the SMTP login',254,true),password=input.password===''||input.password===undefined?previous?.password:input.password;
  if(typeof username!=='string'||!username||typeof password!=='string'||!password||password.length>4096||/[\u0000\r\n]/.test(password))notificationFail('SMTP_LOGIN_REQUIRED','Enter the existing email account’s SMTP login and password or app password.');
  return {host,port,secure:port===465,username,password,fromEmail:notificationEmail(input.fromEmail),fromName:notificationText(input.fromName,'the sender name',100,true),replyTo:input.replyTo?notificationEmail(input.replyTo):''};
}
export const smtpFingerprint=settings=>notificationDigest(settings);
export const senderSnapshot=smtp=>smtp?{email:smtp.fromEmail,name:smtp.fromName,replyTo:smtp.replyTo}:null;
export const senderFingerprint=smtp=>notificationDigest(senderSnapshot(smtp));
export function notificationDay(at,timeZone='America/Los_Angeles'){try{const p=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(at));return ['year','month','day'].map(key=>p.find(part=>part.type===key).value).join('-');}catch{notificationFail('NOTIFICATION_DATE_INVALID','The store time zone needs owner review.');}}
