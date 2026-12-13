// The optional server scripts copy commands into /usr/local (taskdesk-backup, taskdesk-reboot-if-needed, …). An update
// runs install-server.sh without them, so install-server.sh itself must bring the installed copies up to date, else a
// fix in one of them never reaches a server that already has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/** install-server.sh's part for the optional server pieces, run as an update runs it (no WITH_* set). */
function runOptionalPart(prefix) {
  const src = read('scripts/install-server.sh');
  const from = src.indexOf('if [ "${WITH_AUTO_REBOOT:-0}" = 1 ]; then');
  const to = src.indexOf('TS_NAME=""');
  assert.ok(from > 0 && to > from, 'the part of install-server.sh with the optional server pieces');
  const script = `set -euo pipefail\nstep() { :; }\nwarn() { printf 'warn: %s\\n' "$*"; }\n${src.slice(from, to)}`;
  return execFileSync('bash', ['-c', script], { env: { PATH: process.env.PATH, APP: ROOT, TASKDESK_COMMANDS_ROOT: prefix }, encoding: 'utf8' });
}

test('an update brings the installed server commands to the new version, and installs none', () => {
  const prefix = fs.mkdtempSync(path.join(os.tmpdir(), 'td-commands-'));
  try {
    const sbin = path.join(prefix, 'usr/local/sbin');
    fs.mkdirSync(sbin, { recursive: true });
    const backup = path.join(sbin, 'taskdesk-backup');
    const reboot = path.join(sbin, 'taskdesk-reboot-if-needed');
    fs.writeFileSync(backup, '#!/bin/sh\n# the copy of an older version\n', { mode: 0o750 });
    fs.writeFileSync(reboot, '#!/bin/sh\n# the copy of an older version\n', { mode: 0o750 });

    const out = runOptionalPart(prefix);
    assert.equal(fs.readFileSync(backup, 'utf8'), read('scripts/server/taskdesk-backup'));
    assert.equal(fs.readFileSync(reboot, 'utf8'), read('scripts/server/reboot-if-needed.sh'));
    assert.equal(fs.statSync(backup).mode & 0o777, 0o750);
    assert.doesNotMatch(out, /warn:/);
    assert.deepEqual(fs.readdirSync(sbin).sort(), ['taskdesk-backup', 'taskdesk-reboot-if-needed']);
    assert.ok(!fs.existsSync(path.join(prefix, 'usr/local/bin')), 'nothing new is installed');
    assert.equal(runOptionalPart(prefix).trim(), '', 'up to date: nothing to say');
  } finally {
    fs.rmSync(prefix, { recursive: true, force: true });
  }
});

test('every command the server scripts copy into /usr/local is kept up to date', () => {
  const dir = path.join(ROOT, 'scripts/server');
  const copied = new Set();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sh'))) {
    const src = read(`scripts/server/${f}`);
    const vars = new Map([...src.matchAll(/^([A-Z_]+)=(\/usr\/local\/\S+)$/gm)].map((m) => [m[1], m[2]]));
    for (const m of src.matchAll(/\binstall_copy "\$HERE\/([\w.-]+)" "?(\$[A-Z_]+|\/usr\/local\/[\w./-]+)"?/g)) {
      const dest = m[2].startsWith('$') ? vars.get(m[2].slice(1)) : m[2];
      if (dest) copied.add(`${m[1]} ${dest}`);
    }
  }
  assert.ok(copied.size >= 6, `found: ${[...copied]}`);
  const kept = new Set([...read('scripts/server/refresh-commands.sh').matchAll(/^refresh (\S+) (\S+) \d+$/gm)].map((m) => `${m[1]} ${m[2]}`));
  assert.deepEqual([...kept].sort(), [...copied].sort());
});
