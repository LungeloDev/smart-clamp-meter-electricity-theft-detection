import {seedData} from '../src/store.js';
if(process.argv[2]!=='electricity-theft-detect-4a90b')throw Error('Pass electricity-theft-detect-4a90b to confirm the target project.');
console.log(await seedData());
