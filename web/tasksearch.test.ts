import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archivePage, slimTask } from '../server/tasklist.ts';
import { matchesSearch, showsInSearch } from './tasksearch.ts';

const task = (id: string, title: string, prompt: string, brief = '') => ({ id, title, prompt, brief, cwd: '/tmp/shop', status: 'archived' as const, updatedAt: 1, archivedAt: 1 });

test('words match in any order and in any field, the brief too', () => {
  const t = task('a1', 'Fix the flaky login test', 'CI fails now and then', 'Retries hid a race');
  for (const q of ['login flaky', 'login race', 'shop login', '  ', 'FLAKY']) assert.equal(matchesSearch(t, q), true, q);
  assert.equal(matchesSearch(t, 'login payment'), false);
});

test('every task the service finds in the archive shows, also for a word the list cut off', () => {
  const all = [task('a1', 'Fix the flaky login test', `${'Look at the logs. '.repeat(50)}Then check the zebra fixture.`), task('a2', 'Update the readme', 'docs')];
  const page = archivePage(all, { q: 'zebra' });
  assert.deepEqual(page.tasks.map((t) => t.id), ['a1']);
  // What the app holds of it: the slim copy, without "zebra".
  const slim = slimTask(page.tasks[0]);
  assert.equal(matchesSearch(slim, 'zebra'), false);
  const found = { q: 'zebra', ids: new Set(page.tasks.map((t) => t.id)) };
  assert.equal(showsInSearch(slim, 'zebra ', found), true);
  // An answer for another search says nothing about this one, nor about a task that is no longer archived.
  assert.equal(showsInSearch(slim, 'payment', found), false);
  assert.equal(showsInSearch({ ...slim, status: 'input' }, 'zebra', found), false);
});
