// SPDX-License-Identifier: GPL-3.0-or-later
// Puts the page in web/ and the code it uses into one file, index.html, so that it opens with a double click: a browser
// won't load separate scripts from a folder. Run `npm run page` after a change in web/ or src/.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

/** Each module becomes a function that returns its exports, in the order they need each other. */
function bundle(entry) {
  const names = new Map();
  const exports = new Map();
  const parts = [];
  const add = (file) => {
    if (names.has(file)) {
      if (!names.get(file)) throw new Error(`${file} imports itself in a circle`);
      return names.get(file);
    }
    names.set(file, null);
    const exported = [];
    exports.set(file, exported);
    const code = read(file)
      .replace(/^\/\/ SPDX.*\n/, '')
      .replace(/^import \{([^}]*)\} from '(\.[^']*)';$/gm, (_, list, from) => {
        const target = path.posix.join(path.posix.dirname(file), from);
        const name = add(target);
        for (const wanted of list.split(',').map((x) => x.trim().split(/\s+as\s+/)[0]))
          if (wanted && !exports.get(target).includes(wanted)) throw new Error(`${target} doesn't export ${wanted}`);
        return `const {${list.replace(/\s+as\s+/g, ': ')}} = ${name};`;
      })
      .replace(/^export ((?:async )?function|class|const|let) (\w+)/gm, (_, kind, name) => {
        exported.push(name);
        return `${kind} ${name}`;
      });
    const left = /^(import|export)\b.*/m.exec(code);
    if (left) throw new Error(`${file}: this script can't bundle "${left[0]}"`);
    const name = `$${path.basename(file, '.js')}`;
    if ([...names.values()].includes(name)) throw new Error(`two modules are called ${name}`);
    parts.push(`// ---- ${file}\nconst ${name} = (() => {\n${code}\nreturn { ${exported.join(', ')} };\n})();`);
    names.set(file, name);
    return name;
  };
  add(entry);
  return `'use strict';\n(() => {\n${parts.join('\n')}\n})();`;
}

export function buildPage() {
  const script = `\n${bundle('web/app.js')}\n    `;
  if (/<\/script|<!--/i.test(script)) throw new Error('the code holds a text that would end the script early');
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  // the browser itself holds the page to its word: it may ask GitHub for infrared codes, and reach nothing else
  const policy = [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'connect-src https://api.github.com https://raw.githubusercontent.com',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const licenses = [
    `src/fonts.js, the letters:\n${read('LICENSES/Inter-OFL-1.1.txt')}`,
    `Key numbers and status texts, from harmony-explorations:\n${read('LICENSES/harmony-explorations-MIT.txt')}`,
  ].join('\n\n');
  if (licenses.includes('-->')) throw new Error('a license text would end the comment early');
  const put = { POLICY: policy, STYLE: read('web/style.css').trimEnd(), LICENSES: licenses.trimEnd() };
  return read('web/page.html')
    .replace(/\{\{(POLICY|STYLE|LICENSES)\}\}/g, (_, name) => put[name])
    .replace('\n{{SCRIPT}}\n    ', () => script);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = buildPage();
  fs.writeFileSync(path.join(root, 'index.html'), page);
  console.log(`Wrote index.html, ${Math.round(page.length / 1024)} KB.`);
}
