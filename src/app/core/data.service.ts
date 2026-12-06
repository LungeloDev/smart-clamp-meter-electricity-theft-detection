import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { collection, doc, getDoc, getDocFromServer, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from './firebase';
import { AuthService, Member } from './auth.service';
export interface Meter {id:string;householdId:string;location:string;checkpointId:string;transformerId:string;source:string;powerKw:number|null;at:number;lastSeenAt:number;}
export interface Incident {id:string;title:string;type:string;status:string;severity:string;meterId:string|null;checkpointId:string|null;source:string;assignedTo:string|null;acknowledged:boolean;humanVerified:boolean;createdAt:number;updatedAt:number;evidenceIds:string[];metrics:Record<string,number|null>;description?:string;}
@Injectable({providedIn:'root'})
export class DataService {
 private readonly auth=inject(AuthService);
 readonly meters=signal<Meter[]>([]);
 readonly incidents=signal<Incident[]>([]);
 readonly users=signal<Member[]>([]);
 readonly mail=signal<any[]>([]);
 readonly runs=signal<any[]>([]);
 readonly run=signal<any>(null);
 readonly dataset=signal<any>(null);
 readonly settings=signal<any>(null);
 readonly error=signal('');
 readonly loading=signal(true);
 readonly analysing=signal(false);
 readonly analysisLabel=computed(()=>this.dataset()?.source==='sample'||!this.dataset()?'Refresh readings & analyse':'Run analysis now');
 readonly sampleStale=computed(()=>this.dataset()?.source==='sample'&&(!this.dataset()?.end||Date.now()-this.dataset().end>(this.settings()?.staleMinutes??90)*60000));
 constructor(){
  effect(onCleanup=>{
   const member=this.auth.member();this.meters.set([]);this.incidents.set([]);this.users.set([]);this.mail.set([]);this.runs.set([]);this.run.set(null);this.dataset.set(null);this.settings.set(null);this.error.set('');this.loading.set(true);
   if(!member)return;
   const stops:(()=>void)[]=[];
   const watch=(name:string,target:any,source:any=collection(firestore,name))=>{
    stops.push(onSnapshot(source,(s:any)=>{target.set(s.docs.map((d:any)=>({id:d.id,...d.data()})));if(name==='meters')this.loading.set(false);},e=>{this.error.set(e.message);this.loading.set(false);}));
   };
   watch('meters',this.meters);
   watch('incidents',this.incidents,member.role==='admin'?collection(firestore,'incidents'):query(collection(firestore,'incidents'),where('assignedTo','==',member.uid)));
   if(member.role==='admin'){watch('users',this.users);watch('mail',this.mail);watch('analysisRuns',this.runs,query(collection(firestore,'analysisRuns'),orderBy('startedAt','desc'),limit(20)));}
   for(const[id,target]of[['latestRun',this.run],['dataset',this.dataset],['monitoring',this.settings]] as const){
    stops.push(onSnapshot(doc(firestore,'settings',id),s=>target.set(s.exists()?s.data():null),e=>this.error.set(e.message)));
   }
   onCleanup(()=>stops.forEach(stop=>stop()));
  });
 }
 async call(action:string,data:Record<string,unknown>={}){return(await httpsCallable(functions,'api',{timeout:300000})({action,...data})).data as any;}
 async analyse():Promise<any>{
  if(this.analysing())throw Error('Analysis is already running.');
  if(!this.auth.isAdmin())throw Error('Administrator access required.');
  const uid=this.auth.member()?.uid;
  const sample=this.dataset()?.source==='sample'||!this.dataset();
  this.analysing.set(true);
  try{
   const result=await this.call('analyse');
   if(typeof result?.id!=='string'||!result.id||result.id.includes('/'))throw Error('Monitoring finished without a valid result reference.');
   const saved=await getDocFromServer(doc(firestore,'analysisRuns',result.id));
   if(!saved.exists())throw Error('The completed analysis report could not be found.');
   if(this.auth.member()?.uid!==uid)throw Error('The signed-in account changed during analysis.');
   const report={...saved.data(),id:saved.id,cached:result.cached===true};
   const value=saved.data();
   if(sample&&(result.monitoringVersion!==2||result.sampleRefreshed!==true||!value['datasetId']||result.datasetId!==value['datasetId']||value['source']!=='sample'||value['fresh']!==true||!value['coverage']||value['coverage']!==value['inventoryHouseholds'])){
    throw Error('Refresh failed: the server did not produce fresh household readings. The matching monitoring update must be deployed before sample refresh can work.');
   }
   this.run.set(report);
   return report;
  }finally{this.analysing.set(false);}
 }
 async history(id:string){const s=await getDoc(doc(firestore,'history',id));return s.data()?.['points']??[];}
 watchEvents(id:string,next:(events:any[])=>void){return onSnapshot(collection(firestore,'incidents',id,'events'),s=>next(s.docs.map(d=>({id:d.id,...d.data()})).sort((a:any,b:any)=>b.at-a.at)),e=>this.error.set(e.message));}
}
