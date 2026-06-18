import * as esbuild from 'esbuild';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

await esbuild.build({
  entryPoints: [join(__dirname, 'node_modules/@huggingface/transformers/dist/esm/index.js')],
  bundle: true,
  format: 'esm',
  outfile: join(__dirname, 'transformers.module.js'),
  minify: false,
  logLevel: 'info',
});

console.log('BUNDLE COMPLETE - transformers.module.js generated');