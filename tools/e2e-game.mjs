// 端對端測試：遊戲區「特勤訓練」（靶場射擊、閃電判斷、密碼破解、證據配對）
//
//   node tools/run-e2e.mjs game
//
//   1. 主頁有「特勤訓練」入口；先選單字範圍（我的錯題／警專單字），再選任務
//   2. 四個任務都能從頭玩到任務報告，答錯、超時、提示、鍵盤、滑動都照規則走
//   3. 經驗值、警階、每日任務、排行榜存在這台裝置
//   4. 遊戲不計分：錯題紀錄、測驗紀錄、熱力圖一筆都不能多或少
//   5. 離開遊戲畫面時遊戲會停（靶不會在背景一直動、計時器不會在別的畫面跳出來）
import { chromium } from 'playwright';
const URL = process.env.QUIZ_URL || 'http://127.0.0.1:8099/index.html';
let fails=0; const ok=m=>console.log('  ✓ '+m); const bad=m=>{console.log('  ✗ '+m);fails++;};
const check=(c,m)=>c?ok(m):bad(m);
const br = await chromium.launch();
const ctx = await br.newContext({ viewport:{width:375,height:740}, isMobile:true, hasTouch:true });
const page = await ctx.newPage();
const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
await page.goto(URL); await page.waitForTimeout(300);
await page.waitForFunction(()=>window.__bankReady===true, null, {timeout:15000}).catch(()=>{});
await page.evaluate(()=>{ localStorage.removeItem('vocabQuiz:gameOps'); localStorage.removeItem('vocabQuiz:gameSound'); });
await page.click('#roleStudent'); await page.waitForTimeout(200);

const WRONG = ['tidy','revise','formal','perhaps','crowded','gather','calm','wrong','obstruction','whatever','pardon','greet'];
await page.evaluate(w=>{ w.forEach(e=>recordWrong(e, '', 'en2zh')); recordWrong('in charge of','', 'cloze'); renderHistory(); }, WRONG);
const snap = () => page.evaluate(()=>JSON.stringify({ h: historyData, s: (store && store.profiles) || null }));
const before = await snap();
const sw = () => page.evaluate(()=>document.documentElement.scrollWidth);
const ops = () => page.evaluate(()=>JSON.parse(localStorage.getItem('vocabQuiz:gameOps')||'null'));
const started = () => page.waitForFunction(()=>game.started === true, null, {timeout:4000});

console.log('\n【入口與任務選單】');
check(await page.isVisible('#modeGame') && (await page.textContent('#modeGame')).includes('特勤訓練'), '主頁看得到「特勤訓練」');
await page.click('#modeGame'); await page.waitForTimeout(200);
check(await page.isVisible('#gameSetupScreen'), '進入任務選單');
check(await page.evaluate(()=>document.body.classList.contains('ops-mode')), '遊戲區換成深色特勤風格');
check((await page.textContent('#rankCard')).includes('見習學員'), '警階卡：新玩家是「見習學員」');
check(await page.locator('#dailyPanel .daily').count() === 3, '每日任務有 3 項');
const nWrong = await page.evaluate(()=>retrainable().length);
check((await page.textContent('#gameWrongCount')).trim() === String(nWrong), `「我的錯題」寫出可以玩的 ${nWrong} 個字`);
check(await page.locator('#gamePickRow .mission').count() === 4, '有四個任務可以選');
check(await page.locator('#gamePickRow .m-svg').count() === 4, '每個任務有圖示');
check(await page.isVisible('#gameDirBox'), '靶場可以選題目方向');
await page.click('[data-game="blitz"]');
check(!(await page.isVisible('#gameDirBox')), '其他任務不需要選方向');
check((await page.textContent('#gameDesc')).includes('60 秒'), '下面有任務說明');
check((await page.textContent('#gameBoard')).includes('還沒有紀錄'), '排行榜一開始是空的');
await page.click('[data-game="range"]');
check(await sw() <= 375, '任務選單在手機上沒有橫向捲動');

await page.click('[data-src="police"]'); await page.waitForTimeout(100);
check(await page.isVisible('#gamePoliceBox'), '選警專單字會出現組別');
check(await page.isDisabled('#gameStartBtn') && (await page.textContent('#gamePoolHint')).includes('請先選'), '沒選組別時不能開始');
await page.click('#gameCatGrid .cat-tab[data-cat="pol-law"]'); await page.waitForTimeout(100);
check(!(await page.isDisabled('#gameStartBtn')), '勾一組就能開始');

console.log('\n【M-01 靶場射擊（警專單字）】');
await page.click('#gameStartBtn'); await page.waitForTimeout(200);
check(await page.isVisible('#range'), '進入靶場');
check(await page.locator('.ops-count').count() === 1 && !(await page.evaluate(()=>game.started)), '開局倒數 3、2、1、GO');
await page.evaluate(()=>document.querySelector('.rg-target[data-ok]').click());
check(await page.evaluate(()=>game.score === 0 && !game.q.locked), '倒數時射擊沒有作用');
await started();
let st = await page.evaluate(()=>({ n: game.words.length, cats: [...new Set(game.words.map(w=>w.cat))],
  t: document.querySelectorAll('.rg-target').length, ok: document.querySelectorAll('.rg-target[data-ok]').length,
  ask: document.getElementById('rgAsk').textContent, zh: game.q.w.zh, en: game.q.w.en,
  labels: [...document.querySelectorAll('.t-label')].map(x=>x.textContent) }));
check(st.n === 10 && st.cats.length === 1 && st.cats[0] === 'pol-law', '10 個目標，只出選的那一組');
check(st.t === 4 && st.ok === 1, '4 個靶，只有 1 個是對的');
check(st.ask.includes(st.zh) && !st.ask.includes(st.en) && st.labels.includes(st.en), '題目是中文，靶上有正確的英文');
const x0 = await page.evaluate(()=>game.targets[0].x); await page.waitForTimeout(600);
check(await page.evaluate(x=>game.targets[0].x !== x, x0), '靶會移動');
check(await page.evaluate(()=>{ const W = document.getElementById('range').clientWidth; return game.targets.every(t => t.x >= 0 && t.x + t.w <= W + 1); }), '靶都整個待在場內，字不會被切掉');
check(await page.locator('#gameStats .shields i.on').count() === 3, '一開始 3 格護盾');
await page.evaluate(()=>[...document.querySelectorAll('.rg-target')].find(t=>!t.dataset.ok).click());
await page.waitForTimeout(80);
check(await page.evaluate(()=>game.shields) === 2 && (await page.textContent('#rgMsg')).includes('MISS'), '打錯靶扣一格護盾');
await page.evaluate(()=>document.querySelector('.rg-target[data-ok]').click()); await page.waitForTimeout(250);
check(await page.evaluate(()=>game.score) > 0 && await page.locator('.t-hole').count() === 1, '打中正確的靶：加分、留下彈孔');
check(await page.locator('#gameDots .gdot.meh').count() === 1, '打錯過才命中，進度條是黃色');
await page.waitForTimeout(1000);
check(await page.evaluate(()=>game.i) === 1, '命中後換下一個目標');
await page.evaluate(()=>{ game.q.left = 0.05; }); await page.waitForTimeout(200);
check(await page.evaluate(()=>game.shields) === 1 && (await page.textContent('#rgMsg')).includes('TIME OUT'), '超時也扣護盾，並公布答案');
check(await page.locator('.rg-target.reveal').count() === 1, '正確的靶會亮起來');
await page.waitForTimeout(1900);
// 連續命中，倍率上升
for(let k = 0; k < 3; k++){ await page.evaluate(()=>document.querySelector('.rg-target[data-ok]').click()); await page.waitForTimeout(1100); }
check(await page.evaluate(()=>game.combo) === 3 && (await page.textContent('#gameCombo')).includes('×2'), '連續命中 3 個，倍率變 ×2');
for(let k = 0; k < 10 && await page.evaluate(()=>game.running); k++){
  await page.evaluate(()=>{ const t = document.querySelector('.rg-target[data-ok]'); if(t) t.click(); });
  await page.waitForTimeout(1150);
}
await page.waitForTimeout(200);
check(await page.isVisible('#gameDone .ops-report'), '打完出現任務報告');
let rep = await page.textContent('#gameDone');
check(rep.includes('MISSION COMPLETE') && rep.includes('命中 8 / 10'), '報告寫出任務完成、命中 8 / 10');
check(/[SABC]/.test(await page.textContent('.rp-grade')), '報告有評級');
check(rep.includes('XP') && rep.includes('需要複習'), '報告有經驗值和需要複習的字');
let o = await ops();
check(o && o.xp > 0 && o.board.range.length === 1, '經驗值和排行榜存在這台裝置');
check(rep.includes('個人新紀錄'), '第一次就是個人新紀錄');
check(!(await page.evaluate(()=>game.running)), '報告出現後遊戲停止');

// 護盾歸零 → 任務失敗
await page.click('#gameAgain'); await started();
for(let k = 0; k < 3; k++){
  await page.evaluate(()=>{ const t = [...document.querySelectorAll('.rg-target')].find(t=>!t.dataset.ok && !t.classList.contains('wrong')); if(t) t.click(); });
  await page.waitForTimeout(80);
}
check((await page.textContent('#rgMsg')).includes('護盾歸零'), '三格護盾用完會公布答案');
await page.waitForTimeout(1950);
check((await page.textContent('#gameDone')).includes('MISSION FAILED'), '護盾歸零 → 任務失敗');
check((await ops()).board.range.length === 2, '失敗的任務也進排行榜');

console.log('\n【離開遊戲】');
await page.click('#gameBackSetup'); await page.waitForTimeout(100);
check((await page.textContent('#gamePickRow [data-best="range"]')).includes('BEST'), '任務卡顯示最佳分數');
check(await page.locator('#gameBoard .ops-board li').count() === 2, '排行榜列出 2 筆');
await page.click('[data-src="wrong"]'); await page.click('[data-dir="en"]');
await page.click('#gameStartBtn'); await started();
st = await page.evaluate(()=>({ ask: document.getElementById('rgAsk').textContent, w: game.q.w, labels: [...document.querySelectorAll('.t-label')].map(x=>x.textContent),
  all: game.words.map(w=>w.en), wrong: retrainable().map(w=>w.en) }));
check(st.ask.includes(st.w.en) && st.labels.includes(st.w.zh), '看英文射中文：靶上是中文');
check(st.all.every(e=>st.wrong.includes(e)), '題目都是自己的錯題');
await page.goBack(); await page.waitForTimeout(250);
check(await page.isVisible('#gameSetupScreen'), '手機返回手勢回到任務選單');
check(!(await page.evaluate(()=>game.running)) && await page.evaluate(()=>game.raf === 0 && game.timers.length === 0 && game.intervals.length === 0), '離開後動畫和計時器都停了');
await page.click('[data-dir="zh"]');

console.log('\n【M-02 閃電判斷】');
await page.click('[data-game="blitz"]'); await page.click('#gameStartBtn'); await started();
check(await page.isVisible('#bzZone') && await page.locator('.bz-card').count() === 1, '出現一張判斷卡');
let cur = await page.evaluate(()=>({ en: game.bz.cur.w.en, zh: game.bz.cur.zh, truth: game.bz.cur.truth, real: game.bz.cur.w.zh }));
check(cur.truth ? cur.zh === cur.real : cur.zh !== cur.real, '卡片上的中文：對的就是原意，錯的是別的字的意思');
const answerRight = () => page.evaluate(()=>{ const t = game.bz.cur.truth; document.getElementById(t ? 'bzYes' : 'bzNo').click(); });
const answerWrong = () => page.evaluate(()=>{ const t = game.bz.cur.truth; document.getElementById(t ? 'bzNo' : 'bzYes').click(); });
await answerRight(); await page.waitForTimeout(60);
check(await page.evaluate(()=>game.bz.correct) === 1 && await page.evaluate(()=>game.score) === 10, '判斷正確 +10');
const leftBefore = await page.evaluate(()=>game.bz.left);
await answerWrong(); await page.waitForTimeout(60);
check(await page.evaluate(l=>game.bz.wrong === 1 && game.bz.left < l - 2.5, leftBefore), '判斷錯誤扣 3 秒');
check(await page.evaluate(()=>game.missed.length) === 1 && (await page.textContent('#bzFb')).includes('✗'), '答錯的字記下來，並說明正確意思');
// 鍵盤
const kb = await page.evaluate(()=>game.bz.cur.truth);
await page.keyboard.press(kb ? 'ArrowRight' : 'ArrowLeft'); await page.waitForTimeout(60);
check(await page.evaluate(()=>game.bz.correct) === 2, '鍵盤 → ← 也能作答');
// 滑動（滑鼠拖曳觸發 pointer 事件）
const sv = await page.evaluate(()=>game.bz.cur.truth);
const box = await page.locator('.bz-card:not(.fly-right):not(.fly-left)').last().boundingBox();
await page.mouse.move(box.x + box.width/2, box.y + box.height/2); await page.mouse.down();
await page.mouse.move(box.x + box.width/2 + (sv ? 50 : -50), box.y + box.height/2, { steps: 4 });
await page.mouse.move(box.x + box.width/2 + (sv ? 120 : -120), box.y + box.height/2, { steps: 4 });
await page.mouse.up(); await page.waitForTimeout(80);
check(await page.evaluate(()=>game.bz.correct) === 3, '把卡片往右／左甩也能作答');
for(let k = 0; k < 3; k++){ await answerRight(); await page.waitForTimeout(40); }
check((await page.textContent('#gameCombo')).includes('×2'), '連續答對倍率上升');
check(await sw() <= 375, '閃電判斷在手機上沒有橫向捲動');
await page.evaluate(()=>{ game.bz.left = 0.05; }); await page.waitForTimeout(300);
rep = await page.textContent('#gameDone');
check(await page.isVisible('#gameDone .ops-report') && rep.includes('答對 6 題') && rep.includes('正確率'), '時間到出現報告：答對 6 題、正確率');

console.log('\n【M-03 密碼破解】');
await page.click('#gameBackSetup'); await page.click('[data-game="decode"]'); await page.waitForTimeout(80);
check((await page.textContent('#gamePoolHint')).includes('組密碼'), '提示寫這次幾組密碼');
await page.click('#gameStartBtn'); await started();
st = await page.evaluate(()=>({ words: game.words.map(w=>w.en), en: game.sp.w.en, keys: game.sp.keys.map(k=>k.ch),
  zh: document.getElementById('dcZh').textContent, enc: document.querySelectorAll('#dcSlots .enc').length }));
const letters = w => [...w].filter(c=>/[A-Za-z]/.test(c));
check(st.words.length === 8 && st.words.every(e=>/^[A-Za-z][A-Za-z '\-]*[A-Za-z]$/.test(e)), '8 組密碼，只出純字母的字');
check(!st.zh.includes(st.en) && st.enc === letters(st.en).length, '線索是中文，字母格全部是亂碼');
check(st.keys.length >= letters(st.en).length + 2, '鍵盤混了假字母');
const tapKey = ch => page.evaluate(ch=>{ const b=[...document.querySelectorAll('#dcKeys .dkey:not(:disabled)')].find(x=>x.textContent===ch); if(b) b.click(); return !!b; }, ch);
const decoy = await page.evaluate(()=>game.sp.keys.find(k=>!game.sp.w.en.toLowerCase().includes(k.ch.toLowerCase())).ch);
await tapKey(decoy); await page.waitForTimeout(60);
check(await page.evaluate(()=>game.sp.strikes) === 1 && (await page.textContent('#dcMsg')).includes('ACCESS DENIED'), '按到假字母：警報 +1');
const L0 = letters(st.en);
await tapKey(L0[0]); await page.waitForTimeout(40);
check(await page.locator('#dcSlots .dslot.ok').count() === 1, '按對字母就解開一格');
await page.click('#dcHint'); await page.waitForTimeout(40);
check(await page.locator('#dcSlots .dslot.ok').count() === 2 && await page.evaluate(()=>game.hints) === 1, '「解一格」直接解開下一格');
for(const ch of L0.slice(2)) await page.keyboard.press(ch);
await page.waitForTimeout(80);
check((await page.textContent('#dcMsg')).includes('ACCESS GRANTED'), '用鍵盤打完也能破解');
check(await page.evaluate(()=>game.results[0]) === 'meh' && await page.evaluate(()=>game.score) === 45, '錯一次又用提示：100−25−30＝45 分');
if(await page.evaluate(()=>!!game.sp.w.sentence)) check(await page.locator('#dcEx mark').count() === 1, '破解後秀出例句');
await page.waitForTimeout(2100);
check(await page.evaluate(()=>game.i) === 1, '換下一組密碼');
// 錯三次 → 解碼失敗
for(let k = 0; k < 3; k++){
  const d = await page.evaluate(()=>{ const p = game.sp.solved.findIndex(s=>!s); const want = game.sp.chars[p].toLowerCase(); const k = game.sp.keys.find(k=>!k.used && k.ch.toLowerCase()!==want); return k && k.ch; });
  await tapKey(d); await page.waitForTimeout(40);
}
check((await page.textContent('#dcMsg')).includes('解碼失敗') && await page.locator('#dcSlots .dslot.reveal').count() > 0, '錯三次就解碼失敗、公布答案');
await page.waitForTimeout(2500);
await page.click('#dcSkip'); await page.waitForTimeout(60);
check((await page.textContent('#dcMsg')).includes('已放棄'), '可以放棄這一組');
await page.waitForTimeout(2500);
for(let k = 0; k < 8 && await page.evaluate(()=>game.running); k++){
  const w = await page.evaluate(()=>game.sp && !game.sp.locked ? game.sp.w.en : null);
  if(w) for(const ch of letters(w)) await page.keyboard.press(ch);
  await page.waitForTimeout(2100);
}
await page.waitForTimeout(200);
rep = await page.textContent('#gameDone');
check(await page.isVisible('#gameDone .ops-report') && rep.includes('破解 6 / 8'), '報告：破解 6 / 8');
check(await sw() <= 375, '密碼破解在手機上沒有橫向捲動');

console.log('\n【M-04 證據配對】');
await page.click('#gameBackSetup'); await page.click('[data-src="police"]'); await page.click('[data-game="evidence"]'); await page.waitForTimeout(80);
await page.click('#gameStartBtn'); await started();
st = await page.evaluate(()=>({ n: game.words.length, waves: game.ev.waves.map(w=>w.length),
  clash: game.words.some((a,i)=>game.words.some((b,j)=> i!==j && meaningClash(a,b))) }));
check(st.n === 15 && st.waves.join(',') === '5,5,5', '15 組證據，分 3 批');
check(!st.clash, '證據裡沒有意思重疊的字（不會兩張中文都配得上）');
check(await page.locator('#evLeft .ev-card').count() === 5 && await page.locator('#evRight .ev-card').count() === 5, '每批左 5 張英文、右 5 張中文');
const link = en => page.evaluate(en=>{ document.querySelector(`#evLeft .ev-card[data-en="${CSS.escape(en)}"]`).click(); document.querySelector(`#evRight .ev-card[data-en="${CSS.escape(en)}"]`).click(); }, en);
const w0 = await page.evaluate(()=>game.ev.waves[0].map(w=>w.en));
await link(w0[0]); await page.waitForTimeout(60);
check(await page.locator('.ev-card.linked').count() === 2 && await page.locator('#evLines path').count() === 1, '配對成功：兩張鎖定、拉出紅線');
const tl = await page.evaluate(()=>game.ev.left);
await page.evaluate(en=>{ document.querySelector(`#evRight .ev-card[data-en="${CSS.escape(en[1])}"]`).click(); document.querySelector(`#evLeft .ev-card[data-en="${CSS.escape(en[2])}"]`).click(); }, w0);
await page.waitForTimeout(60);
check(await page.evaluate(t=>game.ev.wrongs === 1 && game.ev.left < t - 4.5, tl), '配錯扣 5 秒（先點中文再點英文也可以）');
for(const en of w0.slice(1)) await link(en);
await page.waitForTimeout(850);
check(await page.evaluate(()=>game.ev.wave) === 1 && (await page.textContent('#evWave')).includes('2/3'), '一批配完自動換下一批');
for(let wv = 1; wv < 3; wv++){
  const ws = await page.evaluate(()=>game.ev.waves[game.ev.wave].map(w=>w.en));
  for(const en of ws) await link(en);
  await page.waitForTimeout(850);
}
rep = await page.textContent('#gameDone');
check(await page.isVisible('#gameDone .ops-report') && rep.includes('15 組證據全部歸檔') && rep.includes('時間加分'), '全部配完：報告有剩餘時間加分');
check(await sw() <= 375, '證據配對在手機上沒有橫向捲動');
// 時間到
await page.click('#gameAgain'); await started();
await page.evaluate(()=>{ game.ev.left = 0.05; }); await page.waitForTimeout(250);
check((await page.textContent('#gameDone')).includes('MISSION FAILED') && (await page.textContent('#gameDone')).includes('時間到'), '時間到 → 任務失敗');

console.log('\n【警階、每日任務】');
o = await ops();
check(o.board.blitz && o.board.decode && o.board.evidence, '四個任務都有排行榜紀錄');
check(Object.keys(o.prog).length > 0 || o.done.length > 0, '每日任務有進度');
await page.evaluate(()=>{ const d = JSON.parse(localStorage.getItem('vocabQuiz:gameOps')); d.xp = 145; localStorage.setItem('vocabQuiz:gameOps', JSON.stringify(d)); });
await page.click('#gameBackSetup'); await page.click('[data-game="range"]');
await page.click('#gameStartBtn'); await started();
for(let k = 0; k < 12 && await page.evaluate(()=>game.running); k++){
  await page.evaluate(()=>{ const t = document.querySelector('.rg-target[data-ok]'); if(t) t.click(); });
  await page.waitForTimeout(1150);
}
await page.waitForTimeout(200);
rep = await page.textContent('#gameDone');
check(rep.includes('PROMOTED') && rep.includes('學員'), '經驗值跨過門檻：報告顯示晉升');
await page.click('#gameBackSetup'); await page.waitForTimeout(100);
check(!(await page.textContent('#rankCard')).includes('見習學員'), '任務選單的警階跟著升級');

console.log('\n【音效開關】');
await page.click('#gameStartBtn'); await started();
await page.click('#gameSoundBtn');
check((await page.textContent('#gameSoundBtn')).includes('🔇') && await page.evaluate(()=>localStorage.getItem('vocabQuiz:gameSound')) === 'off', '可以關掉音效，並記住設定');
await page.click('#gameSoundBtn');
check((await page.textContent('#gameSoundBtn')).includes('🔊'), '再按一次打開');
await page.click('#gameExit'); await page.click('#gameBackHint'); await page.waitForTimeout(100);
check(!(await page.evaluate(()=>document.body.classList.contains('ops-mode'))), '回到主頁就恢復原本的風格');

console.log('\n【不計分】');
check(await snap() === before, '玩了四個任務，錯題紀錄、測驗紀錄、熱力圖都沒有變');

console.log('\n【老師看不到】');
await page.evaluate(()=>{ setRole('teacher'); renderHistory(); }); await page.waitForTimeout(150);
check(!(await page.isVisible('#modeGame')), '老師身分看不到遊戲入口');
check(errs.length === 0, '沒有 JS 執行期錯誤' + (errs.length ? '：' + errs.join(' | ') : ''));

await br.close();
console.log(fails ? `\n❌ ${fails} 項未通過` : '\n✅ 全部通過');
process.exit(fails ? 1 : 0);
