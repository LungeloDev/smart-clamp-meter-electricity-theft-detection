import { initializeApp } from 'firebase/app';
import { environment } from '../../environments/environment';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
export const firebaseApp = initializeApp({
 apiKey:'AIzaSyDdTZQLjfnEqoUQeu03nPr6t5tDj4JMKnI',
 authDomain:environment.emulators?'demo-gridwatch.firebaseapp.com':'electricity-theft-detect-4a90b.firebaseapp.com',
 projectId:environment.emulators?'demo-gridwatch':'electricity-theft-detect-4a90b',
 storageBucket:'electricity-theft-detect-4a90b.firebasestorage.app',
 messagingSenderId:'249639002992',
 appId:'1:249639002992:web:c21d98f8cc7e906b2565b5'
});
export const firebaseAuth=getAuth(firebaseApp);
export const firestore=getFirestore(firebaseApp);
export const functions=getFunctions(firebaseApp,'europe-west1');

if(environment.emulators){
 connectAuthEmulator(firebaseAuth,'http://127.0.0.1:9099',{disableWarnings:true});
 connectFirestoreEmulator(firestore,'127.0.0.1',8080);
 connectFunctionsEmulator(functions,'127.0.0.1',5001);
}
