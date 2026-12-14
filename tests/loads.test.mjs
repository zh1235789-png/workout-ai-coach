// index.html が起動時に例外を出さないことの回帰テスト。
// 純粋関数のテストは関数定義さえあれば通るため、これが無いと
// 「起動した瞬間に落ちるアプリ」を緑のまま見逃す。
import { test } from 'node:test';
import { assertLoads } from './harness.mjs';

test('index.html が例外なく初期化できる', () => {
  assertLoads({ today: '2026-09-21T09:00:00+09:00' });
});

test('保存データが空でも初期化できる（初回起動）', () => {
  assertLoads({ today: '2026-09-21T09:00:00+09:00', storage: {} });
});

test('保存データが壊れていても初期化できる', () => {
  // localStorage の中身が壊れるのは実際に起こる。ここで落ちるとアプリが開かない
  const junk = { __proto__: null };
  assertLoads({ today: '2026-09-21T09:00:00+09:00', storage: new Proxy(junk, { get: () => 'not json{' }) });
});

test('記録が壊れていたら元の文字列を退避し、保存しても失わない（2026-12-14）', async () => {
  const assert = (await import('node:assert/strict')).default;
  const raw = '[{"date":"2026-12-01","exercises":[';
  const a = assertLoads({ today: '2026-12-14T08:00:00+09:00', storage: { wac_sessions: raw } });
  assert.equal(a.$('getSessions().length'), 0);
  const bk = Object.keys(a.__store).filter(k => k.startsWith('wac_sessions.broken-'));
  assert.equal(bk.length, 1);
  assert.equal(a.__store[bk[0]], raw);
  assert.ok(a.__store.wac_sessions_broken);
  // 2回目以降は退避を増やさない
  a.$('getSessions(); saveSessions([{ id: "s1", date: "2026-12-14", exercises: [] }])');
  assert.equal(Object.keys(a.__store).filter(k => k.startsWith('wac_sessions.broken-')).length, 1);
  assert.equal(a.__store[bk[0]], raw);
  a.$('render()');
});

test('退避に失敗したら（容量不足など）記録を上書きしない（Codex指摘）', async () => {
  const assert = (await import('node:assert/strict')).default;
  const a = assertLoads({ today: '2026-12-14T08:00:00+09:00', storage: {} });
  a.$('localStorage.setItem = (k, v) => { if (String(k).includes(".broken-")) throw new Error("QuotaExceeded"); __store[k] = String(v); }');
  a.__store.wac_sessions = '[{"date":';
  a.$('saveSessions([{ id: "s1", date: "2026-12-14", exercises: [] }]); writeSessionsRaw([])');
  assert.equal(a.__store.wac_sessions, '[{"date":');
});
