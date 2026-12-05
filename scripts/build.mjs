// Assembles the static site: app/ at the root, content/ and audio/ beside it.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
const out = 'site';
mkdirSync(out, { recursive: true });
cpSync('app', out, { recursive: true });
cpSync('content', `${out}/content`, { recursive: true });
if (existsSync('audio')) cpSync('audio', `${out}/audio`, { recursive: true });
console.log('site assembled');
