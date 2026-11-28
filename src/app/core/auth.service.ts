import { Injectable, computed, signal } from '@angular/core';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebaseAuth, firestore, functions } from './firebase';
export interface Member {uid:string;displayName:string;email:string;role:'admin'|'technician';enabled:boolean;acceptedAt:number|null;invitedAt:number|null;}
@Injectable({providedIn:'root'})
export class AuthService {
 readonly member=signal<Member|null>(null);
 readonly isAdmin=computed(()=>this.member()?.role==='admin');
 readonly ready:Promise<void>;
 constructor(){
  let finish!:()=>void;
  this.ready=new Promise<void>(resolve=>finish=resolve);
  let stop:(()=>void)|undefined;
  onAuthStateChanged(firebaseAuth,user=>{
   stop?.();this.member.set(null);
   if(!user){finish();return;}
   stop=onSnapshot(doc(firestore,'users',user.uid),snap=>{
    const profile=snap.data() as Member|undefined;
    this.member.set(profile?.enabled?profile:null);finish();
    if(!profile?.enabled)void signOut(firebaseAuth);
   },()=>{this.member.set(null);finish();void signOut(firebaseAuth);});
  });
 }
 async login(email:string,password:string){
  const result=await signInWithEmailAndPassword(firebaseAuth,email.trim(),password);
  const snap=await getDoc(doc(firestore,'users',result.user.uid));
  const profile=snap.data() as Member|undefined;
  if(!profile?.enabled){await this.logout();throw Error('This account is not provisioned or has been deactivated.');}
  this.member.set(profile);
  await httpsCallable(functions,'api')({action:'completeLogin'});
 }
 logout(){return signOut(firebaseAuth);}
 async reset(email:string){
  try{await sendPasswordResetEmail(firebaseAuth,email.trim(),{url:location.origin+'/login'});}
  catch(e:any){if(e.code!=='auth/user-not-found')throw e;}
 }
}
