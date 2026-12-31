import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { build, transform } from 'esbuild';
import obfuscator from 'javascript-obfuscator';

mkdirSync('dist', { recursive: true });

const source = await build({
  entryPoints: ['web/app.js'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false,
  legalComments: 'none',
});

const code = obfuscator.obfuscate(source.outputFiles[0].text, {
  target: 'browser-no-eval',
  compact: true,
  seed: 42,
  stringArray: true,
  renameGlobals: true,
  stringArrayThreshold: 0.7,
  simplify: true,
  identifierNamesGenerator: 'hexadecimal',
}).getObfuscatedCode();

const css = await transform(readFileSync('web/style.css', 'utf8'), { loader: 'css', minify: true, target: 'es2022' });

// The fixed shell has no preformatted text between tags. Never transform user data.
const html = readFileSync('web/index.html', 'utf8').trim().replace(/>\s+</g, '><');

writeFileSync('dist/index.html', html);

writeFileSync('dist/app.js', code);

writeFileSync('dist/style.css', css.code);

copyFileSync('web/mark.svg', 'dist/mark.svg');
