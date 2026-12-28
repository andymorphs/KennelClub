import { build } from 'esbuild';
import { mkdir, copyFile, cp, rm } from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
await build({entryPoints:['src/supabase-adapter.js'],bundle:true,platform:'browser',format:'iife',
  target:'es2022',outfile:'dist/auth-data.js',minify:true});
for (const file of ['index.html','style.css','app.js','auth.js']) await copyFile(file,'dist/'+file);
await cp('assets','dist/assets',{recursive:true});
console.log('Static site built in dist/');
