import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { build, transform } from 'esbuild';
import obfuscator from 'javascript-obfuscator';

import { names } from '../web/i18n.js';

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

const countries = { en: 'gb', ru: 'ru', th: 'th', hi: 'in', vi: 'vn', 'zh-Hans': 'cn', ka: 'ge' };

const license = readFileSync('web/flags/LICENSE', 'utf8');

const choices = Object.entries(names).map(([code, name]) => {
  const country = countries[code];
  const flag = readFileSync('web/flags/' + country + '.svg', 'utf8')
    .replace('<svg ', '<svg class="flag" aria-hidden="true" ');

  return `<button class="_choice" type="button" data-choice="${code}">
    ${flag}<span lang="${code}">${name}</span></button>`;
}).join('');

const iconLicense = readFileSync('web/icons/LICENSE', 'utf8').replaceAll('---', '');

const themes = { auto: 'sun-moon', light: 'sun', dark: 'moon' };

const themeChoices = Object.entries(themes).map(([mode, name]) => {
  const icon = readFileSync('web/icons/' + name + '.svg', 'utf8')
    .replace('<svg', `<svg id="icon-${name}" aria-hidden="true"`);

  return `<button class="_choice" type="button" data-choice="${mode}">
    ${icon}<span data-t="${mode}"></span></button>`;
}).join('');

// The fixed shell has no preformatted text between tags. Never transform user data.
const html = readFileSync('web/index.html', 'utf8')
  .replace('<!-- theme choices -->', `<!-- Lucide: ${iconLicense} -->${themeChoices}`)
  .replace('<!-- language choices -->', `<!-- flag-icons: ${license} -->${choices}`)
  .trim().replace(/>\s+</g, '><');

writeFileSync('dist/index.html', html);

writeFileSync('dist/app.js', code);

writeFileSync('dist/style.css', css.code);

copyFileSync('web/mark.svg', 'dist/mark.svg');
