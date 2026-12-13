import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askArchive, foundInArchive } from './tasksearch.ts';

test('an archived task shows for the search the service found it for, and only for that one', () => {
  const found = { q: 'zebra', ids: new Set(['a1']) };
  assert.equal(foundInArchive({ id: 'a1', status: 'archived' }, 'zebra ', found), true);
  assert.equal(foundInArchive({ id: 'a1', status: 'archived' }, 'payment', found), false);
  assert.equal(foundInArchive({ id: 'a1', status: 'input' }, 'zebra', found), false);
});

test('a slow answer for an earlier search is dropped once a newer one is asked', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const got: string[] = [];
  let answerFirst = (_: string) => {};
  const dropFirst = askArchive(() => new Promise<string>((r) => (answerFirst = r)), (p) => got.push(p));
  t.mock.timers.tick(250);
  dropFirst();
  askArchive(() => Promise.resolve('zebra'), (p) => got.push(p));
  t.mock.timers.tick(250);
  answerFirst('invoice');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(got, ['zebra']);
});
