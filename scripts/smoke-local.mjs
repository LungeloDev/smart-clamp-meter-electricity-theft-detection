import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,collection,getDocsFromServer,query,where,terminate} from 'firebase/firestore';
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'firebase/functions';
const child=spawn(process.execPath,['scripts/local.mjs'],{stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
let logs='';for(const stream of[child.stdout,child.stderr])stream.on('data',b=>{logs+=b.toString();});
let app,db;
try{
 let ready=false;
 for(let i=0;i<240;i++){
  if(child.exitCode!==null)throw Error(logs);
  try{const r=await fetch('http://127.0.0.1:4200');if(r.ok){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 if(!ready)throw Error('Local preview did not start.\n'+logs);
 app=initializeApp({apiKey:'AIzaSyDdTZQLjfnEqoUQeu03nPr6t5tDj4JMKnI',projectId:'demo-gridwatch',authDomain:'demo-gridwatch.firebaseapp.com'});
 const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
 db=getFirestore(app);connectFirestoreEmulator(db,'127.0.0.1',8080);
 const f=getFunctions(app,'europe-west1');connectFunctionsEmulator(f,'127.0.0.1',5001);const api=httpsCallable(f,'api');
 await signInWithEmailAndPassword(auth,'admin@gridwatch.local','GridWatchLocal!2026');
 await api({action:'completeLogin'});
 assert.equal((await getDocsFromServer(collection(db,'meters'))).size,150);
 const cases=await getDocsFromServer(collection(db,'incidents'));assert.ok(cases.size>0);
 // Use the admin-visible roster for the assignment; no second client is required.
 const users=await getDocsFromServer(collection(db,'users'));const technician=users.docs.find(d=>d.data().role==='technician');
 await api({action:'incident',id:cases.docs[0].id,operation:'assign',assignedTo:technician.id});
 await signOut(auth);await signInWithEmailAndPassword(auth,'technician@gridwatch.local','GridWatchLocal!2026');
 await assert.rejects(api({action:'seed'}),e=>e.code==='functions/permission-denied');
 const own=await getDocsFromServer(query(collection(db,'incidents'),where('assignedTo','==',auth.currentUser.uid)));assert.equal(own.size,1);
 await api({action:'incident',id:own.docs[0].id,operation:'note',note:'Local acceptance test: technician access verified.'});
 console.log('PASS: local startup, administrator login, 150 households, incident assignment, technician scope, role rejection and investigation notes.');
}catch(e){console.error(e);process.exitCode=1;}
finally{
 if(db)await terminate(db);if(app)await deleteApp(app);
 if(child.pid){try{if(process.platform==='win32')child.kill('SIGTERM');else process.kill(-child.pid,'SIGTERM');}catch{}}
 setTimeout(()=>process.exit(process.exitCode??0),1500);
}
