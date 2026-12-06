// Assembles the static site: app/ at the root, content/ and audio/ beside it.
// Every module import and stylesheet gets a version stamp, so a tablet never mixes
// files from two releases (the browser caches each file on its own for minutes).
import { cpSync, mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = 'site';
const version = (process.env.GITHUB_SHA || Date.now().toString(36)).slice(0, 10);
mkdirSync(out, { recursive: true });
cpSync('app', out, { recursive: true });
cpSync('content', `${out}/content`, { recursive: true });
if (existsSync('audio')) cpSync('audio', `${out}/audio`, { recursive: true });

const stamp = (s) => s
  .replace(/(from\s+['"])(\.\/[\w-]+\.js)(['"])/g, `$1$2?v=${version}$3`)
  .replace(/(import\(\s*['"])(\.\/[\w-]+\.js)(['"]\s*\))/g, `$1$2?v=${version}$3`)
  .replace(/(src=")([\w-]+\.js)(")/g, `$1$2?v=${version}$3`)
  .replace(/(href=")([\w-]+\.css)(")/g, `$1$2?v=${version}$3`);

for (const f of readdirSync(out)) {
  if (/\.(js|html)$/.test(f) && f !== 'sw.js') writeFileSync(`${out}/${f}`, stamp(readFileSync(`${out}/${f}`, 'utf8')));
}
writeFileSync(`${out}/version.txt`, version + '\n');
writeFileSync(`${out}/sw.js`, readFileSync(`${out}/sw.js`, 'utf8').replace("'hebrew-adventure-v1'", `'hebrew-adventure-${version}'`));
console.log('site assembled, version', version);
