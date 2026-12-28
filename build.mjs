import { build } from 'esbuild';
import { mkdir, copyFile, cp, rm, readFile, writeFile } from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
await build({entryPoints:['src/supabase-adapter.js'],bundle:true,platform:'browser',format:'iife',
  target:'es2022',outfile:'dist/auth-data.js',minify:true});
const {version}=JSON.parse(await readFile('package.json','utf8'));
const html=await readFile('index.html','utf8');
await writeFile('dist/index.html',html.replace('__SITE_VERSION__',version));
for (const file of ['style.css','app.js','auth.js','owner-records.js','install.js','notifications.js','sw.js','manifest.webmanifest']) await copyFile(file,'dist/'+file);
await cp('assets','dist/assets',{recursive:true});
console.log('Static site built in dist/');
