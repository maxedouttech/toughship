/** Actual email-engine status only. No legacy mailbox queue or assumed delivery. */
export function mailEmailStatus(value,kind='package'){
 const label=kind==='renewal'?'renewal reminders':'package notices',settings=value?.settings;
 if(!settings||typeof settings.connected!=='boolean'||typeof settings.sendingEnabled!=='boolean')return 'Email status could not be checked. Open Customer emails to review it, or contact the customer using the store’s usual method.';
 if(value.testOnly===true||settings.testOnly===true)return 'Test email workspace only. No real customer email is delivered.';
 if(!settings.connected)return 'Customer email is not connected. Ask the owner to set up email, or contact the customer using the store’s usual method.';
 if(!settings.sendingEnabled)return 'The email connection was checked, but the owner has switched sending off. Contact the customer using the store’s usual method.';
 if(settings.automaticKinds?.includes(kind)&&settings.approvedTemplates?.includes(kind))return 'Automatic '+label+' are on for customers with the required saved email permission. Open Customer emails to check the actual message status.';
 return 'Email sending is on. Automatic '+label+' are off. Open Customer emails to prepare and review a permitted message.';
}
