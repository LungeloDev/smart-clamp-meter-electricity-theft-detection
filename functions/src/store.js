import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { buildDataset, DEFAULTS, CP_IDS } from './domain.js';
if (!getApps().length) initializeApp({projectId:process.env.GCLOUD_PROJECT??'electricity-theft-detect-4a90b'});
export const db = getFirestore();
export const auth = getAuth();
export const hash = value => createHash('sha256').update(value).digest('hex');
export async function queueMail(key, to, subject, text) {
 const ref = db.collection('mail').doc(hash(`${key}:${to}`));
 try { await ref.create({ to, subject, text, status:'queued', attempts:0, createdAt:Date.now(), nextAttemptAt:0 }); }
 catch (e) { if (e.code !== 6 && e.code !== 'already-exists') throw e; }
}
export async function seedData({refresh=false,actor='bootstrap'}={}) {
 const ref = db.doc('settings/dataset');
 const lease = db.doc('system/seed');
 const token=randomUUID();
 await db.runTransaction(async tx => {
  const snap = await tx.get(lease);
  if ((snap.data()?.until ?? 0) > Date.now()) throw Error('Dataset seeding is already running');
  tx.set(lease, {until: Date.now()+300000,token});
 });
 try {
  const existing = await ref.get();
  if(existing.exists&&existing.data().source!=='sample')throw Error('Refusing to replace a measured or different dataset');
  const seed=refresh?(randomBytes(4).readUInt32LE()||1):(existing.data()?.seed??0);
  const dataset = buildDataset(refresh?Date.now():(existing.exists ? existing.data().end : Date.now()),seed);
  const inventory = await db.collection('meters').get();
  const ids = new Set(dataset.meters.map(m=>m.id));
  if (inventory.docs.some(d=>!ids.has(d.id)||d.data().source!=='sample')) throw Error('Refusing to replace a measured or different dataset');
  const batch=db.batch();
  dataset.meters.forEach((meter,i)=>{
   const prior=inventory.docs.find(d=>d.id===meter.id)?.data();
   batch.set(db.doc(`meters/${meter.id}`),{...meter,location:prior?.location??meter.location,datasetId:dataset.id});
   batch.set(db.doc(`history/${meter.id}`),{source:'sample',datasetId:dataset.id,points:dataset.histories[i]});
  });
  dataset.intervals.forEach(x=>batch.set(db.doc(`intervals/${x.id}`),x));
  CP_IDS.forEach(id=>batch.set(db.doc(`networks/${id}`),{id,transformerId:'TRF-001',householdCount:50,source:'sample'}));
  batch.set(ref,{id:dataset.id,seed:dataset.seed,source:'sample',end:dataset.end,householdCount:150,intervalMinutes:15,historyHours:48,updatedAt:Date.now(),updatedBy:actor});
  const settings=await db.doc('settings/monitoring').get();
  if(!settings.exists)batch.set(settings.ref,DEFAULTS);
  await batch.commit();
  return {households:150,readingCount:28800,id:dataset.id};
 }finally{await db.runTransaction(async tx=>{const s=await tx.get(lease);if(s.data()?.token===token)tx.set(lease,{until:0,token:null});});}
}
