// 自宅のケトルベル（2026-10-28 ハムリハから反映）。有酸素の記録の1種類として残し、
// 内容メモが一覧・プロンプトに出ること、脚トレの判断にプロンプトで使われることを確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, norm } from './harness.mjs';

const TODAY = '2026-10-28T09:00:00+09:00';
const kb = (date, cardio, kbNote) => ({ id: 'k-' + date + cardio, type: 'cardio', date, cardio, pain: 0, cardioMin: 15, cardioKm: null, kbNote });
const app = (list) => loadApp({ today: TODAY, storage: { wac_sessions: JSON.stringify(list) }, expectClean: true });

test('ケトルベルの記録は内容メモ付きで表示される', () => {
  const a = app([]);
  assert.equal(a.cardioDetailLabel(kb('2026-10-27', 'kb', 'スイング15×5 16kg')), '（15分 / スイング15×5 16kg）');
  assert.equal(a.cardioName('kbtabata').trim(), '🏋️ KBタバタ');
});

test('同じ日にランとKBタバタがあれば代表はラン、ラベルは両方', () => {
  const a = app([kb('2026-10-28', 'kbtabata', 'ブロックA'), { id: 'r', type: 'cardio', date: '2026-10-28', cardio: 'run', cardioMin: 30, cardioKm: 5 }]);
  const s = a.cardioSummaryForDate('2026-10-28');
  assert.equal(s.cardio, 'run');
  assert.equal(s.label, 'ランニング＋KBタバタ');
});

test('直近のケトルベルとルールがプロンプトに入る', () => {
  const a = app([kb('2026-10-26', 'kbtabata', 'ブロックA 16kg')]);
  const p = a.buildPrompt('1', 'none', null, 0);
  assert.match(p, /2026-10-26: KBタバタ（15分 \/ ブロックA 16kg）/);
  assert.match(p, /【自宅のケトルベル】/);
  assert.match(p, /火・金の週2回やります（2026-12-13〜/);
  assert.match(p, /火=しっかり（スイング＋スナッチ＋ブルガリアン。翌朝がロング走なのでRDLなし）、金=朝に腕タバタ＋しっかり（＋RDL）＋最後に体幹タバタ、月・木=完全休養、水・土・日=なし/);
  assert.match(p, /スナッチで手首が痛む日は両手スイングに戻す/);
  assert.match(p, /KBタバタは火曜だけの週1回/);
  assert.match(p, /直近7日にKBタバタが2回以上、金曜にKBタバタ、月・木にケトルベル、または火曜（翌朝ロング走）にRDL/);
  assert.match(p, /ランの日はランの後/);
  // 使わなくなったメニューはプロンプトに出さない
  assert.doesNotMatch(p, /体幹・瞬発（旧/);
});

test('ケトルベルのメニュー選択: その日のおすすめ、複数選択で内容欄を作る、改行は1行に（2026-10-30、2026-11-25見直し）', () => {
  const a = app([]);
  // 2026-12-13〜 ケトルベルは火・金
  assert.deepEqual(norm(a.kbRecommend('2026-11-03', 'kb')), ['heavywed']);         // 火はRDLなし（翌朝ロング走）
  assert.deepEqual(norm(a.kbRecommend('2026-11-03', 'kbtabata')), ['tabata']);     // タバタは火だけ
  assert.deepEqual(norm(a.kbRecommend('2026-11-04', 'kb')), []);                 // 水はなし（ロング走）
  assert.deepEqual(norm(a.kbRecommend('2026-11-04', 'kbtabata')), []);
  assert.deepEqual(norm(a.kbRecommend('2026-11-07', 'kb')), []);                 // 土はなし
  assert.deepEqual(norm(a.kbRecommend('2026-11-06', 'kb')), ['heavy', 'armtabata', 'coretabata']);   // 金は朝に腕タバタ＋しっかり＋体幹タバタ
  assert.deepEqual(norm(a.kbRecommend('2026-11-06', 'kbtabata')), []);             // 金はタバタなし
  assert.deepEqual(norm(a.kbRecommend('2026-11-08', 'kb')), []);                 // 日はなし（朝ラン）
  assert.deepEqual(norm(a.kbRecommend('2026-11-08', 'kbtabata')), []);
  assert.deepEqual(norm(a.kbRecommend('2026-11-02', 'kb')), []);                 // 月・木は完全休養
  assert.deepEqual(norm(a.kbRecommend('2026-11-05', 'kb')), []);
  assert.deepEqual(norm(a.kbRecommend('2026-11-02', 'kbtabata')), []);
  const note = a.kbNoteFromMenus(['upper', 'light']);   // 並びは KB_MENUS の順
  assert.equal(note.split('\n').length, 2);
  assert.match(note, /^【軽め】かかと上げゴブレットスクワット 3×8〜10（3秒で下ろす）／片脚RDL 左右3×8\n【上半身】ハンマーカール/);
  const h = a.renderKbMenuPicker('2026-11-06', 'kb', ['heavy']);
  assert.match(h, /data-kbm="heavy" class="kbm-btn sel">しっかり ★/);
  assert.match(h, /data-kbm="coretabata" class="kbm-btn">体幹タバタ ★/);
  assert.match(h, /data-kbm="armtabata" class="kbm-btn">腕タバタ ★</);
  // 使わなくなったメニューは、選んである時だけ出す（過去の記録を開き直したとき用）
  assert.doesNotMatch(h, /data-kbm="light"|data-kbm="upper"|data-kbm="core"|data-kbm="reardelt"/);
  assert.match(a.renderKbMenuPicker('2026-11-08', 'kb', ['light']), /data-kbm="light" class="kbm-btn sel">軽め</);
  assert.equal(a.cardioDetailLabel({ cardio:'kb', cardioMin:20, kbNote:'【軽め】A\n【上半身】B' }), '（20分 / 【軽め】A　【上半身】B）');
});

test('ケトルベルは選んだメニューのセット数を0.5倍して部位別セット数に入れ、内訳を出す（2026-10-30）', () => {
  const sessions = [
    { id:'g', date:'2026-10-28', exercises:[{ name:'アームカール', sets:[{},{},{}] }] },
    { id:'k1', type:'cardio', cardio:'kb', date:'2026-10-29', kbMenus:['light'], kbNote:'x' },
    { id:'k2', type:'cardio', cardio:'kbtabata', date:'2026-10-30', kbMenus:['tabata', 'upper'] },
    { id:'k3', type:'cardio', cardio:'kb', date:'2026-10-30', kbNote:'手書きだけ' },            // 数えない
    { id:'r', type:'cardio', cardio:'run', date:'2026-10-30', kbMenus:['heavy'] },               // ケトルベル以外は数えない
    { id:'old', type:'cardio', cardio:'kb', date:'2026-10-10', kbMenus:['heavy'] },             // 範囲外
  ];
  const a = loadApp({ today:'2026-10-30T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  assert.deepEqual(norm(a.kbVolumeOf(sessions[1])), { 脚:3 });
  assert.deepEqual(norm(a.kbVolumeOf(sessions[2])), { 脚:2, 二頭筋:1.5, 三頭筋:1.5, 肩後部:1.5 });
  const v = a.weeklyVolume(0, 'rolling');
  assert.equal(v.kbCount, 2);
  assert.equal(v.sessionCount, 1);
  assert.equal(norm(v.byPart)['脚'], 5);
  assert.equal(norm(v.byPart)['二頭筋'], 4.5);   // ジム3＋KB1.5
  assert.deepEqual(norm(v.byPartKb), { 脚:5, 二頭筋:1.5, 三頭筋:1.5, 肩後部:1.5 });
  const p = a.buildPrompt('1', 'none', null, 0);
  assert.match(p, /（うちケトルベル2回分: 肩後部1\.5 二頭筋1\.5 三頭筋1\.5 脚5）/);
  assert.match(p, /記録で選んだメニューのセット数を0\.5倍して/);
  const card = a.renderWeeklyVolumeCard();
  assert.match(card, /うちKB5・/);
  assert.match(card, /自宅のケトルベル（2回）/);
});

test('ケトルベルだけの週でも部位別セット数をプロンプトに出す', () => {
  const a = loadApp({ today:'2026-10-30T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify([{ id:'k', type:'cardio', cardio:'kb', date:'2026-10-29', kbMenus:['heavy'] }]) } });
  assert.match(a.buildPrompt('1', 'none', null, 0), /【部位別セット数/);
});

test('月・木は完全休養。ジムの枠には数えない。旧メニューの記録は今までどおり数える（2026-11-25）', () => {
  const a = app([]);
  assert.deepEqual(norm(a.kbVolumeOf({ cardio:'kb', kbMenus:['core'] })), { 脚:4.5, 体幹:2, 僧帽筋:1.5 });
  assert.deepEqual(norm(a.kbVolumeOf({ cardio:'kb', kbMenus:['coretabata'] })), { 体幹:2 });
  assert.deepEqual(norm(a.kbVolumeOf({ cardio:'kb', kbMenus:['heavywed'] })), { 脚:4 });
  assert.equal(a.offDayPlanFor(1).kbLevel, null);
  assert.equal(a.offDayPlanFor(4).kbLevel, null);
  assert.equal(a.offDayPlanFor(1).label, '月');
  assert.equal(a.offDayPlanFor(3), null);
  assert.equal(a.nextGymSlot('2026-11-02').key, 'tue');      // 月の次の筋トレは火
  assert.equal(a.nextGymSlot('2026-11-04').key, 'fri');      // 水の次は木を飛ばして金
  const t = a.weekTableHtml('2026-11-02');
  assert.match(t, /<tr class="today"><td>月<\/td><td class="off">休養<\/td><td class="off">完全休養（手術日）<\/td><td>なし<\/td><\/tr>/);
  assert.match(t, /<tr><td>木<\/td><td class="off">休養<\/td><td class="off">完全休養（手術日）<\/td><td>なし<\/td><\/tr>/);
  const card = a.renderWeekScheduleCard('1', '2026-11-02');
  assert.match(card, /完全休養（手術日）。ジム・ラン・ケトルベルなし/);
  assert.match(card, /体幹タバタ（金・KBの最後）/);
  assert.match(card, /片手スナッチ 1分ごとに左右5回×5分/);
  assert.doesNotMatch(card, /体幹・瞬発/);
  const p = a.buildPrompt('1', 'none', null, 0);
  assert.match(p, /月・木は仕事（手術日）で完全休養（ジム・ラン・ケトルベルなし。2026-11-25〜）/);
  assert.match(p, /体幹タバタ 20秒動く／10秒休む×8本: ハロー→片膝立ちウッドチョップ右→左→プランク・プルスルー/);
  assert.match(p, /体幹タバタ（金曜）と腕タバタ（金の朝、週1回）は脚を使わないので「ケトルベル」として記録され/);
  assert.match(p, /腕タバタ（金の朝）: 20秒動く／10秒休む×8本: ハンマーカール（両腕同時）⇄フレンチプレスを交互に4周/);
});

test('腕タバタ（ハンマーカール⇄フレンチプレス）を選べて、二頭・三頭に0.5倍で入る（2026-11-12、金の朝だけ 2026-11-25〜）', () => {
  const a = app([]);
  assert.deepEqual(norm(a.kbVolumeOf({ cardio:'kb', kbMenus:['armtabata'] })), { 二頭筋:1, 三頭筋:1 });
  assert.deepEqual(norm(a.kbVolumeOf({ cardio:'kb', kbMenus:['upper', 'armtabata'] })), { 二頭筋:2.5, 三頭筋:2.5, 肩後部:1.5 });
  const h = a.renderKbMenuPicker('2026-11-20', 'kb', ['armtabata']);
  assert.match(h, /data-kbm="armtabata" class="kbm-btn sel">腕タバタ ★</);
  assert.deepEqual(norm(a.kbRecommend('2026-11-10', 'kb')), ['heavywed']);   // 火は腕タバタをおすすめしない（週1回、金だけ）
  assert.deepEqual(norm(a.kbRecommend('2026-11-15', 'kb')), []);   // 日はケトルベルなし
  assert.match(a.kbNoteFromMenus(['armtabata']), /^【腕タバタ】20秒動く／10秒休む×8本: ハンマーカール（両腕同時）/);
  assert.match(a.renderWeekScheduleCard('1', '2026-11-12'), /🔔 腕タバタ（金の朝）/);
});
