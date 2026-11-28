import {test,after,before} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,collection,query,where} from 'firebase/firestore';
let env;
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-gridwatch',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  for(const[uid,role,enabled]of[['admin','admin',true],['tech','technician',true],['other','technician',true],['disabled','admin',false]])await setDoc(doc(db,'users',uid),{uid,role,enabled});
  await setDoc(doc(db,'meters','m1'),{powerKw:1});
  await setDoc(doc(db,'incidents','own'),{assignedTo:'tech'});
  await setDoc(doc(db,'incidents','others'),{assignedTo:'other'});
  await setDoc(doc(db,'mail','invite'),{text:'private invitation'});
 });
});
after(async()=>{await env?.cleanup();});
test('anonymous and self-registered accounts have no operational access',async()=>{
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'meters','m1')));
 await assertFails(getDoc(doc(env.authenticatedContext('unprovisioned').firestore(),'meters','m1')));
});
test('technicians cannot edit profiles, readings or admin outbox',async()=>{
 const db=env.authenticatedContext('tech').firestore();
 await assertFails(setDoc(doc(db,'users','tech'),{role:'admin',enabled:true}));
 await assertFails(setDoc(doc(db,'meters','m1'),{powerKw:0}));
 await assertFails(getDoc(doc(db,'mail','invite')));
});
test('technicians can only query and read assigned incidents',async()=>{
 const db=env.authenticatedContext('tech').firestore();
 await assertSucceeds(getDoc(doc(db,'incidents','own')));
 await assertFails(getDoc(doc(db,'incidents','others')));
 await assertFails(getDocs(collection(db,'incidents')));
 await assertSucceeds(getDocs(query(collection(db,'incidents'),where('assignedTo','==','tech'))));
});
test('disabled accounts are denied even with an administrator token',async()=>{
 await assertFails(getDoc(doc(env.authenticatedContext('disabled',{role:'admin'}).firestore(),'meters','m1')));
});
test('administrators can read incidents but cannot bypass backend writes',async()=>{
 const db=env.authenticatedContext('admin').firestore();
 await assertSucceeds(getDoc(doc(db,'incidents','others')));
 await assertFails(setDoc(doc(db,'incidents','others'),{status:'confirmed'}));
});
