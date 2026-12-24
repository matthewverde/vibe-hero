// Puts a fingerprint of each script into index.html, so browsers never mix a new
// page with old cached scripts. Run `npm run stamp` after changing anything in src/.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const page = new URL('index.html', import.meta.url);

export function stamped(html) {
  const imports = {};
  for (const file of readdirSync(new URL('src/', import.meta.url)).filter(f => f.endsWith('.js')).sort()) {
    const text = readFileSync(new URL('src/' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    imports[`./src/${file}`] = `./src/${file}?v=${createHash('sha256').update(text).digest('hex').slice(0, 10)}`;
  }
  return html.replace(/<script type="importmap">[^]*?<\/script>/,
    () => `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(page, stamped(readFileSync(page, 'utf8')));
