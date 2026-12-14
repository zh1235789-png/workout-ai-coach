// 2026-12-14：Gist の一覧は1ページ100件まで。100本を超えると同期用のGistが見つからなかった
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertLoads } from './harness.mjs';

const page = (n, hit) => Array.from({ length: n }, (_, i) => ({ id: 'g' + i, files: hit && i === n - 1 ? { [hit]: {} } : { 'other.json': {} } }));

test('同期用Gistが2ページ目以降にあっても見つける', async () => {
  const a = assertLoads({ today: '2026-12-14T08:00:00+09:00', storage: {} });
  const calls = [];
  const get = async p => { calls.push(p); const n = +new URLSearchParams(p.split('?')[1]).get('page'); return n < 3 ? page(100) : n === 3 ? page(5, 'target.json') : []; };
  const g = await a.findGist('target.json', get);
  assert.equal(g && g.id, 'g4');
  assert.equal(calls.length, 3);
});

test('最後のページ（100件未満）まで見て無ければ null', async () => {
  const a = assertLoads({ today: '2026-12-14T08:00:00+09:00', storage: {} });
  let n = 0;
  const get = async () => { n++; return n === 1 ? page(100) : page(20); };
  assert.equal(await a.findGist('target.json', get), null);
  assert.equal(n, 2);
  assert.equal(await a.findGist('target.json', async () => []), null);
});
