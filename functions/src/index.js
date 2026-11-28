import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import nodemailer from 'nodemailer';
import {randomBytes} from 'node:crypto';
import { db, auth, queueMail, seedData, hash } from './store.js';
import { allowedTransition, DEFAULTS } from './domain.js';
import { runMonitor } from './monitor.js';
const OPENAI=defineSecret('OPENAI_API_KEY'),SMTP=defineSecret('SMTP_PASSWORD');
const USER=defineString('SMTP_USER'),URL=defineString('APP_URL'),MODEL=defineString('OPENAI_MODEL',{default:'gpt-4.1-mini'});
const region='europe-west1';
const fail=(code,message)=>{throw new HttpsError(code,message);};
const text=(value,max=3000)=>typeof value==='string'?value.trim().slice(0,max):'';
async function member(request){
 if(!request.auth)fail('unauthenticated','Please sign in.');
 const s=await db.doc(`users/${request.auth.uid}`).get();
 if(!s.exists||!s.data().enabled||((s.data().validAfter??0)>(request.auth.token?.auth_time??0)))fail('permission-denied','This account is not provisioned or is disabled.');
 return{uid:s.id,...s.data()};
}
const admin=u=>{if(u.role!=='admin')fail('permission-denied','Administrator access required.');};
async function event(ref,actor,kind,message,extra={}){
 await ref.collection('events').add({at:Date.now(),actor,kind,text:message,...extra});
}
async function invitation(user,actor){
 const link=await auth.generatePasswordResetLink(user.email,{url:`${URL.value()}/login`});
 const id=`invite-${user.uid}-${Date.now()}`;
 await queueMail(id,user.email,'Your GridWatch invitation',`Hello ${user.displayName},\nYou have been invited to GridWatch as ${user.role}.\nSet your password using this link:\n${link}\nThen sign in at ${URL.value()}/login\nIf the link expires, request a new invitation from an administrator.`);
 await db.doc(`users/${user.uid}`).update({invitedAt:Date.now(),invitedBy:actor});
}
export const api=onCall({region,secrets:[OPENAI],timeoutSeconds:300,memory:'512MiB',maxInstances:5},async request=>{
 const u=await member(request),d=request.data??{},action=d.action;
 switch(action){
 case 'completeLogin':
  if(!u.acceptedAt)await db.doc(`users/${u.uid}`).update({acceptedAt:Date.now()});
  return{ok:true};
 case 'invite':{
  admin(u);const email=text(d.email,254).toLowerCase(),displayName=text(d.displayName,100),role=d.role;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!displayName||!['admin','technician'].includes(role))fail('invalid-argument','Enter a valid name, email and role.');
  let existing;
  try{existing=await auth.getUserByEmail(email);}catch(e){if(e.code!=='auth/user-not-found')throw e;}
  if(existing)fail('already-exists','An account already exists. Resend its invitation from the users list, or review it in Firebase Authentication.');
  const account=await auth.createUser({email,displayName,password:randomBytes(48).toString('base64url')});
  const profile={uid:account.uid,email,displayName,role,enabled:true,createdAt:Date.now(),invitedAt:null,acceptedAt:null,validAfter:Math.floor(Date.now()/1000),invitedBy:u.uid};
  try{await db.doc(`users/${account.uid}`).create(profile);await auth.setCustomUserClaims(account.uid,{role});}
  catch(e){await auth.deleteUser(account.uid);throw e;}
  await invitation(profile,u.uid);return{ok:true};
 }
 case 'resendInvite':{
  admin(u);const s=await db.doc(`users/${text(d.uid,128)}`).get();
  if(!s.exists||!s.data().enabled)fail('not-found','Active user not found.');
  await invitation({uid:s.id,...s.data()},u.uid);return{ok:true};
 }
 case 'setEnabled':{
  admin(u);const uid=text(d.uid,128);
  if(uid===u.uid)fail('failed-precondition','You cannot deactivate your own account.');
  if(typeof d.enabled!=='boolean')fail('invalid-argument','enabled must be a boolean.');
  const ref=db.doc(`users/${uid}`),s=await ref.get();if(!s.exists)fail('not-found','User not found.');
  if(!d.enabled){await db.runTransaction(async tx=>{const actor=await tx.get(db.doc(`users/${u.uid}`));await tx.get(ref);if(!actor.data()?.enabled)fail('permission-denied','Administrator access revoked.');tx.update(ref,{enabled:false});});await auth.updateUser(uid,{disabled:true});await auth.revokeRefreshTokens(uid);}
  else{await auth.updateUser(uid,{disabled:false});await ref.update({enabled:true});}
  await db.collection('auditLogs').add({at:Date.now(),actor:u.uid,kind:'account-status',uid,enabled:d.enabled});return{ok:true};
 }
 case 'settings':{
  admin(u);const value={};
  for(const[key,min,max]of[['lossPercent',.1,80],['minLossKw',.01,1000],['spikeRatio',1.1,20],['sustainedIntervals',2,24],['staleMinutes',15,1440]]){
   const n=Number(d[key]);if(!Number.isFinite(n)||n<min||n>max||(key==='sustainedIntervals'&&!Number.isInteger(n)))fail('invalid-argument',`Invalid ${key}.`);value[key]=n;
  }
  const technician=text(d.defaultTechnician,128);
  if(technician){const s=await db.doc(`users/${technician}`).get();if(!s.exists||!s.data().enabled||s.data().role!=='technician')fail('invalid-argument','Select an active technician.');}
  value.defaultTechnician=technician;
  await db.doc('settings/monitoring').set(value);
  await db.collection('auditLogs').add({at:Date.now(),actor:u.uid,kind:'thresholds-updated',value});return{ok:true};
 }
 case 'createIncident':{
  admin(u);const title=text(d.title,160),description=text(d.description),meterId=text(d.meterId,64)||null;
  if(!title||!description)fail('invalid-argument','A title and description are required.');
  let checkpointId=null;
  if(meterId){const m=await db.doc(`meters/${meterId}`).get();if(!m.exists)fail('not-found','Meter not found.');checkpointId=m.data().checkpointId;}
  const ref=db.collection('incidents').doc(),at=Date.now();
  await ref.set({id:ref.id,title,type:'reported_suspicion',severity:'warning',status:'open',description,meterId,checkpointId,source:'manual_report',assignedTo:null,acknowledged:false,humanVerified:false,createdAt:at,updatedAt:at,evidenceIds:meterId?[`meters/${meterId}`]:[],metrics:{}});
  await event(ref,u.uid,'created',description);return{id:ref.id};
 }
 case 'incident':{
  const id=text(d.id,128);if(!id||id.includes('/'))fail('invalid-argument','Invalid incident.');
  const ref=db.doc(`incidents/${id}`),operation=d.operation;
  if(operation==='assign'){
   admin(u);const tech=await db.doc(`users/${text(d.assignedTo,128)}`).get();
   if(!tech.exists||!tech.data().enabled||tech.data().role!=='technician')fail('invalid-argument','Select an active technician.');
   const at=Date.now();
   const changed=await db.runTransaction(async tx=>{
    const s=await tx.get(ref);if(!s.exists)fail('not-found','Incident not found.');
    if(['confirmed','dismissed','resolved'].includes(s.data().status))fail('failed-precondition','Reopen the incident before assigning it.');
    if(s.data().assignedTo===tech.id)return false;
    tx.update(ref,{assignedTo:tech.id,status:'assigned',updatedAt:at});
    tx.create(db.doc(`mail/${hash(`assignment-${id}-${at}:${tech.data().email}`)}`),{to:tech.data().email,subject:'GridWatch investigation assigned',text:`An incident has been assigned to you.\n${URL.value()}/incidents?id=${id}`,status:'queued',attempts:0,createdAt:at,nextAttemptAt:0});
    tx.create(ref.collection('events').doc(),{at,actor:u.uid,kind:'assigned',text:`Assigned to ${tech.data().displayName}.`});return true;
   });

  }else{
   await db.runTransaction(async tx=>{
    const s=await tx.get(ref);if(!s.exists)fail('not-found','Incident not found.');const incident=s.data();
    if(u.role!=='admin'&&incident.assignedTo!==u.uid)fail('permission-denied','This incident is not assigned to you.');
    const note=text(d.note),at=Date.now();let changes={updatedAt:at};
    if(operation==='note'){if(!note)fail('invalid-argument','Enter investigation notes.');}
    else if(operation==='acknowledge')changes.acknowledged=true;
    else if(operation==='status'){
     if(!allowedTransition(u.role,incident.status,d.status))fail('failed-precondition','This status transition is not permitted.');
     if(!note)fail('invalid-argument','A reason or investigation finding is required.');
     if(d.status==='confirmed'&&incident.type!=='reported_suspicion'&&incident.type!=='reporting_discrepancy')fail('failed-precondition','A spike or telemetry issue cannot be confirmed as theft.');
     changes.status=d.status;
     if(d.status==='confirmed')changes={...changes,humanVerified:true,verifiedBy:u.uid,verifiedAt:at};
     if(d.status==='open')changes={...changes,humanVerified:false,verifiedBy:null,verifiedAt:null};
    }else fail('invalid-argument','Unknown incident operation.');
    tx.update(ref,changes);tx.create(ref.collection('events').doc(),{at,actor:u.uid,kind:operation,text:note||'Alert acknowledged.',status:d.status??incident.status});
   });
  }
  return{ok:true};
 }
 case 'seed':admin(u);return seedData();
 case 'analyse':admin(u);return runMonitor(OPENAI.value(),MODEL.value(),URL.value(),u.uid);
 case 'retryMail':{
  admin(u);const id=text(d.id,128);if(!id||id.includes('/'))fail('invalid-argument','Invalid email.');
  await db.runTransaction(async tx=>{const ref=db.doc(`mail/${id}`),s=await tx.get(ref);if(s.data()?.status!=='failed')fail('failed-precondition','Only failed, unaccepted messages can be retried.');tx.update(ref,{status:'queued',nextAttemptAt:0,attempts:0});});return{ok:true};
 }
 default:fail('invalid-argument','Unknown action.');
 }
});
async function deliver(ref){
 const now=Date.now();
 const mail=await db.runTransaction(async tx=>{
  const s=await tx.get(ref),m=s.data();
  if(!m||!['queued','failed'].includes(m.status)||(m.nextAttemptAt??0)>now||m.attempts>=5)return null;
  tx.update(ref,{status:'sending',attempts:m.attempts+1,leaseUntil:now+180000});return m;
 });
 if(!mail)return;
 if(process.env.FUNCTIONS_EMULATOR==='true'){await ref.update({status:'emulator_only',error:'Local emulator: no email was sent.',leaseUntil:0});return;}
 try{
  const transport=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user:USER.value(),pass:SMTP.value().replace(/\s/g,'')},connectionTimeout:20000,socketTimeout:30000});
  const sent=await transport.sendMail({from:`GridWatch <${USER.value()}>`,to:mail.to,subject:mail.subject,text:mail.text,messageId:`<${ref.id}@gridwatch.local>`});
  if(!sent.accepted?.length)throw Error('SMTP did not accept message');
  await ref.update({status:'accepted',acceptedAt:Date.now(),error:null,leaseUntil:0});
 }catch(e){
  // Connection loss after SMTP DATA can make acceptance ambiguous. Never blindly resend it.
  const definite=['EAUTH','EENVELOPE','ECONNECTION'].includes(e.code)||Number(e.responseCode)>=400;
  await ref.update({status:definite?'failed':'unknown',error:'Email delivery failed or acceptance could not be confirmed. Check SMTP configuration/logs.',nextAttemptAt:Date.now()+600000,leaseUntil:0});
 }
}
export const sendMail=onDocumentCreated({document:'mail/{id}',region,secrets:[SMTP],timeoutSeconds:120},e=>deliver(e.data.ref));
export const retryMail=onSchedule({schedule:'every 10 minutes',timeZone:'Africa/Johannesburg',region,secrets:[SMTP],timeoutSeconds:300,maxInstances:1},async()=>{
 const pending=await db.collection('mail').where('status','in',['queued','failed','sending']).get();
 for(const s of pending.docs){if(s.data().status==='sending'){if(s.data().leaseUntil<Date.now())await s.ref.update({status:'unknown',error:'Worker ended before acceptance could be confirmed. Review before resending.'});}else await deliver(s.ref);}
});
export const monitorNetwork=onSchedule({schedule:'0 */6 * * *',timeZone:'Africa/Johannesburg',region,secrets:[OPENAI],timeoutSeconds:300,memory:'512MiB',maxInstances:1},()=>runMonitor(OPENAI.value(),MODEL.value(),URL.value()));
