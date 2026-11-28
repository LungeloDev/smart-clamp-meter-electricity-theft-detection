import {randomBytes} from 'node:crypto';
import { db, auth } from '../src/store.js';
const project='electricity-theft-detect-4a90b';
if(process.argv[2]!==project)throw Error(`Run with the explicit project ID: ${project}`);
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==project)throw Error('Project mismatch');
const email='lungelompanza.dev@gmail.com',displayName='Ralph';
let user;
try{user=await auth.getUserByEmail(email);}catch(e){if(e.code!=='auth/user-not-found')throw e;}
const users=await db.collection('users').limit(1).get();
if(!users.empty){const own=user?await db.doc(`users/${user.uid}`).get():null;if(!own?.exists||own.data().role!=='admin'||!own.data().enabled)throw Error('An administrator already exists; use the admin workflow.');}
if(!user)user=await auth.createUser({email,displayName});
if(users.empty){await auth.updateUser(user.uid,{password:randomBytes(48).toString('base64url')});await auth.revokeRefreshTokens(user.uid);}
await auth.setCustomUserClaims(user.uid,{role:'admin'});
await db.doc(`users/${user.uid}`).set({uid:user.uid,email,displayName,role:'admin',enabled:true,createdAt:Date.now(),validAfter:Math.floor(Date.now()/1000),invitedAt:Date.now(),invitedBy:'trusted-bootstrap'},{merge:true});
const link=await auth.generatePasswordResetLink(email,{url:'https://electricity-theft-detection.netlify.app/login'});
console.log('Administrator provisioned. Open this private password-setup link in your own browser:\n'+link);
