// The files outside server/ that the running service loads: it imports rules it shares with the web UI (web/when.ts, …)
// and the kit's libraries. The install and update scripts count a change to one of them as a change of the service, so
// the service restarts: Node keeps a module as it first read it.
//
//   node scripts/service-files.mjs [checkout]   # prints them, one path per line, relative to the checkout
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const TYPE_ONLY = /^[ \t]*(?:import|export)[ \t]+type\b[^;'"]*?\bfrom\s*['"][^'"]*['"]/gm;
const RELATIVE = /(?:\bfrom|\bimport)\s*\(?\s*['"](\.\.?\/[^'"]+)['"]/g;

const seen = new Set();
const todo = [path.join(root, 'server/index.ts')];
while (todo.length) {
  const file = todo.pop();
  if (seen.has(file) || !fs.existsSync(file)) continue;
  seen.add(file);
  for (const [, to] of fs.readFileSync(file, 'utf8').replace(TYPE_ONLY, '').matchAll(RELATIVE)) todo.push(path.resolve(path.dirname(file), to));
}
for (const file of [...seen].map((f) => path.relative(root, f)).sort()) if (!file.startsWith(`server${path.sep}`)) console.log(file);
