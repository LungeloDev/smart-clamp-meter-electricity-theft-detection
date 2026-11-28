import {createServer} from 'node:http';
if(process.env.GCLOUD_PROJECT!=='demo-gridwatch'||!process.env.FIREBASE_AUTH_EMULATOR_HOST||!process.env.FIRESTORE_EMULATOR_HOST)throw Error('The local gateway requires the isolated demo emulators.');
process.env.APP_URL='http://localhost:4200';process.env.SMTP_USER='admin@gridwatch.local';process.env.OPENAI_MODEL='gpt-4.1-mini';process.env.OPENAI_API_KEY='local-disabled';
const {auth,db}=await import('../functions/src/store.js');
const {api}=await import('../functions/src/index.js');
const statuses={'unauthenticated':401,'permission-denied':403,'invalid-argument':400,'not-found':404,'already-exists':409,'failed-precondition':400};
export const server=createServer(async(req,res)=>{
 const origin=req.headers.origin;
 if(origin&&!['http://localhost:4200','http://127.0.0.1:4200'].includes(origin)){res.writeHead(403);res.end();return;}
 res.setHeader('Access-Control-Allow-Origin',origin??'http://localhost:4200');res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','content-type,authorization,x-firebase-appcheck,firebase-instance-id-token');res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
 res.setHeader('Content-Type','application/json');
 try{
  if(req.method!=='POST'||req.url!=='/demo-gridwatch/europe-west1/api')throw Object.assign(Error('Endpoint not found'),{code:'not-found'});
  const token=await auth.verifyIdToken((req.headers.authorization??'').replace(/^Bearer /,''));
  let body='';for await(const chunk of req){body+=chunk;if(body.length>100000)throw Object.assign(Error('Request too large'),{code:'invalid-argument'});}
  const result=await api.run({auth:{uid:token.uid,token},data:JSON.parse(body).data});res.end(JSON.stringify({result}));
 }catch(e){res.statusCode=statuses[e.code]??500;res.end(JSON.stringify({error:{status:(e.code??'internal').replaceAll('-','_').toUpperCase(),message:e.message??'Local request failed'}}));}
});
server.listen(5001,'127.0.0.1');
const outbox=setInterval(async()=>{
 try{const queued=await db.collection('mail').where('status','==','queued').get();for(const item of queued.docs)await item.ref.update({status:'emulator_only',error:'Local preview: no email was sent.'});}catch(e){console.error('Local outbox:',e.message);}
},1000);
server.on('close',()=>clearInterval(outbox));
