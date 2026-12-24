// 端對端測試：遊戲區（釣魚、配對翻牌、拼字）
//
//   node tools/run-e2e.mjs game
//
//   1. 主頁有「單字遊戲」入口；先選單字範圍（我的錯題／警專單字），再選遊戲
//   2. 三個遊戲都能從頭玩到結算，答錯、時間到、提示、鍵盤都照規則走
//   3. 遊戲不計分：錯題紀錄、測驗紀錄、熱力圖一筆都不能多或少
//   4. 離開遊戲畫面時遊戲會停（魚不會在背景一直游）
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
await page.click('#roleStudent'); await page.waitForTimeout(200);

// 錯題：課本的字、警專的字、片語、一個題庫沒有的字都放一點
const WRONG = ['tidy','revise','formal','perhaps','crowded','gather','calm','wrong','obstruction','whatever','pardon','greet'];
await page.evaluate(w=>{ w.forEach(e=>recordWrong(e, '', 'en2zh')); recordWrong('in charge of','', 'cloze'); renderHistory(); }, WRONG);
const snap = () => page.evaluate(()=>JSON.stringify({ h: historyData, s: (store && store.profiles) || null }));
const before = await snap();
const sw = () => page.evaluate(()=>document.documentElement.scrollWidth);

console.log('\n【入口與設定】');
check(await page.isVisible('#modeGame'), '主頁看得到「單字遊戲」');
await page.click('#modeGame'); await page.waitForTimeout(200);
check(await page.isVisible('#gameSetupScreen'), '進入遊戲設定頁');
const nWrong = await page.evaluate(()=>retrainable().length);
check((await page.textContent('#gameWrongCount')).trim() === String(nWrong), `「我的錯題」寫出可以玩的 ${nWrong} 個字`);
check(await page.isVisible('[data-src="wrong"].active'), '預設用我的錯題');
check(!(await page.isVisible('#gamePoliceBox')), '選錯題時不顯示警專組別');
check(!(await page.isDisabled('#gameStartBtn')), '有錯題就能開始');
check(await page.locator('#gamePickRow .game-opt').count() === 3, '有三個遊戲可以選');
check((await page.textContent('#gameDesc')).includes('魚'), '下面有釣魚的玩法說明');
check(await sw() <= 375, '設定頁在手機上沒有橫向捲動');

await page.click('[data-src="police"]'); await page.waitForTimeout(100);
check(await page.isVisible('#gamePoliceBox'), '選警專單字會出現組別');
const units = await page.evaluate(()=>POLICE_UNITS.length);
check(await page.locator('#gameCatGrid .cat-tab').count() === units, `列出 ${units} 組`);
check(await page.locator('#gameCatGrid .cat-tab.off').count() === units, '組別預設都不勾');
check(await page.isDisabled('#gameStartBtn'), '沒選組別時不能開始');
check((await page.textContent('#gamePoolHint')).includes('請先選'), '提示要先選一組');
await page.click('#gameCatGrid .cat-tab[data-cat="pol-law"]'); await page.waitForTimeout(100);
check(!(await page.isDisabled('#gameStartBtn')), '勾一組就能開始');

console.log('\n【🎣 釣魚：警專單字】');
await page.evaluate(()=>{ localStorage.removeItem('vocabQuiz:gameBest'); localStorage.removeItem('vocabQuiz:gameSound'); });
await page.click('#gameStartBtn'); await page.waitForTimeout(200);
check(await page.isVisible('#gameScreen') && await page.isVisible('#pond'), '進入釣魚畫面');
check(await page.isVisible('#pondCount') && !(await page.evaluate(()=>game.started)), '開局先倒數 3、2、1');
await page.evaluate(()=>document.querySelector('#pond .fish[data-ok]').click());
check(await page.evaluate(()=>game.score === 0 && !game.q.locked), '倒數時點魚沒有作用');
await page.waitForFunction(()=>game.started === true, null, {timeout:4000});
check(!(await page.isVisible('#pondCount')), '倒數完開始');
check(await page.locator('#gameDots .gdot').count() === 10, '上方有 10 個進度圓點');
let st = await page.evaluate(()=>({ n: game.words.length, cats: [...new Set(game.words.map(w=>w.cat))],
  fish: document.querySelectorAll('#pond .fish').length, ok: document.querySelectorAll('#pond .fish[data-ok]').length,
  ask: document.getElementById('fishAsk').textContent, zh: game.q.w.zh, en: game.q.w.en,
  labels: [...document.querySelectorAll('.fish-label')].map(x=>x.textContent) }));
check(st.n === 10, '一局 10 題');
check(st.cats.length === 1 && st.cats[0] === 'pol-law', '題目只出選的那一組');
check(st.fish === 4 && st.ok === 1, '池子裡 4 條魚，只有 1 條是對的');
check(st.ask.includes(st.zh) && !st.ask.includes(st.en), '題目顯示中文，不會洩漏英文');
check(st.labels.includes(st.en), '魚身上有正確的英文');
const x0 = await page.evaluate(()=>game.fish[0].x); await page.waitForTimeout(500);
check(await page.evaluate(x=>game.fish[0].x !== x, x0), '魚會游動');
check((await page.textContent('#gameStats')).includes('❤️❤️❤️'), '一開始三顆愛心');
await page.waitForTimeout(1500);
check(await page.evaluate(()=>{ const W = document.getElementById('pond').clientWidth;
  return game.fish.every(f => f.x >= 0 && f.x + f.w <= W + 1); }), '魚都整條待在池子裡，字不會被切掉');

await page.evaluate(()=>[...document.querySelectorAll('#pond .fish')].find(f=>!f.dataset.ok).click());
await page.waitForTimeout(100);
check(await page.evaluate(()=>game.hearts) === 2, '點錯魚少一顆愛心');
check((await page.textContent('#fishMsg')).includes('不是'), '點錯有提示');
check(await page.evaluate(()=>game.missed.length) === 1, '點錯的字記進「要再看看的字」');
await page.evaluate(()=>document.querySelector('#pond .fish[data-ok]').click()); await page.waitForTimeout(100);
check((await page.textContent('#fishMsg')).includes('釣到了'), '點對的魚就釣起來');
check(await page.evaluate(()=>game.score) > 0 && await page.evaluate(()=>game.got) === 0, '有加分，但點錯過的這題不算一次就答對');
check(await page.evaluate(()=>document.getElementById('fishHook').style.opacity === '0'), '釣起時釣線拉著魚（鉤子收起來）');
check(await page.locator('#gameDots .gdot.meh').count() === 1, '點錯過才釣到的題目，圓點是黃色');
await page.waitForTimeout(1300);
check(await page.evaluate(()=>game.i) === 1, '釣到後自動換下一題');

// 時間到
await page.evaluate(()=>{ game.q.left = 0.05; }); await page.waitForTimeout(250);
check(await page.evaluate(()=>game.hearts) === 1, '時間到也少一顆愛心');
check((await page.textContent('#fishMsg')).includes('時間到'), '時間到會公布答案');
check(await page.locator('#pond .fish.reveal').count() === 1, '正確的魚會亮起來');
await page.waitForTimeout(1950);
check(await page.evaluate(()=>game.i) === 2, '時間到之後換下一題');

// 剩下的題目全部釣對
for(let k = 0; k < 20 && await page.evaluate(()=>game.running); k++){
  await page.evaluate(()=>{ const f = document.querySelector('#pond .fish[data-ok]'); if(f) f.click(); });
  await page.waitForTimeout(1300);
}
await page.waitForTimeout(200);
check(await page.isVisible('#gameDone'), '玩完出現結算畫面');
const done1 = await page.textContent('#gameDone');
check(done1.includes('釣到 8 / 10'), '結算寫出釣到幾條（8 / 10）');
check(done1.includes('要再看看的字') && await page.locator('#gameDone .hist-item').count() === 2, '列出 2 個要再看看的字');
check(!(await page.evaluate(()=>game.running)), '結算後遊戲停止');
check(await page.locator('#gameDone .gstar.on').count() >= 1, '結算有星星');
check(done1.includes('最多連續') && done1.includes('得分'), '結算列出得分、最多連續');
check(done1.includes('新紀錄'), '第一次玩就是新紀錄');
const best1 = await page.evaluate(()=>JSON.parse(localStorage.getItem('vocabQuiz:gameBest')||'{}'));
check(best1.fish && best1.fish.score === await page.evaluate(()=>game.score), '最佳紀錄存在這台裝置');

// 愛心用完提早結束
await page.click('#gameAgain'); await page.waitForFunction(()=>game.started === true, null, {timeout:4000});
for(let k = 0; k < 3; k++){
  await page.evaluate(()=>{ const f = [...document.querySelectorAll('#pond .fish')].find(f=>!f.dataset.ok && !f.classList.contains('wrong')); if(f) f.click(); });
  await page.waitForTimeout(80);
}
check((await page.textContent('#fishMsg')).includes('愛心用完'), '三顆愛心用完會公布答案');
await page.waitForTimeout(1950);
check(await page.isVisible('#gameDone') && (await page.textContent('#gameDone')).includes('愛心用完了'), '愛心用完就結束、進結算');

console.log('\n【🎣 釣魚：看英文釣中文、錯題範圍】');
await page.click('#gameBackSetup'); await page.waitForTimeout(150);
await page.click('[data-src="wrong"]'); await page.click('[data-dir="en"]'); await page.waitForTimeout(100);
await page.click('#gameStartBtn'); await page.waitForTimeout(300);
st = await page.evaluate(()=>({ ask: document.getElementById('fishAsk').textContent, w: game.q.w,
  labels: [...document.querySelectorAll('.fish-label')].map(x=>x.textContent),
  all: game.words.map(w=>w.en), wrong: retrainable().map(w=>w.en) }));
check(st.ask.includes(st.w.en) && !st.ask.includes(st.w.zh), '題目顯示英文');
check(st.labels.includes(st.w.zh), '魚身上是中文');
check(st.all.length === Math.min(10, st.wrong.length) && st.all.every(e=>st.wrong.includes(e)), '題目都是自己的錯題');
check(await page.evaluate(()=>{ const ls=[...document.querySelectorAll('.fish-label')].map(x=>x.textContent); return new Set(ls).size === 4; }), '四條魚的答案都不一樣');
check(await sw() <= 375, '釣魚畫面在手機上沒有橫向捲動');

// 離開遊戲 = 停止
await page.goBack(); await page.waitForTimeout(250);
check(await page.isVisible('#gameSetupScreen'), '手機返回手勢回到遊戲設定頁');
check(!(await page.evaluate(()=>game.running)) && await page.evaluate(()=>game.raf) === 0, '離開後魚不會在背景繼續游');
const iBefore = await page.evaluate(()=>game.i);
await page.waitForTimeout(400);
check(await page.evaluate(i=>game.i === i && game.timers.length === 0, iBefore), '離開後計時器也停了');
await page.click('[data-dir="zh"]');

console.log('\n【🧩 配對翻牌】');
await page.click('[data-game="match"]'); await page.waitForTimeout(100);
check(!(await page.isVisible('#gameDirBox')), '配對翻牌不需要選題目方向');
check((await page.textContent('#gamePoolHint')).includes('6 對牌'), '提示寫這一局 6 對牌');
await page.click('#gameStartBtn'); await page.waitForTimeout(300);
const pairs = await page.evaluate(()=>game.words.map(w=>({en:w.en, zh:w.zh})));
check(pairs.length === 6 && await page.locator('.match-card').count() === 12, '12 張牌、6 對');
check(await page.evaluate(()=>{ const ws = game.words; return ws.every((a,i)=>ws.every((b,j)=> i===j || !meaningClash(a,b))); }),
  '6 個字沒有意思重疊的（不會兩張中文都配得上）');
check(await page.locator('.match-card.open').count() === 0, '牌一開始都蓋著');
// 故意翻錯一對
const mis = await page.evaluate(()=>{
  const c = [...document.querySelectorAll('.match-card')];
  const a = c.findIndex(x=>x.dataset.side==='en'); const b = c.findIndex(x=>x.dataset.side==='zh' && x.dataset.k!==c[a].dataset.k);
  return [a,b];
});
await page.locator('.match-card').nth(mis[0]).click(); await page.locator('.match-card').nth(mis[1]).click();
await page.waitForTimeout(500);
check(await page.locator('.match-card.nope').count() === 2, '配錯的兩張變紅');
await page.locator('.match-card').nth(mis[0] === 0 ? 2 : 0).click().catch(()=>{});
check(await page.locator('.match-card.open').count() === 2, '配錯的牌蓋回去之前不能翻第三張');
await page.waitForTimeout(1050);
check(await page.locator('.match-card.open').count() === 0, '配錯的牌會蓋回去');
for(let k = 0; k < 6; k++){
  const idx = await page.evaluate(k=>{ const c=[...document.querySelectorAll('.match-card')];
    return [c.findIndex(x=>x.dataset.k==String(k)&&x.dataset.side==='en'), c.findIndex(x=>x.dataset.k==String(k)&&x.dataset.side==='zh')]; }, k);
  await page.locator('.match-card').nth(idx[0]).click(); await page.locator('.match-card').nth(idx[1]).click();
  await page.waitForTimeout(60);
}
check(await page.locator('.match-card.done').count() === 12, '配對成功的牌留在桌上');
await page.waitForTimeout(1100);
const done2 = await page.textContent('#gameDone');
const triesStat = await page.evaluate(()=>[...document.querySelectorAll('#gameDone .gr-stats > div')].find(d=>d.textContent.includes('翻牌次數')).querySelector('b').textContent);
check(done2.includes('6 對全部配完') && triesStat === '7', '結算寫出翻了幾次（7 次）');
check(pairs.every(p=>done2.includes(p.en)), '結算列出這一局的 6 個字');
check(await sw() <= 375, '配對翻牌在手機上沒有橫向捲動');

console.log('\n【🔤 拼字】');
await page.click('#gameBackSetup'); await page.waitForTimeout(100);
check((await page.textContent('#gamePickRow [data-best="fish"]')).includes('🏆'), '設定頁的遊戲選項顯示最佳紀錄');
await page.click('[data-game="spell"]'); await page.waitForTimeout(100);
await page.click('#gameStartBtn'); await page.waitForTimeout(300);
st = await page.evaluate(()=>({ words: game.words.map(w=>w.en), en: game.sp.w.en, zh: document.getElementById('spellZh').textContent,
  tiles: [...document.querySelectorAll('.tile')].map(t=>t.textContent).join('') }));
check(st.words.every(e=>/^[A-Za-z][A-Za-z '\-]*[A-Za-z]$/.test(e)), '拼字只出純字母的字');
check(!st.zh.includes(st.en), '題目只顯示中文');
check([...st.tiles].sort().join('') === [...st.en.replace(/[^A-Za-z]/g,'')].sort().join(''), '字母方塊剛好是這個字的字母');
const spellIt = async (word, wrongFirst) => {
  const letters = [...word].filter(c=>/[A-Za-z]/.test(c));
  const seq = wrongFirst ? letters.slice().reverse() : letters;
  for(const ch of seq){
    await page.evaluate(ch=>{ const t=[...document.querySelectorAll('.tile:not(:disabled)')].find(x=>x.textContent===ch); t.click(); }, ch);
  }
};
// 第一題：先拼錯一次再拼對（倒過來排不能剛好等於原字）
let cur = await page.evaluate(()=>game.sp.w.en);
const palin = [...cur].reverse().join('') === cur;
await spellIt(cur, !palin); await page.waitForTimeout(80);
if(!palin){
  check((await page.textContent('#spellMsg')).includes('再拼一次'), '拼錯會提示再拼一次');
  check(await page.locator('.slot.bad').count() > 0, '拼錯的格子變紅');
  await page.waitForTimeout(900);
  check(await page.locator('.tile:disabled').count() === 0, '拼錯後字母放回去重來');
}
await spellIt(cur, false); await page.waitForTimeout(80);
check((await page.textContent('#spellMsg')).includes('拼對了'), '拼對有提示');
check(await page.evaluate(()=>game.got) === (palin ? 1 : 0), '拼錯過的字不算一次就拼對');
const hasSent = await page.evaluate(()=>!!game.sp.w.sentence);
if(hasSent) check((await page.textContent('#spellEx')).length > 5 && await page.locator('#spellEx mark').count() === 1, '拼對後秀出例句，單字標亮');
await page.waitForTimeout(2000);
check(await page.evaluate(()=>game.i) === 1, '拼對後換下一題');

// 退一格、點格子放回、提示
cur = await page.evaluate(()=>game.sp.w.en);
const first = [...cur].find(c=>/[A-Za-z]/.test(c));
await page.evaluate(ch=>[...document.querySelectorAll('.tile:not(:disabled)')].find(x=>x.textContent===ch).click(), first);
check(await page.locator('.tile:disabled').count() === 1, '點字母會放進格子');
await page.click('#spellBack');
check(await page.locator('.tile:disabled').count() === 0, '「退一格」把字母放回去');
await page.evaluate(ch=>[...document.querySelectorAll('.tile:not(:disabled)')].find(x=>x.textContent===ch).click(), first);
await page.click('.slot.on');
check(await page.locator('.tile:disabled').count() === 0, '點格子也能把字母放回去');
await page.click('#spellHint');
check((await page.locator('.slot.on').first().textContent()) === first && await page.evaluate(()=>game.hints) === 1, '💡 提示放入下一個正確字母');
// 鍵盤打完剩下的字母
const rest = [...cur].filter(c=>/[A-Za-z]/.test(c)).slice(1);
for(const ch of rest) await page.keyboard.press(ch);
await page.waitForTimeout(80);
check((await page.textContent('#spellMsg')).includes('拼對了'), '用鍵盤打字也能拼');
check(await page.evaluate(()=>game.got) === (palin ? 2 : 1), '用提示拼對仍算拼對');
check(await page.evaluate(w=>game.missed.some(x=>x.en===w), cur), '用了提示的字列進要再看看的字');
await page.waitForTimeout(2000);

// 連錯兩次就公布答案
cur = await page.evaluate(()=>game.sp.w.en);
if([...cur].reverse().join('') !== cur){
  await spellIt(cur, true); await page.waitForTimeout(900);
  await spellIt(cur, true); await page.waitForTimeout(100);
  check((await page.textContent('#spellMsg')).includes('答案是 ' + cur), '連錯兩次就公布答案');
  await page.waitForTimeout(2500);
  check(await page.evaluate(()=>game.i) === 3, '公布答案後換下一題');
}
check(await sw() <= 375, '拼字畫面在手機上沒有橫向捲動');
for(let k = 0; k < 12 && await page.evaluate(()=>game.running); k++){
  cur = await page.evaluate(()=>game.sp && !game.sp.locked ? game.sp.w.en : null);
  if(cur) await spellIt(cur, false);
  await page.waitForTimeout(2000);
}
await page.waitForTimeout(200);
check(await page.isVisible('#gameDone') && (await page.textContent('#gameDone')).includes('拼對'), '拼完出現結算');

console.log('\n【音效開關】');
await page.click('#gameSoundBtn');
check((await page.textContent('#gameSoundBtn')).includes('🔇') && await page.evaluate(()=>localStorage.getItem('vocabQuiz:gameSound')) === 'off', '可以關掉音效，並記住設定');
await page.click('#gameSoundBtn');
check((await page.textContent('#gameSoundBtn')).includes('🔊'), '再按一次打開');

console.log('\n【不計分】');
check(await snap() === before, '玩了三個遊戲，錯題紀錄、測驗紀錄、熱力圖都沒有變');

console.log('\n【老師看不到】');
await page.click('#gameExit').catch(()=>{});
await page.evaluate(()=>{ showScreen(modeScreen); setRole('teacher'); renderHistory(); }); await page.waitForTimeout(150);
check(!(await page.isVisible('#modeGame')), '老師身分看不到遊戲入口');
check(errs.length === 0, '沒有 JS 執行期錯誤' + (errs.length ? '：' + errs.join(' | ') : ''));

await br.close();
console.log(fails ? `\n❌ ${fails} 項未通過` : '\n✅ 全部通過');
process.exit(fails ? 1 : 0);
