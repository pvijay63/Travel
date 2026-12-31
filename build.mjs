import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
const files = ['index.html','dashboard.html','explore.html','style.css','config.js','auth.js','login.js','dashboard.js','route-guard.js','maps.js','trips.js','oauth-popup.html','oauth-popup.js','device-location.js','local-mobility.js','embedded-map.js','place-search.js','place-catalog.js'];
rmSync('public',{recursive:true,force:true});
mkdirSync('public',{recursive:true});
for(const file of files)copyFileSync(file,'public/'+file);
