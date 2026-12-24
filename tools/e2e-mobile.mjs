// 端對端測試：手機上的版面（375×667，iPhone SE／8 這種小螢幕）
//
//   npx http-server -p 8099 -s .
//   node tools/e2e-mobile.mjs
//
// 這幾項都是實際量到的問題，別讓它們再回來：
//   · 答完題後「下一題」按鈕跑到畫面外，每一題都要捲動
//   · 最長的克漏字例句把選項擠到摺線下
//   · 作答時還在顯示頁首橫幅，佔掉 110px
// 注意：這一套量的是版面。本機沙箱連不到 Google Fonts，會用替代字型，
// 量出來的高度比實際小。**以 CI 的結果為準**（CI 載得到真的字型）。
import { chromium } from 'playwright';
const URL = process.env.QUIZ_URL || 'http://127.0.0.1:8099/index.html';
let fails=0; const ok=m=>console.log('  ✓ '+m); const bad=m=>{console.log('  ✗ '+m);fails++;};
const check=(c,m)=>c?ok(m):bad(m);
const br = await chromium.launch();
const ctx = await br.newContext({ viewport:{width:375,height:667}, deviceScaleFactor:2, isMobile:true, hasTouch:true });
const page = await ctx.newPage();
const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
await page.goto(URL); await page.waitForTimeout(300);
await page.waitForFunction(()=>window.__bankReady===true, null, {timeout:15000}).catch(()=>{});
await page.click('#roleStudent'); await page.waitForTimeout(250);

console.log('\n【主頁：不要一路捲到天邊】');
await page.evaluate(()=>{
  fullPool().slice(0,5).forEach((w,i)=> historyData[w.en]=
    {en:w.en, zh:w.zh, cat:w.cat, count:i+1, types:{en2zh:1}, lastWrong:Date.now()});
  saveHistory(); renderHistory();
});
await page.waitForTimeout(200);
const home = await page.evaluate(()=>({
  page: document.documentElement.scrollHeight,
  cardH: Math.round(document.querySelector('#modeScreen .mode-card').getBoundingClientRect().height),
  titleLines: Math.round(document.querySelector('#modeScreen .mode-card h3').getBoundingClientRect().height),
  panelTop: Math.round(document.getElementById('historyPanel').getBoundingClientRect().top),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
check(home.cardH > 0 && home.cardH <= 110, `模式卡不再是整頁大海報（每張 ${home.cardH}px，原本 ~180px）`);
check(home.titleLines > 0 && home.titleLines <= 30, `卡片標題排成一行，不會一個字一行（標題高 ${home.titleLines}px）`);
// 門檻放寬到 1200：CI（有真的 Google 字型）量到 996，本機（字型被擋）量到 764，
// 這一項要擋的是「被推到一千五百 px 以外」那種，不是 200px 的字型差異。
// v36 主頁多了「遊戲區」一張卡（約 120px，說明已縮成一行），門檻跟著調到 1300。
check(home.panelTop < 1300, `錯題面板不用捲太久就看得到（y=${home.panelTop}）`);
check(home.overflow <= 0, '沒有左右橫向捲動');
const btnH = await page.evaluate(()=>
  Math.min(...[...document.querySelectorAll('.mini-btn')].filter(b=>b.offsetParent)
    .map(b=>Math.round(b.getBoundingClientRect().height))));
check(btnH >= 36, `小按鈕在手機上夠大好按（最小 ${btnH}px，原本 29px）`);

console.log('\n【作答：一屏之內看完並按得到】');
await page.click('#modePractice'); await page.click('#startBtn'); await page.waitForTimeout(300);
const banner = await page.evaluate(()=>{
  const b = document.querySelector('.top-banner');
  // 量頁首本身，不要量選項位置 —— 題型是隨機的，克漏字例句長短會讓選項上下浮動
  return { hidden: getComputedStyle(b).display === 'none',
           cardTop: Math.round(document.getElementById('quizScreen').getBoundingClientRect().top) };
});
check(banner.hidden, '作答時收起頁首橫幅（把空間讓給選項）');
check(banner.cardTop < 110, `頁首只佔 ${banner.cardTop}px（主頁是 142px）`);
const opts = await page.evaluate(()=>{
  const o=[...document.querySelectorAll('#mcBox .opt')];
  return { last: Math.round(o[o.length-1].getBoundingClientRect().bottom), vh: window.innerHeight };
});
check(opts.last <= opts.vh, `四個選項都在畫面內（最後一個底 ${opts.last} / 畫面 ${opts.vh}）`);

// 用題庫裡最長的例句試最壞情況
const longest = await page.evaluate(()=>{
  let best='';
  REVIEW_WORDS.forEach(w=> sentencesFor(w).forEach(s=>{ if(s.length>best.length) best=s; }));
  const q=quiz[qIndex]; q.type='cloze'; q.sentence=best; q.correctText=q.en;
  renderQuestion();
  return best.length;
});
await page.waitForTimeout(200);
const worst = await page.evaluate(()=>{
  const o=[...document.querySelectorAll('#mcBox .opt')];
  return { last: Math.round(o[o.length-1].getBoundingClientRect().bottom), vh: window.innerHeight };
});
check(worst.last <= worst.vh, `題庫最長的克漏字（${longest} 字元）也放得下（底 ${worst.last} / ${worst.vh}）`);

// 警專題庫的最壞情況：最長的例句，配上最長的四個片語選項（長片語會讓按鈕折成兩行）
const polWorst = await page.evaluate(()=>{
  const all = policeAllPool();
  if(!all.length) return null;
  let best = all[0];
  all.forEach(w=>{ if(w.sentence.length > best.sentence.length) best = w; });
  const longPh = all.filter(w=>w.pos==='ph').sort((a,b)=> b.en.length - a.en.length).slice(0,4).map(w=>w.en);
  const q=quiz[qIndex]; q.type='cloze'; q.sentence=best.sentence; q.cat=best.cat;
  q.options = longPh; q.correctText = longPh[0];
  renderQuestion();
  const o=[...document.querySelectorAll('#mcBox .opt')];
  return { len: best.sentence.length, opts: longPh.join(' / '),
           last: Math.round(o[o.length-1].getBoundingClientRect().bottom), vh: window.innerHeight };
});
if(polWorst){
  check(polWorst.last <= polWorst.vh,
    `警專最長的例句（${polWorst.len} 字元）配最長的四個片語也放得下（底 ${polWorst.last} / ${polWorst.vh}）`);
}

await page.evaluate(()=>{ document.querySelector('#mcBox .opt').click(); });
await page.waitForTimeout(250);
const next = await page.evaluate(()=>{
  const r = document.getElementById('nextBtn').getBoundingClientRect();
  return { top:Math.round(r.top), bottom:Math.round(r.bottom), vh:window.innerHeight,
           scrolled: Math.round(window.scrollY) };
});
check(next.bottom <= next.vh && next.top >= 0,
  `答完後「下一題」就在畫面裡，不用捲動（y=${next.top}–${next.bottom} / 畫面 ${next.vh}）`);
check(next.scrolled === 0, '而且不需要頁面自己亂捲');

console.log('\n【成績單：答錯的字跟例句是同一塊】');
await page.evaluate(()=>{
  results = quiz.slice(0,4).map((q,i)=>({ type:q.type, en:q.en, zh:q.zh,
    correctText:q.correctText, isCorrect:i%2===0, sentence:q.sentence || pickSentence(q) }));
  score = 2; mode = 'exam'; showResult();
});
await page.waitForTimeout(300);
const grouped = await page.evaluate(()=>{
  const wraps=[...document.querySelectorAll('.review-wrong')];
  return { n: wraps.length,
           withSentence: wraps.filter(w=>w.querySelector('.wl-sent')).length,
           correctPlain: document.querySelectorAll('#reviewList > .review-item').length };
});
check(grouped.n === 2 && grouped.withSentence === 2, '答錯的字和它的例句包在同一張卡裡');
check(grouped.correctPlain === 2, '答對的字維持一行，不會把成績單拉長');
check(await page.evaluate(()=>getComputedStyle(document.querySelector('.top-banner')).display==='none'),
  '成績單也用精簡頁首');

console.log('\n【練習設定：只有一個單元時不要假裝可以選】');
await page.click('#restartBtn'); await page.waitForTimeout(200);
await page.click('#modePractice'); await page.waitForTimeout(250);
const scope = await page.evaluate(()=>({
  single: ALL_CATS.length === 1,
  gridHidden: document.getElementById('catGrid').classList.contains('hidden'),
  note: (document.getElementById('catSingleNote').textContent || '').trim()
}));
if(scope.single){
  check(scope.gridHidden && /共 \d+ 個單字/.test(scope.note),
    `改成一行說明：「${scope.note}」`);
} else {
  check(!scope.gridHidden, '多個單元時仍然可以複選');
}

console.log('\n【文章清單的字數說明要跟著文章走】');
await page.click('#backHint'); await page.waitForTimeout(200);
await page.click('#modeArticle'); await page.waitForTimeout(250);
const intro = await page.textContent('#artIntro');
const real = await page.evaluate(()=>{
  const c = ARTICLES.map(a=>parseArticle(a.text).blanks.length);
  return { lo: Math.min(...c), hi: Math.max(...c) };
});
check(intro.includes(String(real.lo)) && intro.includes(String(real.hi)),
  `空格數是算出來的，不是寫死的（「${intro.trim()}」）`);

console.log('\n【返回鍵一律在畫面上方】');
const backs = await page.evaluate(()=>{
  const map = [
    ['練習設定', 'setupScreen', 'backHint'],
    ['正式考試確認', 'examConfirmScreen', 'backHint2'],
    ['總複習設定', 'reviewSetupScreen', 'backHint3'],
    ['單字表', 'wordListScreen', 'wlBackHint'],
    ['文章清單', 'articleListScreen', 'artBackHint'],
    ['文章閱讀', 'articleScreen', 'artQuitHint'],
    ['作答中', 'quizScreen', 'quitHint'],
    ['成績單', 'resultScreen', 'resultBackLink'],
    ['老師報告', 'reportScreen', 'reportBackBtn'],
    ['警專測驗設定', 'policeSetupScreen', 'backHint4'],
    ['警專單字卡設定', 'policeStudySetupScreen', 'backHintStudy'],
    ['警專單字卡翻牌', 'flashScreen', 'flashExit'],
  ];
  const out = [];
  map.forEach(([name, screenId, linkId])=>{
    const screen = document.getElementById(screenId);
    const link = document.getElementById(linkId);
    showScreen(screen);
    const s = screen.getBoundingClientRect(), l = link.getBoundingClientRect();
    out.push({ name, offset: Math.round(l.top - s.top), h: Math.round(l.height) });
  });
  showScreen(document.getElementById('modeScreen'));
  return out;
});
backs.forEach(b=>{
  check(b.offset >= 0 && b.offset < 70, `${b.name}：返回鍵離卡片頂端 ${b.offset}px`);
});
check(backs.every(b=>b.h >= 24), `返回鍵在手機上夠好按（最小 ${Math.min(...backs.map(b=>b.h))}px）`);

check(errs.length===0, '沒有 JS 例外' + (errs.length? '：'+errs[0] : ''));
await br.close();
console.log(fails ? `\n❌ ${fails} 項未通過` : '\n✅ 全部通過');
process.exit(fails ? 1 : 0);
