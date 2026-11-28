import { spawn } from 'node:child_process';
const cli=spawn(process.execPath,['functions/node_modules/firebase-tools/lib/bin/firebase.js','emulators:exec','--project','demo-gridwatch','--only','auth,firestore','node scripts/demo-session.mjs'],{stdio:'inherit'});
cli.on('exit',code=>process.exit(code??0));
process.on('SIGINT',()=>cli.kill('SIGINT'));
process.on('SIGTERM',()=>cli.kill('SIGTERM'));
