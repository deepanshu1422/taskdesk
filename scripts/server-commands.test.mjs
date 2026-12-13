// The optional server scripts copy commands into /usr/local (taskdesk-backup, taskdesk-reboot-if-needed, …). An update
// does not run them again; install-server.sh runs refresh-commands.sh, which brings the copies that are there up to date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = new URL('./server/refresh-commands.sh', import.meta.url).pathname;
const server = (f) => fs.readFileSync(new URL(`./server/${f}`, import.meta.url), 'utf8');

test('an update brings the installed server commands to the new version, and installs none', () => {
  const prefix = fs.mkdtempSync(path.join(os.tmpdir(), 'td-commands-'));
  try {
    const sbin = path.join(prefix, 'usr/local/sbin');
    fs.mkdirSync(sbin, { recursive: true });
    const backup = path.join(sbin, 'taskdesk-backup');
    fs.writeFileSync(backup, '#!/bin/sh\n# the copy of an older version\n', { mode: 0o750 });
    const run = () => execFileSync('bash', [script], { env: { PATH: process.env.PATH, TASKDESK_COMMANDS_ROOT: prefix }, encoding: 'utf8' });

    assert.match(run(), /taskdesk-backup updated/);
    assert.equal(fs.readFileSync(backup, 'utf8'), server('taskdesk-backup'));
    assert.deepEqual(fs.readdirSync(sbin), ['taskdesk-backup']);
    assert.equal(run().trim(), '', 'up to date: nothing to say');
  } finally {
    fs.rmSync(prefix, { recursive: true, force: true });
  }
});
