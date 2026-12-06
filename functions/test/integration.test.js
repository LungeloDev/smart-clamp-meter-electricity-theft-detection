import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {db,auth,seedData} from '../src/store.js';
import {runMonitor} from '../src/monitor.js';
import {api} from '../src/index.js';
const call=(uid,data)=>api.run({auth:{uid},data});
let incident;
before(async()=>{
 if(process.env.GCLOUD_PROJECT!=='demo-gridwatch'||!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Integration tests require the demo emulator.');
 await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-gridwatch/databases/(default)/documents`,{method:'DELETE'});
 for(const[uid,role]of[['admin','admin'],['tech','technician'],['other','technician']]){
  await auth.createUser({uid,email:`${uid}@example.test`});
  await db.doc(`users/${uid}`).set({uid,email:`${uid}@example.test`,displayName:uid,role,enabled:true});
 }
});
test('seeding is idempotent and persists 150 histories and 192 network intervals',async()=>{
 const first=await seedData(),second=await seedData();assert.equal(first.id,second.id);
 assert.equal((await db.collection('meters').get()).size,150);
 assert.equal((await db.collection('history').get()).size,150);
 assert.equal((await db.collection('intervals').get()).size,192);
});
test('unprovisioned callers cannot access backend actions',async()=>{
 await assert.rejects(call('unknown',{action:'seed'}),/not provisioned/);
 await assert.rejects(call('tech',{action:'invite',email:'new@example.test'}),/Administrator access/);
 await assert.rejects(call('tech',{action:'analyse'}),/Administrator access/);
});
test('administrator invitation provisions an account and queues its action link',async()=>{
 await call('admin',{action:'invite',displayName:'Invited technician',email:'invited@example.test',role:'technician'});
 const u=await auth.getUserByEmail('invited@example.test');
 assert.equal((await db.doc(`users/${u.uid}`).get()).data().role,'technician');
 assert.equal((await db.collection('mail').get()).size,1);
});
test('incident transitions and assignments are enforced by backend transactions',async()=>{
 const result=await call('admin',{action:'createIncident',title:'Reported connection concern',description:'Inspection required',meterId:'EKM-100001'});incident=result.id;
 await assert.rejects(call('admin',{action:'incident',id:incident,operation:'status',status:'confirmed',note:'Attempted shortcut'}),/not permitted/);
 await call('admin',{action:'incident',id:incident,operation:'assign',assignedTo:'tech'});
 await assert.rejects(call('other',{action:'incident',id:incident,operation:'note',note:'Unauthorised update'}),/not assigned/);
 await call('tech',{action:'incident',id:incident,operation:'status',status:'investigating',note:'Inspection started'});
 await call('tech',{action:'incident',id:incident,operation:'status',status:'review',note:'Inspection evidence submitted'});
 await assert.rejects(call('tech',{action:'incident',id:incident,operation:'status',status:'confirmed',note:'Technician cannot confirm'}),/not permitted/);
 await call('admin',{action:'incident',id:incident,operation:'status',status:'confirmed',note:'Human review of inspection evidence completed'});
 assert.equal((await db.doc(`incidents/${incident}`).get()).data().humanVerified,true);
 assert.ok((await db.collection(`incidents/${incident}/events`).get()).size>=5);
});
test('account deactivation removes backend access immediately',async()=>{
 await assert.rejects(call('admin',{action:'setEnabled',uid:'admin',enabled:false}),/own account/);
 await call('admin',{action:'setEnabled',uid:'other',enabled:false});
 assert.equal((await auth.getUser('other')).disabled,true);
 await assert.rejects(call('other',{action:'completeLogin'}),/not provisioned/);
});

test('monitoring grounds all 150 households and does not duplicate notifications',async()=>{
 let calls=0;
 const factory=()=>({responses:{create:async request=>{
  calls++;const input=JSON.parse(request.input);assert.equal(input.households.length,150);
  return{output_text:JSON.stringify({findings:input.candidates.map(c=>({candidateId:c.id,assessment:'review_recommended',priority:'normal',evidenceIds:c.evidenceIds,actions:['compare_intervals']}))})};
 }}});
 const first=await runMonitor('test','test','http://localhost:4200','admin',factory);
 assert.equal(first.aiStatus,'complete');
 const mails=(await db.collection('mail').get()).size;
 const second=await runMonitor('test','test','http://localhost:4200','admin',factory);
 assert.equal(second.cached,true);assert.equal(calls,1);
 assert.equal((await db.collection('mail').get()).size,mails);
});
test('AI failure preserves threshold detection and its persisted run status',async()=>{
 await db.doc('settings/monitoring').update({spikeRatio:3});
 const factory=()=>({responses:{create:async()=>{throw Error('Provider unavailable');}}});
 const result=await runMonitor('test','test','http://localhost:4200','admin',factory);
 assert.equal(result.aiStatus,'failed');assert.ok(result.candidateCount>0);
 assert.equal((await db.doc(`analysisRuns/${result.id}`).get()).data().aiStatus,'failed');
});
test('sample refresh repairs missing intervals and shares the exact fresh revision with AI and every household',async()=>{
 const oldMeters=(await db.collection('meters').get()).docs.map(d=>d.data());
 // Reproduce the screenshot: inventory exists, but there are no usable monitoring intervals.
 const oldIntervals=await db.collection('intervals').get();
 const remove=db.batch();oldIntervals.docs.forEach(d=>remove.delete(d.ref));await remove.commit();
 const inputs=[];
 const factory=()=>({responses:{create:async request=>{
  const input=JSON.parse(request.input);inputs.push(input);
  assert.equal(input.households.length,150);
  assert.equal(input.coverage.suppliedHouseholds,150);
  assert.equal(input.source,'sample');assert.ok(input.candidates.length>0);
  return{output_text:JSON.stringify({findings:input.candidates.map(c=>({candidateId:c.id,assessment:'review_recommended',priority:'normal',evidenceIds:c.evidenceIds,actions:['compare_intervals']}))})};
 }}});
 const first=await runMonitor('test','test','http://localhost:4200','admin',factory,{refreshSample:true});
 assert.equal(first.monitoringVersion,2);assert.equal(first.sampleRefreshed,true);
 const firstReport=(await db.doc(`analysisRuns/${first.id}`).get()).data();
 const firstInterval=inputs[0].candidates[0].evidenceIds.find(id=>id.startsWith('intervals/'));
 const evidenceBefore=(await db.doc(firstInterval).get()).data();
 const mails=(await db.collection('mail').get()).size;
 const second=await runMonitor('test','test','http://localhost:4200','admin',factory,{refreshSample:true});
 assert.notEqual(second.id,first.id);assert.equal(inputs.length,2);assert.equal(second.cached,undefined);
 const metadata=(await db.doc('settings/dataset').get()).data();
 const latest=(await db.doc('settings/latestRun').get()).data();
 const meters=(await db.collection('meters').get()).docs.map(d=>d.data());
 assert.equal(latest.datasetId,metadata.id);assert.equal(inputs[1].datasetId,metadata.id);
 assert.equal(latest.coverage,150);assert.equal(latest.fresh,true);assert.equal(latest.aiStatus,'complete');
 assert.notEqual(firstReport.datasetId,latest.datasetId);
 assert.deepEqual(meters.map(m=>m.id),oldMeters.map(m=>m.id));
 assert.notDeepEqual(meters.map(m=>m.powerKw),oldMeters.map(m=>m.powerKw));
 for(const meter of meters){
  const history=(await db.doc(`history/${meter.id}`).get()).data();
  assert.equal(meter.datasetId,metadata.id);assert.equal(history.datasetId,metadata.id);
  assert.equal(history.points.length,192);assert.equal(history.points.at(-1).powerKw,meter.powerKw);
  assert.equal(history.points.at(-1).at,meter.at);
  assert.ok(Date.now()-meter.at<15*60000);
  assert.equal(inputs[1].households.find(h=>h.meterId===meter.id).currentKw,meter.powerKw);
 }
 for(const network of latest.networks){
  const sum=meters.filter(m=>m.checkpointId===network.id).reduce((s,m)=>s+m.powerKw,0);
  assert.ok(Math.abs(sum-network.reportedKw)<1e-8);
 }
 assert.deepEqual((await db.doc(firstInterval).get()).data(),evidenceBefore,'earlier evidence remains immutable');
 assert.equal((await db.doc(`incidents/${incident}`).get()).data().humanVerified,true);
 assert.equal((await db.collection('mail').get()).size,mails,'ongoing conditions do not re-notify each refresh');
});
test('the administrator analyse endpoint refreshes shared data before local AI configuration is checked',async()=>{
 process.env.OPENAI_API_KEY='local-disabled';
 const before=(await db.doc('settings/dataset').get()).data().id;
 const result=await call('admin',{action:'analyse'});
 assert.equal(result.monitoringVersion,2);assert.equal(result.sampleRefreshed,true);
 const saved=(await db.doc(`analysisRuns/${result.id}`).get()).data();
 assert.notEqual(saved.datasetId,before);assert.equal(saved.coverage,150);assert.equal(saved.fresh,true);
 assert.equal(saved.aiStatus,'not_configured');assert.equal(saved.actor,'admin');
});
test('refresh refuses measured inventories and monitoring never regenerates a measured dataset',async()=>{
 const ref=db.doc('meters/EKM-100001'),original=(await ref.get()).data();
 await ref.update({source:'measured'});
 const before=(await db.doc('settings/dataset').get()).data();
 await assert.rejects(seedData({refresh:true}),/Refusing to replace/);
 assert.deepEqual((await db.doc('settings/dataset').get()).data(),before);
 assert.equal((await ref.get()).data().source,'measured');
 await ref.set(original);
 await db.doc('settings/dataset').set({...before,source:'measured',id:'measured-pilot',seed:0});
 const valuesBefore=(await db.collection('meters').get()).docs.map(d=>d.data());
 await runMonitor('test','test','http://localhost:4200','admin',()=>({}),{refreshSample:true});
 assert.equal((await db.doc('settings/dataset').get()).data().id,'measured-pilot');
 assert.deepEqual((await db.collection('meters').get()).docs.map(d=>d.data()),valuesBefore);
});
