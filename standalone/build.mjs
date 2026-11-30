// node build.mjs  ->  dist/portal.js, dist/portal.css, dist/index.html
import fs from 'node:fs';
fs.mkdirSync('dist',{recursive:true});
const pre=fs.readFileSync('app/prelude.js','utf8'), src=fs.readFileSync('app/portal.src.js','utf8');
fs.writeFileSync('dist/portal.js',pre+'\n'+src);
fs.copyFileSync('app/portal.css','dist/portal.css');
fs.copyFileSync('app/index.html','dist/index.html');
fs.copyFileSync('dist/portal.js','public/portal.js');fs.copyFileSync('dist/portal.css','public/portal.css');console.log('built dist/ and public/');
