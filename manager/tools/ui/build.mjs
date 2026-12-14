import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundles = {
  'preview-motion': 'export { animate } from "motion/mini";',
  'demo/driver': 'export { driver } from "driver.js"; import "driver.js/dist/driver.css";',
  'demo/search': 'export { default as Fuse } from "fuse.js";',
  'demo/auto-animate': 'export { default as autoAnimate } from "@formkit/auto-animate";',
  'demo/lucide': `export {
    createElement, Mail, GraduationCap, MessagesSquare, Search, Eye, EyeOff,
    Copy, Pencil, Trash2, Plus, ShieldCheck, Dices, Save, ChevronRight, CircleHelp
  } from "lucide";`,
};

// Keep the notices of all bundled packages, including transitive dependencies.
async function notices(inputs) {
  const packages = new Set();
  for (const file of Object.keys(inputs)) {
    if (!file.includes('node_modules/')) continue;
    const [path, name] = file.match(/^(.*node_modules\/)((?:@[^/]+\/)?[^/]+)/).slice(1);
    packages.add(path + name);
  }
  const texts = new Set();
  for (const dir of packages) {
    for (const file of ['LICENSE', 'license', 'LICENSE.md', 'LICENSE.txt']) {
      try {
        texts.add((await readFile(join(here, dir, file), 'utf8')).trim().replaceAll('\r\n', '\n'));
        break;
      } catch (error) {
        if (error.code !== 'ENOENT' || file === 'LICENSE.txt') throw error;
      }
    }
  }
  return [...texts].map(text => '/*!\n' + text + '\n*/\n').join('');
}

for (const [file, contents] of Object.entries(bundles)) {
  const { outputFiles, metafile } = await build({
    absWorkingDir: here, stdin: { contents, resolveDir: here },
    outfile: resolve(here, '../../../docs', file + '.js'),
    bundle: true, minify: true, format: 'esm', target: 'es2021',
    write: false, metafile: true, legalComments: 'inline',
  });
  const licenses = await notices(metafile.inputs);
  for (const output of outputFiles) {
    await writeFile(output.path, licenses + output.text);
  }
}
