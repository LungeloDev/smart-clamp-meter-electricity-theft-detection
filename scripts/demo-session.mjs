import {spawn} from 'node:child_process';
process.env.GCLOUD_PROJECT='demo-gridwatch';
if(!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('The local preview must run inside Firebase emulators.');
const {auth,db,seedData}=await import('../functions/src/store.js');
const {runMonitor}=await import('../functions/src/monitor.js');
await import('./local-api.mjs');
const password='GridWatchLocal!2026';
for(const[email,name,role]of[['admin@gridwatch.local','Local administrator','admin'],['technician@gridwatch.local','Local technician','technician']]){
 let user;try{user=await auth.getUserByEmail(email);}catch(e){if(e.code!=='auth/user-not-found')throw e;}
 if(!user)user=await auth.createUser({email,displayName:name,password});
 await auth.setCustomUserClaims(user.uid,{role});
 await db.doc(`users/${user.uid}`).set({uid:user.uid,displayName:name,email,role,enabled:true,createdAt:Date.now(),acceptedAt:Date.now(),validAfter:0});
}
await seedData();
await runMonitor('local-disabled','gpt-4.1-mini','http://localhost:4200','local-bootstrap');
console.log('\nGridWatch local preview: http://localhost:4200\nAdministrator: admin@gridwatch.local\nTechnician: technician@gridwatch.local\nLocal-only password: '+password+'\nEmails are captured in the local outbox; no Gmail messages are sent. OpenAI is not connected in this isolated preview.\n');
const server=spawn(process.execPath,['node_modules/@angular/cli/bin/ng.js','serve','--configuration','local','--host','127.0.0.1'],{stdio:'inherit'});
server.on('exit',code=>process.exit(code??0));
process.on('SIGINT',()=>server.kill('SIGINT'));
