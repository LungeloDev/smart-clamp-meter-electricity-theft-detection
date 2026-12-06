import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDataset,evaluate,DEFAULTS,STEP,validateAI,allowedTransition} from '../src/domain.js';
const anchor=Date.UTC(2026,10,28,18),data=buildDataset(anchor);
test('exactly 150 stable household identities and 28,800 readings',()=>{
 assert.equal(new Set(data.meters.map(m=>m.householdId)).size,150);
 assert.equal(data.intervals.reduce((s,x)=>s+x.meters.length,0),28800);
 assert.deepEqual(buildDataset(anchor),data);
 assert.equal(data.meters.filter(m=>m.powerKw===null).length,3);
});
test('detection covers every household and distinguishes condition types',()=>{
 const r=evaluate(data.meters,data.intervals,DEFAULTS,anchor);
 assert.equal(r.coverage,150);
 assert.ok(r.candidates.some(c=>c.type==='reporting_discrepancy'&&c.checkpointId==='CP-002'));
 assert.ok(r.candidates.some(c=>c.type==='consumption_spike'));
 assert.equal(r.candidates.filter(c=>c.type==='communication_failure').length,3);
 assert.equal(r.networks.find(n=>n.id==='CP-003').reportedKw,null);
 assert.equal(r.networks.find(n=>n.id==='CP-003').lossEnergyKwh,null);
});
test('freshness failure prevents invented network totals',()=>{
 const r=evaluate(data.meters,data.intervals,DEFAULTS,anchor+12*3600000);
 assert.equal(r.fresh,false);assert.equal(r.coverage,0);assert.deepEqual(r.networks,[]);
 assert.equal(r.candidates[0].type,'data_quality');
});
test('complete, reconciled baseline does not generate discrepancy incidents',()=>{
 const normal=data.intervals.slice(0,160);
 const now=normal.at(-1).at;
 const meters=data.meters.map(m=>({...m,lastSeenAt:now}));
 const r=evaluate(meters,normal,DEFAULTS,now);
 assert.ok(r.networks.every(n=>n.lossKw<.01));
 assert.equal(r.candidates.filter(c=>c.type==='reporting_discrepancy').length,0);
});
test('AI cannot introduce another meter or candidate evidence',()=>{
 const candidates=[{id:'c1',evidenceIds:['intervals/1']}];
 const good={findings:[{candidateId:'c1',assessment:'review_recommended',priority:'high',evidenceIds:['intervals/1'],actions:['check_meter']}]};
 assert.equal(validateAI(good,candidates).length,1);
 assert.throws(()=>validateAI({findings:[{...good.findings[0],evidenceIds:['intervals/fabricated']}]},candidates));
 assert.throws(()=>validateAI({findings:[{...good.findings[0],candidateId:'invented'}]},candidates));
});
test('technicians cannot confirm cases or bypass investigation review',()=>{
 assert.equal(allowedTransition('technician','assigned','investigating'),true);
 assert.equal(allowedTransition('technician','investigating','review'),true);
 assert.equal(allowedTransition('technician','review','confirmed'),false);
 assert.equal(allowedTransition('admin','open','confirmed'),false);
 assert.equal(allowedTransition('admin','review','confirmed'),true);
});
test('randomised revisions have stable assets, reproducible histories and fresh current coverage',()=>{
 const a=buildDataset(anchor,1234),b=buildDataset(anchor,5678);
 assert.deepEqual(buildDataset(anchor,1234),a);
 assert.notEqual(a.id,b.id);
 assert.deepEqual(a.meters.map(m=>m.id),b.meters.map(m=>m.id));
 assert.notDeepEqual(a.meters.map(m=>m.powerKw),b.meters.map(m=>m.powerKw));
 assert.equal(a.meters.filter(m=>m.powerKw===null).length,0);
 assert.ok(a.intervals.every(i=>i.datasetId===a.id&&i.id.startsWith(a.id)));
 for(const dataset of [a,b]){
  const result=evaluate(dataset.meters,dataset.intervals,DEFAULTS,anchor);
  assert.equal(result.coverage,150);assert.equal(result.fresh,true);
  assert.equal(result.telemetryComplete,true);
  assert.ok(result.candidates.some(c=>c.type==='reporting_discrepancy'));
  assert.ok(result.candidates.some(c=>c.type==='consumption_spike'));
  for(const network of result.networks){
   const reported=dataset.meters.filter(m=>m.checkpointId===network.id).reduce((sum,m)=>sum+m.powerKw,0);
   assert.ok(Math.abs(reported-network.reportedKw)<1e-8);
   assert.ok(Math.abs(Math.max(0,network.supplyKw*.97-network.reportedKw)-network.lossKw)<1e-8);
  }
 }
});
