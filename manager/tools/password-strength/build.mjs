import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const coreRequire = createRequire(require.resolve('@zxcvbn-ts/core'));
const licenses = [
  readFileSync('zxcvbn-LICENSE.txt', 'utf8'),
  readFileSync(join(dirname(coreRequire.resolve('fastest-levenshtein/package.json')), 'LICENSE.md'), 'utf8'),
];
for (const language of ['common', 'en', 'ru']) {
  const dir = dirname(require.resolve('@zxcvbn-ts/language-' + language + '/package.json'));
  for (const name of ['NOTICE.md', 'THIRD_PARTY_LICENSES.md']) {
    licenses.push(readFileSync(join(dir, name), 'utf8'));
  }
}
await build({
  entryPoints: ['estimator.js'],
  outfile: '../../../docs/demo/strength-estimator.js',
  bundle: true,
  format: 'iife',
  minify: true,
  charset: 'utf8',
  legalComments: 'inline',
  footer: { js: '/*!\n' + licenses.join('\n\n').replaceAll('*/', '* /') + '\n*/' },
});
