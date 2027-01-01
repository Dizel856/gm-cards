import {build} from 'esbuild';
import {cp,rm,writeFile} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await cp('public','dist',{recursive:true});
await build({entryPoints:{app:'src/main.js',background:'src/background.js',quick:'src/quick.js',palette:'src/palette.js','card-actions':'src/card-actions.js'},bundle:true,platform:'browser',format:'iife',target:['chrome100','firefox115','safari16'],minify:true,outdir:'dist',legalComments:'linked'});
await writeFile('dist/.nojekyll','');
