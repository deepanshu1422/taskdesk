// A fresh scheduled run that goes on after an interruption (a service restart, a retry) is still that job's run: its
// end counts for the job and a quiet one needs nobody. Runs against a fake Claude Code that speaks stream-json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until } from './testuntil.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-freshresume-'));
const data = path.join(dir, 'data');
const work = path.join(dir, 'work');
for (const d of [data, work]) fs.mkdirSync(d);
const turns = path.join(dir, 'turns');
const answer = path.join(dir, 'answer');
process.env.TASKDESK_DATA = data;
process.env.HOME = dir;

// The fake answers every message with the text of `answer` and logs it (the orchestrator's calls would show up too).
const fake = path.join(dir, 'fake-claude.mjs');
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
import fs from 'node:fs';
import readline from 'node:readline';
const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
const sid = 's-run';
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.type === 'control_request') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: m.request?.subtype === 'initialize' ? { commands: [], models: [], account: {}, output_style: 'default', available_output_styles: [] } : {} } });
  } else if (m.type === 'user') {
    fs.appendFileSync(${JSON.stringify(turns)}, JSON.stringify(m.message.content) + '\\n');
    const text = fs.readFileSync(${JSON.stringify(answer)}, 'utf8');
    out({ type: 'system', subtype: 'init', session_id: sid, mcp_servers: [], tools: [], model: 'x', cwd: process.cwd(), permissionMode: 'bypassPermissions', apiKeySource: 'none', slash_commands: [], output_style: 'default', uuid: 'i-1' });
    out({ type: 'user', message: m.message, session_id: sid, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    out({ type: 'assistant', message: { id: 'm-1', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text }], stop_reason: null, usage: {} }, parent_tool_use_id: null, session_id: sid, uuid: 'a-1' });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, duration_api_ms: 1, num_turns: 1, result: text, session_id: sid, total_cost_usd: 0, usage: {}, uuid: 'r-1' });
  }
});
process.stdin.on('end', () => process.exit(0));
`,
);
fs.chmodSync(fake, 0o755);
process.env.TASKDESK_CLAUDE = fake;

const store = await import('./store.ts');
const { recover } = await import('./runner.ts');
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));

/** A task whose scheduled fresh run was at work when the service stopped. */
function cutRun(failures = 0) {
  const task = store.createTask({ prompt: 'p', cwd: work, model: 'opus' });
  store.updateTask(task.id, {
    status: 'working',
    busy: true,
    pending: null,
    workflow: { jobs: [{ id: 'job1', cron: '0 9 * * *', prompt: 'Check the mail.', fresh: true, failures, nextRunAt: Date.now() + 3_600_000 }] },
    freshRun: { jobId: 'job1', sessionId: 's-run', lastUuid: null, startedAt: Date.now() },
  });
  return task.id;
}

test('a fresh run resumed after a restart still counts for its job, and a quiet end needs nobody', async () => {
  fs.writeFileSync(answer, 'Quiet: nothing new.');
  fs.rmSync(turns, { force: true });
  const id = cutRun(2);
  recover();
  await until('the turn ends', () => fs.existsSync(turns) && !store.getTask(id)!.busy && store.getTask(id)!.status !== 'working');
  const task = store.getTask(id)!;
  const job = task.workflow!.jobs[0];
  assert.equal(task.pending, null, 'a quiet end goes back to Scheduled');
  assert.equal(job.failures, 0, 'a good run ends the streak of failed ones');
  assert.ok(job.last, 'the job has its last result');
  assert.equal(fs.readFileSync(turns, 'utf8').trim().split('\n').length, 1, 'no orchestrator call for a scheduled run');
});

test('a failed end of a resumed fresh run counts as a failed run', async () => {
  fs.writeFileSync(answer, 'Failed: the mail server does not answer.');
  fs.rmSync(turns, { force: true });
  const id = cutRun();
  recover();
  await until('the turn ends', () => fs.existsSync(turns) && !store.getTask(id)!.busy && store.getTask(id)!.status !== 'working');
  assert.equal(store.getTask(id)!.workflow!.jobs[0].failures, 1);
});
