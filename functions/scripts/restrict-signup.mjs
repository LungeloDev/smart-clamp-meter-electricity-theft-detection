import {applicationDefault} from 'firebase-admin/app';
const project='electricity-theft-detect-4a90b';
if(process.argv[2]!==project)throw Error('Pass the target project ID explicitly.');
const token=await applicationDefault().getAccessToken();
const response=await fetch(`https://identitytoolkit.googleapis.com/v2/projects/${project}/config?updateMask=client.permissions.disabledUserSignup,client.permissions.disabledUserDeletion`,{
 method:'PATCH',headers:{Authorization:`Bearer ${token.access_token}`,'Content-Type':'application/json'},
 body:JSON.stringify({client:{permissions:{disabledUserSignup:true,disabledUserDeletion:true}}})
});
if(!response.ok)throw Error(`Unable to restrict signup (${response.status}). Enable Identity Platform and check the service account's Firebase Authentication permissions.`);
console.log('Public account creation and deletion disabled; Admin SDK provisioning remains available.');
