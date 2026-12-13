import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, norm } from './harness.mjs';

const app = () => loadApp({ today: '2026-09-21T09:00:00+09:00' });

// ===== extractJsonObject(): 前後の文章から最初のJSONを切り出す =====

test('extractJsonObject() は前後に文章があっても本体を取り出す', () => {
  assert.equal(app().extractJsonObject('はい、こちらです。{"a":1} 以上です。'), '{"a":1}');
});

test('extractJsonObject() は入れ子の括弧で早期終了しない', () => {
  assert.equal(app().extractJsonObject('x {"a":{"b":{"c":1}}} y'), '{"a":{"b":{"c":1}}}');
});

test('extractJsonObject() は文字列中の } に引っかからない', () => {
  assert.equal(app().extractJsonObject('{"note":"閉じ括弧 } を含む","a":1}'),
    '{"note":"閉じ括弧 } を含む","a":1}');
});

test('extractJsonObject() はエスケープされた引用符を正しく扱う', () => {
  assert.equal(app().extractJsonObject('{"note":"He said \\"hi\\" }","a":1}'),
    '{"note":"He said \\"hi\\" }","a":1}');
});

test('extractJsonObject() は { が無ければ null', () => {
  assert.equal(app().extractJsonObject('JSONはありません'), null);
});

test('extractJsonObject() は閉じられていなければ null（途中で切れた回答）', () => {
  assert.equal(app().extractJsonObject('{"a":1, "b":'), null);
});

// ===== tidyJson() =====

test('tidyJson() はスマートクォートを直す', () => {
  assert.equal(app().tidyJson('{“a”:1}'), '{"a":1}');
});

test('tidyJson() は末尾カンマを除去する', () => {
  const a = app();
  assert.equal(a.tidyJson('{"a":1,}'), '{"a":1}');
  assert.equal(a.tidyJson('[1,2,]'), '[1,2]');
  assert.equal(a.tidyJson('{"a":[1,2,], }'), '{"a":[1,2]}');
});

// ===== parseClaudeJson(): Claudeの回答をそのまま貼れることが要件 =====

test('parseClaudeJson() は素のJSONを読む', () => {
  assert.deepEqual(norm(app().parseClaudeJson('{"a":1}')), { a: 1 });
});

test('parseClaudeJson() はコードフェンス付きを読む', () => {
  assert.deepEqual(norm(app().parseClaudeJson('```json\n{"a":1}\n```')), { a: 1 });
});

test('parseClaudeJson() は言語指定なしのフェンスも読む', () => {
  assert.deepEqual(norm(app().parseClaudeJson('```\n{"a":1}\n```')), { a: 1 });
});

test('parseClaudeJson() は前後の説明文を無視する', () => {
  assert.deepEqual(norm(app().parseClaudeJson('分析しました。\n{"a":1}\nご確認ください。')), { a: 1 });
});

test('parseClaudeJson() は末尾カンマやスマートクォートを救済する', () => {
  assert.deepEqual(norm(app().parseClaudeJson('{"a":1,}')), { a: 1 });
  assert.deepEqual(norm(app().parseClaudeJson('{“a”:1}')), { a: 1 });
});

test('parseClaudeJson() は空入力を拒否する', () => {
  assert.throws(() => app().parseClaudeJson('   '), /内容が空/);
});

test('parseClaudeJson() は配列を受け付けない（オブジェクト前提のため）', () => {
  assert.throws(() => app().parseClaudeJson('[1,2,3]'), /JSON/);
});

test('parseClaudeJson() は途中で切れた回答を明示的に弾く', () => {
  assert.throws(() => app().parseClaudeJson('{"a":1, "b":'), /途中で切れ/);
});

test('parseClaudeJson() は { が無いとき貼り直しを促す', () => {
  assert.throws(() => app().parseClaudeJson('すみません、出力できません'), /見当たりません/);
});

// ===== validateResult(): 形が違う出力に気づく =====

const ok = () => ({ exercises: [], next_menu: {} });

test('validateResult() は exercises が配列でなければ弾く', () => {
  assert.throws(() => app().validateResult({ next_menu: {} }), /exercises/);
});

test('validateResult() は next_menu が無ければ弾く', () => {
  assert.throws(() => app().validateResult({ exercises: [] }), /next_menu/);
});

test('validateResult() は不足項目をまとめて知らせる', () => {
  assert.throws(() => app().validateResult({}), /exercises, next_menu/);
});

test('validateResult() は date が無ければ今日を補う', () => {
  assert.equal(app().validateResult(ok()).date, '2026-09-21');
});

test('validateResult() は既にある date を上書きしない', () => {
  const o = ok(); o.date = '2026-09-01';
  assert.equal(app().validateResult(o).date, '2026-09-01');
});

test('validateResult() は種目名が無くても既定値で通す', () => {
  const o = ok(); o.exercises = [{}];
  assert.equal(norm(app().validateResult(o)).exercises[0].name, '種目');
});

test('validateResult() は sets が配列でなければ空配列にする', () => {
  const o = ok(); o.exercises = [{ name: 'ベンチ', sets: 'まちがい' }];
  assert.deepEqual(norm(app().validateResult(o)).exercises[0].sets, []);
});

test('validateResult() は maxRM 未指定を null にする', () => {
  const o = ok(); o.exercises = [{ name: 'ベンチ' }];
  assert.equal(norm(app().validateResult(o)).exercises[0].maxRM, null);
});

// ===== 小さなユーティリティ =====

test('parseRestSeconds() は秒表記をそのまま読む', () => {
  const a = app();
  assert.equal(a.parseRestSeconds('90秒'), 90);
  assert.equal(a.parseRestSeconds('180'), 180);
});

test('parseRestSeconds() は分表記を秒に直す', () => {
  const a = app();
  assert.equal(a.parseRestSeconds('3分'), 180);
  assert.equal(a.parseRestSeconds('1分'), 60);
});

test('parseRestSeconds() は範囲外と空を null にする', () => {
  const a = app();
  assert.equal(a.parseRestSeconds('700'), null);   // 600秒超
  assert.equal(a.parseRestSeconds('0'), null);
  assert.equal(a.parseRestSeconds(''), null);
  assert.equal(a.parseRestSeconds('しっかり休む'), null);
});

test('parseRestSeconds() は「2分30秒」の秒側を落とす（既知の割り切り）', () => {
  assert.equal(app().parseRestSeconds('2分30秒'), 120);
});

test('numOrNull() は空と非数値を null にする', () => {
  const a = app();
  assert.equal(a.numOrNull(''), null);
  assert.equal(a.numOrNull('  '), null);
  assert.equal(a.numOrNull(null), null);
  assert.equal(a.numOrNull(undefined), null);
  assert.equal(a.numOrNull('abc'), null);
  assert.equal(a.numOrNull('60'), 60);
  assert.equal(a.numOrNull('62.5'), 62.5);
});

test('numOrNull() は 0 を null にしない（自重の記録が消えない）', () => {
  assert.equal(app().numOrNull('0'), 0);
});

test('fmtTime() は秒を m:ss にする', () => {
  const a = app();
  assert.equal(a.fmtTime(0), '0:00');
  assert.equal(a.fmtTime(9), '0:09');
  assert.equal(a.fmtTime(60), '1:00');
  assert.equal(a.fmtTime(185), '3:05');
});

test('fmtTime() は負の秒を 0:00 にする', () => {
  assert.equal(app().fmtTime(-5), '0:00');
});

test('escapeHtml() は HTML の特殊文字を実体参照にする', () => {
  assert.equal(app().escapeHtml(`<img src=x onerror="alert('1')">`),
    '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;');
});

test('escapeHtml() は & を二重エスケープしない', () => {
  assert.equal(app().escapeHtml('a & b'), 'a &amp; b');
});

test('escapeHtml() は null/undefined を空文字にし、0 は残す', () => {
  const a = app();
  assert.equal(a.escapeHtml(null), '');
  assert.equal(a.escapeHtml(undefined), '');
  assert.equal(a.escapeHtml(0), '0');
});

test('shiftMonth() は月を前後に動かす', () => {
  const a = app();
  assert.equal(a.shiftMonth('2026-09', 1), '2026-10');
  assert.equal(a.shiftMonth('2026-09', -1), '2026-08');
});

test('shiftMonth() は年をまたぐ', () => {
  const a = app();
  assert.equal(a.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(a.shiftMonth('2026-01', -1), '2025-12');
});

test('shiftMonth() は複数月ぶんも動かせる', () => {
  assert.equal(app().shiftMonth('2026-09', -12), '2025-09');
});

// ===== bodyPartOf(): 二頭筋と三頭筋を分けて数える =====

test('bodyPartOf() はカール系を二頭筋にする', () => {
  const a = app();
  for(const n of ['アームカール','インクラインカール','プリチャーカール','バイセップカール','コンセントレーションカール']){
    assert.equal(a.bodyPartOf(n), '二頭筋', n);
  }
});

test('bodyPartOf() はプレスダウン系を三頭筋にする', () => {
  const a = app();
  for(const n of ['トライセッププレスダウン','スカルクラッシャー','フレンチプレス','キックバック','ナローベンチプレス']){
    assert.equal(a.bodyPartOf(n), '三頭筋', n);
  }
});

test('bodyPartOf() は脚・背中の種目を腕に取られない', () => {
  const a = app();
  assert.equal(a.bodyPartOf('レッグカール'), '脚');
  assert.equal(a.bodyPartOf('レッグエクステンション'), '脚');
  assert.equal(a.bodyPartOf('バックエクステンション'), '広背筋');
});

test('BODY_PART_ORDER は腕と背中をまとめず、4つに分けている', () => {
  const order = norm(app().$('BODY_PART_ORDER'));
  assert.ok(!order.includes('腕'));
  assert.ok(!order.includes('背中'));
  assert.deepEqual(order, ['胸','広背筋','僧帽筋','肩前部','肩中部','肩後部','二頭筋','三頭筋','脚','体幹','その他']);
});

test('bodyPartOf() はナローグリップの背中種目を三頭筋にしない', () => {
  const a = app();
  assert.equal(a.bodyPartOf('ナローグリップラットプルダウン'), '広背筋');
  assert.equal(a.bodyPartOf('ナローグリップロウ'), '広背筋');
  assert.equal(a.bodyPartOf('ナローグリップベンチプレス'), '三頭筋');
});

test('bodyPartOf() は背中を広背筋と僧帽筋に分ける', () => {
  const a = app();
  assert.equal(a.bodyPartOf('ラットプルダウン'), '広背筋');
  assert.equal(a.bodyPartOf('シーテッドロウ'), '広背筋');
  assert.equal(a.bodyPartOf('懸垂'), '広背筋');
  assert.equal(a.bodyPartOf('シュラッグ'), '僧帽筋');
  assert.equal(a.bodyPartOf('デッドリフト'), '僧帽筋');
  assert.equal(a.bodyPartOf('ルーマニアンデッドリフト'), '脚');
  assert.equal(a.bodyPartOf('ロータリートルソー'), '体幹');
});

test('secondaryPartsOf() は補助的に使う部位を返す（主働筋は除く）', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('ベンチプレス')).sort(), ['三頭筋','肩前部']);
  assert.deepEqual(norm(a.secondaryPartsOf('ラットプルダウン')), ['二頭筋']);
  assert.deepEqual(norm(a.secondaryPartsOf('シーテッドロウ')).sort(), ['二頭筋','僧帽筋']);
  assert.deepEqual(norm(a.secondaryPartsOf('アームカール')), []);
});

test('weeklyVolume() は補助部位を0.5セットとして数える', () => {
  const sessions = [{ id:'s1', date:'2026-09-21', type:'strength', exercises:[
    { name:'ベンチプレス', sets:[{warmup:true},{},{},{},{}] },
    { name:'アームカール', sets:[{},{},{}] },
  ]}];
  const a = loadApp({ today:'2026-09-21T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  const v = norm(a.weeklyVolume(0).byPart);
  assert.equal(v['胸'], 4);        // 本番4セット（ウォームアップは除外）
  assert.equal(v['三頭筋'], 2);    // 4 × 0.5
  assert.equal(v['肩前部'], 2);    // 4 × 0.5
  assert.equal(v['肩中部'], undefined);
  assert.equal(v['二頭筋'], 3);
});

test('getVolumeTargets() は初期値を返し、保存値で上書きできる', () => {
  assert.deepEqual(norm(app().getVolumeTargets()['胸']), [12,20]);
  const a = loadApp({ storage:{ wac_vol_targets: JSON.stringify({ 胸:[8,14] }) } });
  assert.deepEqual(norm(a.getVolumeTargets()['胸']), [8,14]);
  assert.deepEqual(norm(a.getVolumeTargets()['脚']), [10,12]);   // 未設定の部位は初期値
});

test('getVolumeTargets() は壊れた保存値を無視する', () => {
  const a = loadApp({ storage:{ wac_vol_targets: '{"胸":"ダメ","脚":[5]}' } });
  assert.deepEqual(norm(a.getVolumeTargets()['胸']), [12,20]);
  assert.deepEqual(norm(a.getVolumeTargets()['脚']), [10,12]);
});

test('volumeClass() は目標の下限・上限で色を変える', () => {
  const a = app();
  assert.equal(a.volumeClass('胸', 0), '');
  assert.equal(a.volumeClass('胸', 11.5), ' low');
  assert.equal(a.volumeClass('胸', 12), ' good');
  assert.equal(a.volumeClass('胸', 20), ' good');
  assert.equal(a.volumeClass('胸', 20.5), ' over');
});

test('secondaryPartsOf() は複合種目の意図どおりに補助筋を割り当てる', () => {
  const a = app();
  // デッドリフトは主働=僧帽筋、補助=広背筋・脚
  assert.equal(a.bodyPartOf('デッドリフト'), '僧帽筋');
  assert.deepEqual(norm(a.secondaryPartsOf('デッドリフト')).sort(), ['広背筋','脚']);
  // スクワットは体幹にも0.5入る
  assert.deepEqual(norm(a.secondaryPartsOf('バーベルスクワット')), ['体幹']);
  // ショルダープレスは主働=肩前部、補助=三頭筋・肩中部（2026-11-12 肩を3つに分けた）
  assert.equal(a.bodyPartOf('ショルダープレス'), '肩前部');
  assert.deepEqual(norm(a.secondaryPartsOf('ショルダープレス')).sort(), ['三頭筋','肩中部']);
});

test('volumeClass() は渡した目標表を使う', () => {
  const a = app();
  assert.equal(a.volumeClass('胸', 9, { 胸:[8,14] }), ' good');
  assert.equal(a.volumeClass('胸', 9), ' low');   // 初期値は12〜20
});

test('bodyPartOf() はレッグレイズ系を体幹にする', () => {
  const a = app();
  assert.equal(a.bodyPartOf('レッグレイズ'), '体幹');
  assert.equal(a.bodyPartOf('ハンギングレッグレイズ'), '体幹');
  assert.equal(a.bodyPartOf('ニーレイズ'), '体幹');
  // 他のレッグ種目・レイズ種目は変わらない
  assert.equal(a.bodyPartOf('レッグプレス'), '脚');
  assert.equal(a.bodyPartOf('レッグカール'), '脚');
  assert.equal(a.bodyPartOf('サイドレイズ'), '肩中部');
});

test('bodyPartOf() は有酸素マシンを部位に数えない', () => {
  const a = app();
  for(const n of ['トレッドミル','アップライトバイク','リカンベントバイク','クロストレーナー','ステアクライマー']){
    assert.equal(a.bodyPartOf(n), 'その他', n);
  }
});

test('secondaryPartsOf() はインクライン/ダンベルプレスの補助筋も拾う', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('インクラインプレス')).sort(), ['三頭筋','肩前部']);
  assert.deepEqual(norm(a.secondaryPartsOf('インクラインダンベルプレス')).sort(), ['三頭筋','肩前部']);
});

test('secondaryPartsOf() は肘を曲げない種目で二頭筋を数えない', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('ストレートアームプルダウン')), []);
  assert.deepEqual(norm(a.secondaryPartsOf('ダンベルプルオーバー')), []);
});

test('secondaryPartsOf() は後部肩の種目で僧帽筋を数える', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('フェイスプル')), ['僧帽筋']);
  assert.deepEqual(norm(a.secondaryPartsOf('リアデルトフライ')), ['僧帽筋']);
});

test('secondaryPartsOf() はフライ系で三頭筋を数えない', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('ペクトラルフライ')), []);
  assert.deepEqual(norm(a.secondaryPartsOf('ダンベルフライ')), []);
  assert.deepEqual(norm(a.secondaryPartsOf('ケーブルクロスオーバー')), []);
});

test('secondaryPartsOf() は有酸素マシン・器具名で補助筋を数えない', () => {
  const a = app();
  assert.deepEqual(norm(a.secondaryPartsOf('ローイングマシン')), []);
  assert.deepEqual(norm(a.secondaryPartsOf('アップライトバイク')), []);
  assert.deepEqual(norm(a.secondaryPartsOf('パワーラック')), []);
});

test('weeklyVolume() は有酸素マシンをセット数に加えない', () => {
  const sessions = [{ id:'s1', date:'2026-09-21', type:'strength', exercises:[
    { name:'ローイングマシン', sets:[{},{},{}] },
    { name:'シーテッドロウ', sets:[{},{},{}] },
  ]}];
  const v = norm(loadApp({ today:'2026-09-21T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } }).weeklyVolume(0).byPart);
  assert.equal(v['広背筋'], 3);
  assert.equal(v['僧帽筋'], 1.5);   // シーテッドロウの分だけ
  assert.equal(v['二頭筋'], 1.5);
  assert.equal(v['その他'] || 0, 0);   // 有酸素マシンはどの部位にも入らない
});

// ===== weeklyVolume(): 暦週ではなく直近7日で数える =====

test('weeklyVolume() は直近7日（今日を含む）で数える', () => {
  const sessions = [
    { id:'a', date:'2026-09-24', type:'strength', exercises:[{ name:'アームカール', sets:[{},{}] }] },       // 今日
    { id:'b', date:'2026-09-18', type:'strength', exercises:[{ name:'アームカール', sets:[{},{}] }] },       // 6日前＝範囲内
    { id:'c', date:'2026-09-17', type:'strength', exercises:[{ name:'アームカール', sets:[{},{},{},{}] }] }, // 7日前＝範囲外
  ];
  const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  const cur = a.weeklyVolume(0);
  assert.equal(cur.from, '2026-09-18');
  assert.equal(cur.to, '2026-09-24');
  assert.equal(norm(cur.byPart)['二頭筋'], 4);
  assert.equal(cur.sessionCount, 2);
});

test('weeklyVolume(1) はその前の7日を返し、範囲が重ならない', () => {
  const sessions = [
    { id:'c', date:'2026-09-17', type:'strength', exercises:[{ name:'アームカール', sets:[{},{},{},{}] }] },
  ];
  const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  const prev = a.weeklyVolume(1);
  assert.equal(prev.from, '2026-09-11');
  assert.equal(prev.to, '2026-09-17');
  assert.equal(norm(prev.byPart)['二頭筋'], 4);
  assert.equal(norm(a.weeklyVolume(0).byPart)['二頭筋'] || 0, 0);
});

test('weeklyVolume() は曜日が変わっても窓がずれるだけで数え落ちない', () => {
  const sessions = [{ id:'a', date:'2026-09-21', type:'strength', exercises:[{ name:'アームカール', sets:[{},{},{}] }] }];
  const mon = loadApp({ today:'2026-09-21T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  const sun = loadApp({ today:'2026-09-27T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  assert.equal(norm(mon.weeklyVolume(0).byPart)['二頭筋'], 3);
  assert.equal(norm(sun.weeklyVolume(0).byPart)['二頭筋'], 3);   // 暦週なら翌週扱いで0になっていた
});

// ===== 集計期間の切り替え（直近7日 / 暦週） =====

test('weeklyVolume() は暦週モードだと日曜始まりで数える', () => {
  const sessions = [
    { id:'a', date:'2026-09-24', type:'strength', exercises:[{ name:'アームカール', sets:[{},{}] }] },   // 木
    { id:'b', date:'2026-09-19', type:'strength', exercises:[{ name:'アームカール', sets:[{},{}] }] },   // 前週の土
  ];
  const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions), wac_vol_range:'week' } });
  const cur = a.weeklyVolume(0);
  assert.equal(cur.from, '2026-09-20');   // 日曜
  assert.equal(cur.to, '2026-09-26');     // 土曜
  assert.equal(norm(cur.byPart)['二頭筋'], 2);
  const prev = a.weeklyVolume(1);
  assert.equal(prev.from, '2026-09-13');
  assert.equal(norm(prev.byPart)['二頭筋'], 2);   // 9/19は前週に入る
});

test('getVolumeRange() の既定は直近7日で、保存値で切り替わる', () => {
  assert.equal(loadApp({}).getVolumeRange(), 'rolling');
  assert.equal(loadApp({ storage:{ wac_vol_range:'week' } }).getVolumeRange(), 'week');
  assert.equal(loadApp({ storage:{ wac_vol_range:'へんな値' } }).getVolumeRange(), 'rolling');
});

test('weeklyVolume() は引数でモードを上書きできる', () => {
  const sessions = [{ id:'b', date:'2026-09-19', type:'strength', exercises:[{ name:'アームカール', sets:[{},{}] }] }];
  const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  assert.equal(norm(a.weeklyVolume(0, 'rolling').byPart)['二頭筋'], 2);       // 5日前なので直近7日に入る
  assert.equal(norm(a.weeklyVolume(0, 'week').byPart)['二頭筋'] || 0, 0);     // 暦週では前週
});

test('renderWeeklyVolumeCard() は例外なくHTMLを返す（両モード）', () => {
  const sessions = [{ id:'a', date:'2026-09-24', type:'strength', exercises:[{ name:'ベンチプレス', sets:[{},{},{}] }] }];
  for(const range of ['rolling','week']){
    const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions), wac_vol_range: range } });
    const html = a.renderWeeklyVolumeCard();
    assert.match(html, /部位別セット数/);
    assert.match(html, /vol-range/);            // 切り替えボタンがある
    assert.match(html, /三頭筋/);
  }
});

test('renderTrends() と weeklyVolumeText() も例外なく動く（両モード）', () => {
  for(const range of ['rolling','week']){
    const a = loadApp({ today:'2026-09-24T09:00:00+09:00', storage:{ wac_vol_range: range } });
    assert.equal(typeof a.renderTrends(), 'string');
    assert.equal(typeof a.weeklyVolumeText(), 'string');
  }
});

// ===== 脚トレは3回に分散（2026-10-14） =====

test('buildPrompt() はジムの脚を土曜のレッグカールだけと伝え、旧カテゴリは定義に残さない（2026-11-25）', () => {
  const p = app().buildPrompt('1', 'none', null, 0);
  assert.match(p, /【脚トレ（2026-11-25 見直し）】/);
  assert.match(p, /ジムの脚は土曜のレッグカール3セットだけ（膝を曲げる側のハム/);
  assert.doesNotMatch(p, /火=レッグエクステンション/);
  assert.doesNotMatch(p, /ジムの脚トレは休止中/);
  assert.doesNotMatch(p, /"Delts\+": /);
  assert.doesNotMatch(p, /"Legs\+": /);
});

test('buildPrompt() はハムの痛みがある日はケトルベルを休むよう伝える', () => {
  const p = app().buildPrompt('1', 'none', null, 0);
  assert.match(p, /痛みが1以上の日は、notesで自宅のケトルベルを休むかゴブレットスクワットだけにする/);
  assert.doesNotMatch(p, /拮抗筋スーパーセット/);
});

test('脚の目標は10〜12。旧初期値(12〜20)で保存済みなら起動時に1回だけ置き換え、自分で変えた値は残す', () => {
  const old = loadApp({ storage:{ wac_vol_targets: JSON.stringify({ 胸:[12,20], 脚:[12,20] }) } });
  assert.deepEqual(norm(old.getVolumeTargets()['脚']), [10,12]);
  assert.deepEqual(norm(old.getVolumeTargets()['胸']), [12,20]);
  const mine = loadApp({ storage:{ wac_vol_targets: JSON.stringify({ 脚:[8,14] }) } });
  assert.deepEqual(norm(mine.getVolumeTargets()['脚']), [8,14]);
  // 移行済みなら、あとで自分で12〜20に戻した値も触らない
  const back = loadApp({ storage:{ wac_vol_targets: JSON.stringify({ 脚:[12,20] }), wac_leg_target_2026_10:'1' } });
  assert.deepEqual(norm(back.getVolumeTargets()['脚']), [12,20]);
});

test('buildPrompt() はmustを曜日の必須（火土6・水金5）、optionalを脚1種目＋上半身にする', () => {
  const p = app().buildPrompt('1', 'none', null, 0);
  assert.match(p, /must_exercises: 【このジムの曜日別メニュー】の次回の曜日の「必須」（火・土は6種目、水・金は5種目。種目名・セット数は表のまま/);
  assert.match(p, /optional_exercises: 【週の予定】で脚の1種目がある曜日はそれを最初に1種目＋上半身1種目、脚なしの曜日は上半身の1〜2種目/);
  assert.doesNotMatch(p, /合計8種目ちょうど/);
  assert.doesNotMatch(p, /2種目ともmust_exercises/);
  assert.doesNotMatch(p, /段階的に再開する提案/);
});

// ===== 記録は筋トレMEMO、ここは提案専用（2026-10-19） =====

test('buildPrompt() は筋トレを直近5回、有酸素を直近7日として別々に渡す', () => {
  const sessions = [];
  for (let d = 1; d <= 7; d++) {
    sessions.push({ id:'w'+d, date:`2026-09-0${d}`, exercises:[{ name:'ベンチプレス', sets:[{ weight:60+d, reps:8 }] }], next_menu:{ category:'Push' } });
  }
  for (let d = 10; d <= 20; d++) {
    sessions.push({ id:'c'+d, type:'cardio', date:`2026-09-${d}`, cardio:'run', cardioMin:30 });
  }
  const p = loadApp({ today:'2026-09-21T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } }).buildPrompt('1', 'none', null, 0);
  const hist = p.split('【直近の筋トレ履歴')[1].split('【直近7日の有酸素運動】')[0];
  assert.doesNotMatch(hist, /2026-09-02/);           // 6回前以前は入れない
  assert.match(hist, /2026-09-03[\s\S]*2026-09-07/);  // 有酸素が多くても筋トレ5回分は残る
  assert.doesNotMatch(hist, /有酸素のみ/);
  const cardio = p.split('【直近7日の有酸素運動】')[1].split('【')[0];
  assert.match(cardio, /2026-09-15/);
  assert.doesNotMatch(cardio, /2026-09-14/);          // 7日より前は入れない
});

test('exerciseHistorySummaryText() は全期間から種目ごとに前回・最高・推定1RM推移・回数をまとめる', () => {
  const sessions = [
    { id:'a', date:'2026-08-01', exercises:[{ name:'ラットプルダウン', sets:[{ weight:20, reps:15, warmup:true }, { weight:45, reps:10 }] }, { name:'懸垂', sets:[{ weight:null, reps:6 }] }] },
    { id:'b', date:'2026-09-01', exercises:[{ name:'ラットプルダウン', sets:[{ weight:52.5, reps:8 }] }] },
    { id:'c', date:'2026-10-17', exercises:[{ name:'ラットプルダウン', sets:[{ weight:50, reps:10 }, { weight:50, reps:9 }] }] },
    { id:'d', type:'cardio', date:'2026-10-18', cardio:'run' },
  ];
  const t = loadApp({ storage:{ wac_sessions: JSON.stringify(sessions) } }).exerciseHistorySummaryText();
  const lat = t.split('\n').find(l=>l.startsWith('ラットプルダウン'));
  assert.match(lat, /前回 10\/17 50kg×10, 50kg×9/);
  assert.match(lat, /最高 52.5kg×8（09\/01）/);          // アップの20kgは数えない
  assert.match(lat, /推定1RM 60→66.7kg（08\/01→10\/17）/);
  assert.match(lat, /計3回/);
  assert.match(t, /懸垂: 前回 08\/01 自重×6 ／ 最高 自重×6（08\/01） ／ 計1回/);
  assert.ok(t.indexOf('ラットプルダウン') < t.indexOf('懸垂'));   // 前回が新しい順
  assert.equal(loadApp().exerciseHistorySummaryText(), '');
});

// ===== 店舗別の軸種目（2026-10-19） =====

test('buildPrompt() は選んだジムの曜日別メニューをセット数つきで渡し、志村ではケーブル不可を明記する', () => {
  const shimura = loadApp({ today:'2026-10-19T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);   // 月 → 次は火
  assert.match(shimura, /■火（背中＋二頭）\n  必須（この順で固定）: 1\. チンニング（縦グリップ） \/ 2\. DPLシーテッドロー（縦グリップ・肘を体に沿わせる） .* 4\. ダンベルシュラッグ \/ 5\. リアデルトフライ（志村マシン） \/ 6\. インクラインダンベルカール\n  必須のセット数（本番セット。種目名には付けない）: 1=4 \/ 2=3 \/ 3=3 \/ 4=3 \/ 5=4 \/ 6=3/);
  assert.match(shimura, /■水（胸＋三頭）\n  必須（この順で固定）: 1\. マシンチェストプレス .* 5\. フレンチプレス（ダンベル1個を両手で持つ）\n  必須のセット数（本番セット。種目名には付けない）: 1=4 \/ 2=3 \/ 3=3 \/ 4=4 \/ 5=4/);
  assert.match(shimura, /■金（肩＋腕（任意））\n  必須（この順で固定）: 1\. ショルダープレス（志村マシン） \//);
  assert.match(shimura, /■土（胸と背中）\n  必須（この順で固定）: 1\. マシンチェストプレス \/ 2\. マシンインクラインプレス \/ 3\. フロントプル/);
  assert.doesNotMatch(shimura, /×\dセット/);   // 種目名にセット数をつなげない（AIが名前ごと返すと履歴の照合が崩れる）
  assert.match(shimura, /ケーブルマシンは使えません/);
  assert.match(shimura, /must_exercisesは、次回（火）の「必須」6種目を上の順番・上の種目名のままにしてください（セット数は上の数のまま/);
  const hongo = loadApp({ today:'2026-10-20T20:00:00+09:00' }).buildPrompt('2', 'none', null, 0);   // 火 → 次は水
  assert.match(hongo, /■火（背中＋二頭）\n  必須（この順で固定）: 1\. チンニング（縦グリップ）/);
  assert.match(hongo, /must_exercisesは、次回（水）の「必須」5種目/);
  assert.doesNotMatch(hongo, /ケーブルマシンは使えません/);
  for (const p of [shimura, hongo]) assert.match(p, /バーベルのベンチプレス・バーベルロウ・デッドリフト/);
});

test('DAY_MENUS（2026-11-25）: 火土6・水金5種目、セット数は種目と同じ数、志村にケーブル種目がない。必須3日で主な部位が週12セット以上', () => {
  const a = app();
  const m = a.$('DAY_MENUS');
  for (const g of ['1', '2']) {
    for (const [d, n] of [['tue', 6], ['wed', 5], ['fri', 5], ['sat', 6]]) {
      assert.equal(m[g][d].must.length, n, `${g} ${d}`);
      assert.equal(m[g][d].sets.length, n, `${g} ${d} sets`);
    }
    assert.ok(m[g].tue.must.some(n => /チンニング/.test(n)), `${g} 火にチンニング（週1回以上）`);
    assert.ok(m[g].tue.must.some(n => /シュラッグ/.test(n)), `${g} 火にシュラッグ`);
    assert.ok(m[g].fri.must.some(n => /ショルダープレス/.test(n)), `${g} fri`);
    // 胸と背中は週2回（水・土に胸、火・土に背中）
    for (const d of ['wed', 'sat']) assert.ok(m[g][d].must.some(n => a.bodyPartOf(n) === '胸'), `${g} ${d} 胸`);
    for (const d of ['tue', 'sat']) assert.ok(m[g][d].must.some(n => a.bodyPartOf(n) === '広背筋'), `${g} ${d} 背中`);
    // 必須の3日（火・水・土）だけで主な部位が週12セット以上（主働1.0＋補助0.5、セット数は sets）
    const vol = {};
    for (const d of ['tue', 'wed', 'sat']) m[g][d].must.forEach((n, i) => {
      vol[a.bodyPartOf(n)] = (vol[a.bodyPartOf(n)] || 0) + m[g][d].sets[i];
      a.secondaryPartsOf(n).forEach(p => vol[p] = (vol[p] || 0) + m[g][d].sets[i] * 0.5);
    });
    for (const p of ['胸', '広背筋', '僧帽筋']) assert.ok(vol[p] >= 12, `${g} ${p} ${vol[p]}`);
    assert.ok(vol['二頭筋'] >= 10, `${g} 二頭筋 ${vol['二頭筋']}`);   // 目標の下限は10
  }
  const shimuraNames = ['tue','wed','fri','sat'].flatMap(d => [...m['1'][d].must, ...m['1'][d].optional]);
  assert.ok(shimuraNames.every(n => !/ケーブル|ロープ/.test(n)), shimuraNames.join(','));
  assert.equal(a.nextGymSlot('2026-10-19').label, '火');   // 月(オフ) → 火
});

test('軸種目の部位分類: 肘を開くロウは僧帽筋が主働、ロープ種目は広背筋にしない、ダンベルプレスは胸', () => {
  const a = app();
  assert.equal(a.bodyPartOf('Tバーロウ（ワイド・肘を開く）'), '僧帽筋');
  assert.deepEqual(norm(a.secondaryPartsOf('ケーブルロウ（ワイド・肘を開く）')).sort(), ['二頭筋', '広背筋', '肩後部'].sort());
  assert.equal(a.bodyPartOf('DPLシーテッドロー（縦グリップ・肘を体に沿わせる）'), '広背筋');
  assert.equal(a.bodyPartOf('フロントプル'), '広背筋');
  assert.deepEqual(norm(a.secondaryPartsOf('フロントプル')), ['二頭筋']);
  assert.equal(a.bodyPartOf('ロープオーバーヘッドエクステンション'), '三頭筋');
  assert.equal(a.bodyPartOf('ダンベルプレス'), '胸');
  assert.equal(a.bodyPartOf('ダンベルショルダープレス'), '肩前部');
  // 肩は前部・中部・後部に分ける（2026-11-12）
  for (const [n, p] of [['ラテラルレイズ（マシン）','肩中部'], ['ケーブルサイドレイズ','肩中部'], ['ダンベルサイドレイズ','肩中部'], ['リアデルトフライ（志村マシン）','肩後部'], ['ケーブルリアデルトフライ','肩後部'], ['ダンベルリアレイズ','肩後部'], ['フェイスプル','肩後部'], ['フロントレイズ','肩前部'], ['アーノルドプレス','肩前部'], ['カーフレイズ','脚'], ['レッグレイズ','体幹']]) assert.equal(a.bodyPartOf(n), p, n);
  // 全軸種目が「その他」に落ちない
  const all = Object.values(a.$('DAY_MENUS')).flatMap(g => ['tue','wed','fri','sat'].flatMap(d => g[d].must));
  for (const n of all) assert.notEqual(a.bodyPartOf(n), 'その他', n);
});

test('buildPrompt() はスクワットとヒップスラストを再開後も提案しないと伝える', () => {
  const p = app().buildPrompt('2', 'none', null, 0);
  assert.match(p, /バーベル・スミス・フロントのスクワットとヒップスラストは提案しません/);
  assert.doesNotMatch(p, /A: スクワット系/);
});

// ===== 新しい刺激枠（2026-10-19） =====

test('buildPrompt() は新しい刺激枠を1種目求め、直近の提案を渡して重複を避けさせる', () => {
  const sessions = [
    { id:'a', date:'2026-09-10', exercises:[], next_menu:{ category:'Push', bonus_exercise:{ name:'ケーブルクロスオーバー', reason:'x' } } },
    { id:'b', date:'2026-09-14', exercises:[], next_menu:{ category:'Pull', bonus_exercise:{ name:'ワンハンドロウ', reason:'y' } } },
  ];
  const a = loadApp({ today:'2026-09-21T09:00:00+09:00', storage:{ wac_sessions: JSON.stringify(sessions) } });
  const p = a.buildPrompt('1', 'none', null, 0);
  assert.match(p, /直近に提案した新しい刺激: ケーブルクロスオーバー、ワンハンドロウ/);
  assert.match(p, /"bonus_exercise": \{"name":/);
  assert.match(p, /- bonus_exercise: 新しい刺激枠を1種目/);
  assert.match(app().buildPrompt('2', 'none', null, 0), /直近に提案した新しい刺激: なし/);
});

test('renderNextMenu() は新しい刺激枠を理由つきで表示し、無ければ出さない', () => {
  const a = app();
  const nm = { category:'Push', must_exercises:[], optional_exercises:[], bonus_exercise:{ name:'ダンベルプルオーバー', target:'2セット×12回 10kg', rest:'60秒', reason:'胸と広背筋を伸びた位置で鍛えられる' } };
  const html = a.renderNextMenu(nm);
  assert.match(html, /新しい刺激（さらに余裕があれば）/);
  assert.match(html, /ダンベルプルオーバー/);
  assert.match(html, /💡 胸と広背筋を伸びた位置で鍛えられる/);
  assert.doesNotMatch(a.renderNextMenu({ must_exercises:[], optional_exercises:[] }), /新しい刺激/);
});

// ===== 週の予定で脚のタイプを決める（2026-10-20） =====

test('nextGymSlot() は月・木を飛ばし、土と日を別の枠として次の筋トレ日を返す', () => {
  const a = app();
  assert.equal(a.nextGymSlot('2026-10-20').label, '水');   // 火 → 水
  assert.equal(a.nextGymSlot('2026-10-21').label, '金');   // 水 → (木オフ) → 金
  assert.equal(a.nextGymSlot('2026-10-23').label, '土');   // 金 → 土
  assert.equal(a.nextGymSlot('2026-10-24').label, '日');   // 土 → 日
  assert.equal(a.nextGymSlot('2026-10-25').label, '火');   // 日 → (月オフ) → 火
  assert.equal(a.nextGymSlot('2026-10-19').label, '火');   // 月(オフ) → 火
});

test('buildPrompt() は曜日で部位とジムの脚1種目を指定し、ケトルベルの強さを渡す（2026-11-25）', () => {
  const tue = loadApp({ today:'2026-10-20T20:00:00+09:00' }).buildPrompt('1', 'run', null, 0);
  assert.match(tue, /【週の予定（曜日ごとの部位とジムの脚）】/);
  assert.match(tue, /次回の筋トレは「水（胸＋三頭）」の予定です。次回メニューの脚は入れないでください（この曜日はジムの脚なし/);
  assert.match(tue, /next_menu.categoryには「胸＋三頭」/);
  assert.match(tue, /- 火: 背中＋二頭 \/ ラン=なし \/ ジムの脚=なし \/ 自宅ケトルベル=しっかり（スイング＋スナッチ＋ブルガリアン。RDLはしない。KBタバタ可＝週1回はここだけ）　※翌朝がロング走なので、RDLとジムの脚はやらない/);
  assert.match(tue, /・しっかり（火・RDLなし）: 両手スイング 1分ごとに10回×5分 \/ 片手スナッチ 1分ごとに左右5回×5分（手首が痛む日は両手スイングに戻す） \/ ゴブレット・ブルガリアンスクワット 左右3×8〜10\n/);
  assert.match(tue, /・しっかり（金）: 両手スイング 1分ごとに10回×5分 \/ 片手スナッチ 1分ごとに左右5回×5分（手首が痛む日は両手スイングに戻す） \/ ゴブレット・ブルガリアンスクワット 左右3×8〜10 \/ RDL 3×10/);
  assert.match(tue, /・腕タバタ（金の朝）: 20秒動く/);
  assert.match(tue, /- 水: 胸＋三頭 \/ ラン=ロング走（朝） \/ ジムの脚=なし　※朝にロング走/);
  assert.match(tue, /- 金: 肩＋腕（任意） \/ ラン=なし \/ ジムの脚=なし \/ 自宅ケトルベル=朝に腕タバタ4分（週1回）。しっかり（スイング＋スナッチ＋ブルガリアン＋RDL。KBタバタはしない）＋最後に体幹タバタ4分/);
  assert.match(tue, /- 土: 胸と背中 \/ ラン=なし（第1・3・5土曜は朝から仕事）（第2・4土曜の週は 朝ラン（Greg 5K。第2・4土曜だけ。筋トレは午後にして間をあける/);
  assert.match(tue, /- 日: 振替（金に行けなかったら肩＋腕） \/ ラン=朝ラン（Greg 5K。イージーかスピード練習） \/ ジムの脚=なし　※/);
  assert.doesNotMatch(tue, /ジョグ/);
  for (const [day, next, leg] of [['2026-10-23','土（胸と背中）','レッグカール（3〜4秒かけて下ろす）']]) {
    const p = loadApp({ today: day + 'T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);
    assert.match(p, new RegExp('次回の筋トレは「' + next.replace(/[()（）]/g, '.') + '」の予定です。次回メニューの脚は「' + leg.replace(/[()（）]/g, '.') + '」を1種目だけoptional_exercisesの最初に入れてください'));
  }
  for (const [day, next] of [['2026-10-21','金（肩＋腕（任意））'], ['2026-10-25','火（背中＋二頭）']]) {
    const p = loadApp({ today: day + 'T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);
    assert.match(p, new RegExp('次回の筋トレは「' + next.replace(/[()（）]/g, '.') + '」の予定です。次回メニューの脚は入れないでください'));
  }
  const sat = loadApp({ today:'2026-10-24T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);
  assert.match(sat, /次回の筋トレは「日（振替（金に行けなかったら肩＋腕））」の予定です。次回メニューの脚は入れないでください/);
  assert.match(sat, /次回は日曜（振替枠）です。今週（月曜〜）に必須の火（背中）・水（胸）・土（胸と背中）で行けなかった曜日があれば/);
});

test('チンニングが今週まだなら、日曜はmustに入れさせ、土曜までは予定どおり。済みならそう伝える', () => {
  const none = loadApp({ today:'2026-10-24T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);   // 土 → 次は日
  assert.match(none, /今週のチンニング: まだ。.*日曜のmust_exercisesに必ずチンニング（縦グリップ）/);
  const fri = loadApp({ today:'2026-10-23T20:00:00+09:00' }).buildPrompt('1', 'none', null, 0);    // 金 → 次は土
  assert.match(fri, /今週のチンニング: まだ。.*土曜までのメニューに入っているので、そのとおりに/);
  const done = loadApp({ today:'2026-10-24T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify([
    { id:'a', date:'2026-10-21', exercises:[{ name:'チンニング（縦グリップ）', sets:[{ weight:null, reps:8 }] }] },
  ]) } }).buildPrompt('1', 'none', null, 0);
  assert.match(done, /今週のチンニング: 済み/);
  // 先週のチンニングは数えない（週は月曜始まり）
  const last = loadApp({ today:'2026-10-24T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify([
    { id:'a', date:'2026-10-18', exercises:[{ name:'懸垂', sets:[{ weight:null, reps:8 }] }] },
  ]) } }).buildPrompt('1', 'none', null, 0);
  assert.match(last, /今週のチンニング: まだ/);
});

test('週の予定: ランはGarminコーチで週3回、日曜は朝ラン（2026-12-13）', () => {
  const p = app().buildPrompt('1', 'none', null, 0);
  assert.match(p, /Garminコーチ5K/);
  assert.match(p, /インターバル走やテンポ走をした日は、その日のケトルベルの重さ・回数と脚の1種目の重量を増やさない/);
  assert.match(p, /- 日: 振替（金に行けなかったら肩＋腕） \/ ラン=朝ラン/);
  assert.match(p, /バイク4×4は2026-12-13でやめた/);
});

test('筋トレは週4回が目標: 土曜の時点で4回済みなら日曜の振替を飛ばして火曜を次回にする（2026-10-30）', () => {
  const four = ['2026-10-20','2026-10-21','2026-10-23','2026-10-24'].map((d,i)=>({ id:'g'+i, date:d, exercises:[{ name:'マシンチェストプレス', sets:[{ weight:40, reps:10 }] }] }));
  const done = loadApp({ today:'2026-10-24T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify(four) } }).buildPrompt('1', 'none', null, 0);
  assert.match(done, /次回の筋トレは「火（背中＋二頭）」の予定です/);
  const three = loadApp({ today:'2026-10-24T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify(four.slice(1)) } }).buildPrompt('1', 'none', null, 0);
  assert.match(three, /次回は日曜（振替枠）です/);
  // 有酸素だけの日は数えない
  const cardio = four.slice(1).concat([{ id:'c', type:'cardio', cardio:'bike', date:'2026-10-22' }]);
  const c = loadApp({ today:'2026-10-24T20:00:00+09:00', storage:{ wac_sessions: JSON.stringify(cardio) } }).buildPrompt('1', 'none', null, 0);
  assert.match(c, /次回は日曜（振替枠）です/);
});

test('第2・4土曜は朝ラン、第1・3・5土曜はなし。日曜は毎週朝ラン（2026-12-13）', () => {
  const a = app();
  // その週（月曜始まり）の土曜が第何土曜か。日曜は前日の土曜で決まり、月をまたいでもよい
  assert.equal(a.satNthOfWeek('2026-11-09'), 2);   // 月 → 土曜は11/14
  assert.equal(a.satNthOfWeek('2026-11-14'), 2);
  assert.equal(a.satNthOfWeek('2026-11-15'), 2);   // 日 → 前日の11/14
  assert.equal(a.satNthOfWeek('2026-11-28'), 4);
  assert.equal(a.satNthOfWeek('2026-11-07'), 1);
  assert.equal(a.satNthOfWeek('2026-11-01'), 5);   // 日 → 前日の10/31（第5土曜）
  assert.equal(a.satNthOfWeek('2026-03-01'), 4);   // 日 → 前日の2/28（第4土曜）
  const run = (ds, key) => a.slotForWeek(a.$('WEEK_PLAN').find(p => p.key === key), ds).runShort;
  for (const [sat, sun] of [['2026-11-14','2026-11-15'], ['2026-11-28','2026-11-29'], ['2026-02-28','2026-03-01']]) {
    assert.equal(run(sat, 'sat'), 'Greg 5K', sat);
    assert.equal(run(sun, 'sun'), 'Greg 5K', sun);
  }
  for (const [sat, sun] of [['2026-11-07','2026-11-08'], ['2026-11-21','2026-11-22'], ['2026-10-31','2026-11-01']]) {
    assert.equal(run(sat, 'sat'), 'なし', sat);
    assert.equal(run(sun, 'sun'), 'Greg 5K', sun);
  }
  // 上書きしない項目（部位・KB）はそのまま
  const s = a.slotForWeek(a.$('WEEK_PLAN').find(p => p.key === 'sat'), '2026-11-14');
  assert.equal(s.focus, '胸と背中');
  assert.equal(s.kbLevel, null);
  assert.equal(s.abs, true);
});

test('ストレッチの「ランの日」は水・日と第2・4土曜（2026-12-13）', () => {
  const a = app();
  assert.equal(a.stretchOrder('2026-11-14').runDay, true);    // 第2土曜
  assert.equal(a.stretchOrder('2026-11-21').runDay, false);   // 第3土曜（仕事）
  assert.equal(a.stretchOrder('2026-11-22').runDay, true);    // 日
  assert.equal(a.stretchOrder('2026-11-13').runDay, false);   // 金
  assert.equal(a.stretchOrder('2026-11-10').runDay, false);   // 火
  assert.equal(a.stretchOrder('2026-11-11').runDay, true);    // 水（ロング走）
});

test('週間の表は今週の土日を出す（第2・4土曜の週は土曜も朝ラン）', () => {
  const a = app();
  const bikeSat = a.weekTableHtml('2026-11-11');   // 土曜は11/14（第2土曜）
  assert.match(bikeSat, /<td>土<\/td><td>Greg 5K<\/td>/);
  assert.match(bikeSat, /<td>日<\/td><td>Greg 5K<\/td>/);
  const normal = a.weekTableHtml('2026-11-18');    // 土曜は11/21（第3土曜）
  assert.match(normal, /<td>土<\/td><td>なし<\/td>/);
  assert.match(normal, /<td>日<\/td><td>Greg 5K<\/td>/);
});

test('週間の表はラン・筋トレ・ケトルベルを月〜日で並べ、月・木は完全休養、今日を強調する（2026-11-25）', () => {
  const a = app();
  const h = a.weekTableHtml('2026-11-01');   // 日
  const days = [...h.matchAll(/<tr[^>]*><td>(.)<\/td>/g)].map(m => m[1]).join('');
  assert.equal(days, '月火水木金土日');
  assert.match(h, /<th>🏃 ラン<\/th><th>🏋️ 筋トレ<\/th><th>🔔 ケトルベル<\/th>/);
  assert.match(h, /<td>火<\/td><td>なし<\/td><td>背中＋二頭<\/td><td>ヒンジしっかり（RDLなし）・タバタ可<\/td>/);
  assert.match(h, /<td>水<\/td><td>ロング走<\/td><td>胸＋三頭<\/td><td>なし<\/td>/);
  assert.match(h, /<td>金<\/td><td>なし<\/td><td>肩＋腕（任意）<\/td><td>朝に腕タバタ・ヒンジしっかり＋体幹タバタ<\/td>/);
  assert.match(h, /<td>土<\/td><td>なし<\/td><td>胸と背中＋脚1<\/td><td>なし<\/td>/);
  assert.match(h, /<tr class="today"><td>日<\/td><td>Greg 5K<\/td><td>振替のみ<\/td><td>なし<\/td>/);
  assert.equal((h.match(/完全休養（手術日）/g) || []).length, 2);
  const card = a.renderWeekScheduleCard('1', '2026-11-01');
  assert.match(card, /<table class="wt">/);
  assert.match(card, /🔔 しっかり（金）/);
  assert.doesNotMatch(card, /🔔 軽め/);
  assert.match(card, /🏋️ ジムの種目（曜日別）/);
});

test('renderWeekScheduleCard() は月〜日を並べ、月・木は完全休養、今日と次回を示し、選んだジムの種目をセット数つきで出す', () => {
  const a = app();
  const h = a.renderWeekScheduleCard('1', '2026-10-21');   // 水
  const days = [...h.matchAll(/<div class="wk-day">(.)<\/div>/g)].map(m => m[1]).join('');
  assert.equal(days, '月火水木金土日');
  assert.equal((h.match(/完全休養（手術日）。ジム・ラン・ケトルベルなし/g) || []).length, 2);
  assert.match(h, /class="wk-row today"><div class="wk-day">水/);
  assert.match(h, /肩＋腕（任意）・脚なし<span class="wk-tag">次回<\/span>/);
  assert.match(h, /次回は金曜：肩＋腕（任意）・脚なし（志村坂上の種目）/);
  assert.match(h, /胸と背中・脚：レッグカール（3〜4秒かけて下ろす）/);
  assert.match(h, /🔔 ケトルベル: しっかり（スイング＋スナッチ＋ブルガリアン。RDLはしない/);
  assert.match(h, /<div class="wk-day">火<\/div>.*?🔔 ケトルベル.*?<div class="wk-day">水/s);   // 2026-12-13〜 火曜にケトルベル
  assert.doesNotMatch(h, /<div class="wk-day">水<\/div>.*?🔔 ケトルベル.*?<div class="wk-day">木/s);   // 水曜はなし
  assert.match(h, /1\. チンニング（縦グリップ） ×4セット/);
  // 2026-10-21 の週の土曜は10/24（第4土曜）なので、土曜も朝ラン
  assert.match(h, /<div class="wk-day">土<\/div>.*?朝ラン（Greg 5K。第2・4土曜だけ。.*?<div class="wk-day">日<\/div>/s);
  assert.doesNotMatch(a.renderWeekScheduleCard('1', '2026-10-14'), /第2・4土曜だけ/);   // 10/17は第3土曜: ランなし
  assert.doesNotMatch(h, /バイク4×4/);
  const hongo = a.renderWeekScheduleCard('2', '2026-10-21');
  assert.match(hongo, /1\. チンニング（縦グリップ）/);
  assert.doesNotMatch(hongo, /フロントプル/);
});

test('今日のメニューはジムをボタンで切り替え、AIの提案と違うジムならそのジムの決まった種目を出す（2026-10-30）', () => {
  const a = app();
  const last = { date:'2026-10-29', next_menu:{ gym:'エニタイムフィットネス志村坂上店', category:'肩', focus:'肩', must_exercises:[{ name:'ショルダープレス（志村マシン）', target:'3×10 40kg' }] } };
  const same = a.renderTodayMenuCard(last, '1', '2026-10-30');
  assert.match(same, /data-gym="1" class="gym-btn sel">志村坂上/);
  assert.match(same, /3×10 40kg/);   // AIの提案（重量つき）
  const other = a.renderTodayMenuCard(last, '2', '2026-10-30');
  assert.match(other, /data-gym="2" class="gym-btn sel">本郷/);
  assert.match(other, /AIの提案は志村坂上向けです。本郷の決まった種目を表示しています/);
  assert.match(other, /金・肩＋腕（任意）/);
  assert.match(other, /ダンベルショルダープレス ×3セット/);
  assert.doesNotMatch(other, /3×10 40kg/);
  assert.match(other, /🔁 ダンベルは手のひらをやや内向きに/);   // 入れ替えの条件（ジムごと）
  // 提案がまだ無いときは、今日（以降）の曜日の決まった種目
  const none = a.renderTodayMenuCard(null, '1', '2026-11-02');   // 月 → 火
  assert.match(none, /まだAIの提案がありません/);
  assert.match(none, /火・背中＋二頭/);
  assert.match(none, /チンニング（縦グリップ） ×4セット/);
  // ジム名が読めない古い提案はそのまま
  const old = a.renderTodayMenuCard({ date:'2026-09-01', next_menu:{ category:'Push', must_exercises:[{ name:'X', target:'old' }] } }, '2', '2026-10-30');
  assert.match(old, /old/);
  assert.equal(a.gymIdOfName('エニタイムフィットネス文京本郷店（本郷三丁目）'), '2');
});

test('第2・4土曜はジムの最後に腹筋（2026-11-14、バイクは2026-12-13にやめた）', () => {
  const a = app();
  const m = a.$('DAY_MENUS');
  for (const g of ['1', '2']) {
    const abs = m[g].abs;
    assert.equal(abs.must.length, 2, g);
    for (const n of [...abs.must, ...abs.optional]) assert.equal(a.bodyPartOf(n), '体幹', `${g} ${n}`);
  }
  assert.ok([...m['1'].abs.must, ...m['1'].abs.optional].every(n => !/ケーブル|ロープ/.test(n)), '志村はケーブルなし');
  // 今日のメニューの下に腹筋のカード（バイクの日だけ）
  for (const ds of ['2026-11-14', '2026-11-28']) {   // 第2土曜／第4土曜
    const h = a.renderTodayMenuCard(null, '1', ds);
    assert.match(h, /💪 今日は腹筋（ジムの最後に）.*アブドミナル（志村マシン）.*ロータリートルソー（志村マシン）.*リバースクランチ（ベンチ）/s, ds);
  }
  assert.match(a.renderTodayMenuCard(null, '2', '2026-11-14'), /アブドミナル（本郷マシン）.*ケーブルクランチ/s);
  for (const ds of ['2026-11-15', '2026-11-22', '2026-11-21', '2026-11-13']) {   // 日曜・バイクのない土曜と金曜
    assert.doesNotMatch(a.renderTodayMenuCard(null, '1', ds), /今日は腹筋/, ds);
  }
  // 週の表と週間スケジュールのカード
  assert.match(a.weekTableHtml('2026-11-14'), /<td>土<\/td><td>Greg 5K<\/td><td>胸と背中＋脚1＋腹筋<\/td>/);
  assert.match(a.weekTableHtml('2026-11-14'), /<td>日<\/td><td>Greg 5K<\/td><td>振替のみ<\/td>/);
  const card = a.renderWeekScheduleCard('2', '2026-11-14');
  assert.match(card, /<div class="wk-day">土<\/div>.*?💪 腹筋（ジムの最後に）: アブドミナル（本郷マシン）.*?<div class="wk-day">日<\/div>/s);
  assert.doesNotMatch(card.slice(card.indexOf('<div class="wk-day">日</div>')), /💪 腹筋/);
  // AIには腹筋を提案させない
  const p = a.buildPrompt('1', 'none', null, 0);
  assert.match(p, /must_exercises・optional_exercisesには腹筋を入れないでください/);
  assert.doesNotMatch(p, /自宅で別途鍛えているため/);
});

test('2026-12-13 より前の初期値（ラン火・水・金、ケトルベル水・日）を保存していたら新しい初期値に読み替える', () => {
  const old = app().$('OLD_DEFAULT_CONDITIONS');
  assert.ok(old.some(c => /火・水ロング走・金/.test(c) && /水・日の週2回（水=しっかり/.test(c) && /2026-11-25に週の予定を見直し/.test(c)));
  const a = loadApp({ storage:{ wac_condition: old[0] } });
  assert.match(a.getCondition(), /火・金の週2回（2026-12-13〜/);
});
