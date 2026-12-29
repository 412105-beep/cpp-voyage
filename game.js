/* 返航：首頁、關卡畫面、編輯器、執行與播放。 */
{
const $ = (q, r = document) => r.querySelector(q), app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEPTH = [10900, 8000, 6000, 5000, 3800, 2500, 1500, 900, 500, 200, 150, 80, 30, 5];
const HEAD = '#include "diver.h"\n\n', INC = /^[ \t]*#\s*include\s*"diver\.h"[^\n]*/m, C = 60;

/* ---------- 進度：先存這台瀏覽器，能連上帳號時再同步 ---------- */
const LS = { get: k => { try { return JSON.parse(localStorage.getItem('cppreturn.' + k)) } catch { return null } }, set: (k, v) => { try { localStorage.setItem('cppreturn.' + k, JSON.stringify(v)) } catch { } } };
let done = LS.get('done') || {}, drafts = LS.get('drafts') || {}, hintsUsed = LS.get('hints') || {}, speed = LS.get('speed') || 2, remote = null, busy = false, again = false, view = null;
async function push() {
  if (!remote) return; if (busy) { again = true; return }
  busy = true; try { await remote.set({ done: { ...done } }) } catch { } busy = false;
  if (again) { again = false; push() }
}
(async () => {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const doc = db.doc(`data/users/${id}/voyage`), s = await doc.get(); if (s.metadata?.fromCache && !s.exists) return;
    const old = s.exists ? s.data().done || {} : {}, had = JSON.stringify(old);
    for (const k in old) done[k] = Math.max(done[k] || 0, Number(old[k]) || 0);
    remote = doc; LS.set('done', done); if (JSON.stringify(done) !== had) push(); if (view === 'home') home();
  } catch { }
})();
const next = () => { const i = LEVELS.findIndex((_, i) => !done[i]); return i < 0 ? LEVELS.length : i };

/* ---------- 首頁 ---------- */
function home() {
  view = 'home'; halt(); const n = next(), all = n >= LEVELS.length, sum = LEVELS.filter((_, i) => done[i]).length;
  app.innerHTML = `<div class="home"><svg class="rays" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ray" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><g fill="url(#ray)"><path d="M180 0h120L120 600H-90zM460 0h70l-60 520H330zM760 0h150l120 600H850zM1040 0h60l170 460h-120z"/></g></svg>
  <svg class="floor" viewBox="0 0 1200 110" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60q160-50 330-14t360-10 510 6v68H0z" fill="#0b2c37"/><path d="M0 86q220-30 480-8t720-6v38H0z" fill="#103b47"/></svg>
  <div><header class="top"><div><h1>${all ? '全員到家' : 'C++ 返航'}</h1><p>${all ? '14 隻朋友都回到了海面。想更熟練的話，試試不看提示，把每一關都拿到三顆星。' : sum ? `已經救出 ${sum} 隻。下一位是${LEVELS[n].name}，在 ${DEPTH[n].toLocaleString()} 公尺深的地方等你。` : '你在海溝打敗了最後的魔王，才發現牠們只是困在這裡。寫 C++ 程式操控 Py，從海底一路把 14 隻都帶回海面。'}</p></div>
  ${all ? '' : `<a class="btn go" href="#sea-${n + 1}">${sum ? '繼續返航' : '從海溝出發'}</a>`}</header>
  <ol class="pod">${LEVELS.map((l, i) => {
    const s = done[i], open = s || i <= n, inner = `<div class="bub">${art(l.art, s ? 'bob' : '')}${i === n ? `<div class="me">${art('diver')}</div>` : ''}</div><b>${s || i === n ? l.name : '？？？'}</b><small>${DEPTH[i].toLocaleString()} 公尺</small>${s ? stars(s) : ''}`;
    return `<li class="${s ? 'saved' : i === n ? 'now wait4' : ''}">${open ? `<a href="#sea-${i + 1}" aria-label="第 ${i + 1} 關 ${l.name}">${inner}</a>` : `<div class="shut">${inner}</div>`}</li>`
  }).join('')}</ol><p class="foot">忘了某個觀念？打開那一關的詳細解釋複習一下。</p></div></div>`;
  scrollTo(0, 0);
}

/* ---------- 畫海底地圖 ---------- */
function drawSea(sea) {
  const m = sea.map, H = m.length, W = m[0].length, at = (r, c) => m[r]?.[c] ?? '#', x = c => c * C + C / 2, y = r => r * C + C / 2;
  let path = '', deco = '', things = '';
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const t = at(r, c), h = (r * 37 + c * 53) % 17;
    if (t === '#') {
      if (h < 5) deco += `<circle cx="${x(c) + h * 3 - 6}" cy="${y(r) + h * 2 - 5}" r="${4 + h}" fill="#1c5160"/>`;
      if (at(r - 1, c) !== '#' && h % 3 === 0) deco += `<path d="M${x(c) - 9} ${r * C + 10}q-7-15 1-25M${x(c)} ${r * C + 10}q8-14 0-30M${x(c) + 9} ${r * C + 10}q6-9 3-20" stroke="${h % 2 ? '#ff8f78' : '#49b08a'}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      continue;
    }
    path += `M${x(c)} ${y(r)}h.01`; if (at(r, c + 1) !== '#') path += `M${x(c)} ${y(r)}h${C}`; if (at(r + 1, c) !== '#') path += `M${x(c)} ${y(r)}v${C}`;
    if (t === 'P') things += `<g class="pearl" data-at="${r},${c}"><circle cx="${x(c)}" cy="${y(r)}" r="9" fill="#ffe9f2"/><circle cx="${x(c) - 3}" cy="${y(r) - 3}" r="3" fill="#fff"/></g>`;
    else if (t === '.') things += `<circle cx="${x(c)}" cy="${y(r)}" r="2.500" fill="#ffffff50"/>`;
    if (t === 'D') things += `<g class="gate"><path d="M${x(c) - 12} ${y(r) - 25}v50M${x(c)} ${y(r) - 25}v50M${x(c) + 12} ${y(r) - 25}v50" stroke="#d69a4a" stroke-width="7" stroke-linecap="round"/><path d="M${x(c) - 17} ${y(r) - 9}h34M${x(c) - 17} ${y(r) + 11}h34" stroke="#a86f2a" stroke-width="6" stroke-linecap="round"/></g>`;
    if (t === 'F') things += `<g id="friend"><circle cx="${x(c)}" cy="${y(r)}" r="25" fill="#ffffff22" stroke="#fff" stroke-width="2"/><svg x="${x(c) - 21}" y="${y(r) - 17.500}" width="42" height="35" viewBox="0 0 120 100" overflow="visible">${ART[LEVELS[lv].art]}</svg></g>`;
  }
  const r0 = m.findIndex(l => l.includes('S')), c0 = m[r0].indexOf('S');
  const diver = (id, cls) => `<g id="${id}" class="d" ${cls}><g class="flip"><svg x="-29" y="-26" width="58" height="48" viewBox="0 0 120 100" overflow="visible">${ART.diver}</svg></g></g>`;
  $('#sea').innerHTML = `<svg viewBox="0 0 ${W * C} ${H * C}" role="img" aria-label="海底地圖"><defs><linearGradient id="wat" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H * C}"><stop stop-color="#2a9aa3"/><stop offset="1" stop-color="#136577"/></linearGradient></defs>
    <rect width="${W * C}" height="${H * C}" fill="#123f4d"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${path}" stroke="#0a2c37" stroke-width="66"/><path d="${path}" stroke="url(#wat)" stroke-width="54"/></g>${deco}${things}${diver('ghost', 'opacity="0"')}${diver('py', '')}</svg>`;
  pos = { r: r0, c: c0 }; put('py', pos, 0); gpos = null;
}
let pos, gpos, lv = 0, seaI = 0, token = 0;
const put = (id, p, t) => { const e = $('#' + id); if (!e) return; e.style.setProperty('--t', t + 'ms'); e.style.transform = `translate(${p.c * C + C / 2}px,${p.r * C + C / 2}px)` };
const halt = () => { token++ };

/* ---------- 執行：把 diver.h 塞進 include 那一行，再把輸出拆成動作 ---------- */
const DIR = { U: [-1, 0, '上'], D: [1, 0, '下'], L: [0, -1, '左'], R: [0, 1, '右'] };
const strip = s => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
function sail(src, L, sea) {
  if (!INC.test(src)) return { evs: [], err: { line: 1, zh: '最上面要有 #include "diver.h"，不然編譯器不認識 py', gcc: "'py' was not declared in this scope" } };
  const skip = src.slice(0, src.search(INC)).split('\n').length;
  const r = CPP.run(src.replace(INC, () => diverH(sea)) + '\n#include <bits/stdc++.h>', '', { trace: true, skip, max: 60000 });
  const evs = []; let line = 0, prev = 0, says = '';
  const take = s => { for (const m of s.matchAll(/~([A-Za-z])([\d,]*|[UDLR])~|([^~]+|~)/g)) if (m[1]) evs.push({ k: m[1], a: m[2], line }); else { says += m[3]; evs.push({ k: 'say', a: says, line }) } };
  for (const t of r.trace) { if (t.out > prev) { take(r.outAt(t.out).slice(r.outAt(prev).length)); prev = t.out } if (t.line !== line) { line = t.line; evs.push({ k: 'line', line }) } }
  take(r.out.slice(r.outAt(prev).length));
  // 判定結果
  const f = sea.map.findIndex(l => l.includes('F')), goal = [f, sea.map[f].indexOf('F')], s0 = sea.map.findIndex(l => l.includes('S'));
  let p = [s0, sea.map[s0].indexOf('S')], gate = false, err = null, cut = -1;
  for (let i = 0; i < evs.length; i++) { const e = evs[i];
    if (DIR[e.k]) { p[0] += DIR[e.k][0]; p[1] += DIR[e.k][1] } else if (e.k === 'O') gate = true; else if (e.k === 'C') gate = false;
    else if (e.k === 'B' || e.k === 'b') { const d = DIR[e.a], t = sea.map[p[0] + d[0]]?.[p[1] + d[1]]; err = { line: e.line, zh: e.k === 'b' ? `分身往${d[2]}撞到岩石了。` : t === 'D' ? '閘門還關著，Py 撞了上去。' : `Py 往${d[2]}撞到岩石了。` }; cut = i; break } }
  if (cut >= 0) evs.length = cut + 1;
  else if (r.error) err = { ...r.error, compile: r.error.stage === 'compile' };
  else if (p[0] !== goal[0] || p[1] !== goal[1]) err = { line: 0, zh: `程式結束了，但 Py 還沒到${L.name}身邊。` };
  else if (L.closed && gate) err = { line: 0, zh: '到了，但是閘門沒有關，海流衝了出來。' };
  else if (L.leak && r.leaks) err = { line: 0, zh: `到了，但是還有 ${r.leaks} 個貨箱沒有 delete，船不肯放行。` };
  if (!err) { const t = strip(src), bad = (L.must || []).find(([re]) => !re.test(t)); if (bad) err = { line: 0, zh: '到是到了，不過' + bad[1] + '。' } }
  return { evs, err };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function playback(evs, tk) {
  const quiet = matchMedia('(prefers-reduced-motion:reduce)').matches, lines = evs.filter(e => e.k === 'line').length;
  for (const e of evs) {
    if (tk !== token) return false; const ms = [560, 300, 110][speed - 1];
    if (e.line) ed.mark(e.line, 0);
    if (e.k === 'line') { await wait(Math.min(ms * .5, 5000 / lines)); continue }
    const up = e.k.toUpperCase();
    if (e.k === 'g') { const [r, c] = e.a.split(',').map(Number); gpos = { r, c }; put('ghost', gpos, 0); $('#ghost').setAttribute('opacity', '.45'); await wait(ms * .6) }
    else if (e.k === 'x') { $('#ghost').setAttribute('opacity', '0'); gpos = null; await wait(ms * .4) }
    else if (DIR[up]) {
      const g = e.k !== up, p = g ? gpos : pos, d = DIR[up]; if (!p) continue; p.r += d[0]; p.c += d[1];
      const id = g ? 'ghost' : 'py'; if (d[1]) $(`#${id} .flip`).setAttribute('transform', d[1] < 0 ? 'scale(-1 1)' : ''); put(id, p, quiet ? 0 : ms);
      await wait(ms); if (tk !== token) return false; if (!g) $(`.pearl[data-at="${p.r},${p.c}"]`)?.classList.add('got');
    }
    else if (e.k === 'O') { document.querySelectorAll('.gate').forEach(x => x.classList.add('open')); await wait(ms) }
    else if (e.k === 'C') { document.querySelectorAll('.gate').forEach(x => x.classList.remove('open')); await wait(ms) }
    else if (up === 'B') { const f = $(`#${e.k === 'b' ? 'ghost' : 'py'} .flip svg`); f.classList.add('bump'); await wait(320) }
    else if (e.k === 'say') say(`<p>Py 說：<b>${esc(e.a.trim().split('\n').pop())}</b></p>`);
  }
  return tk === token;
}
const say = (h, cls = '') => { const m = $('#msg'); m.className = 'msg ' + cls; m.innerHTML = h };
function dots(st = []) { $('.seas').innerHTML = '<span>海域</span>' + LEVELS[lv].seas.map((_, i) => `<button data-sea="${i}" class="${i === seaI ? 'on' : ''} ${st[i] || ''}" aria-label="看第 ${i + 1} 片海域"${i === seaI ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('') }
async function launch() {
  halt(); const tk = token, L = LEVELS[lv], st = []; ed.mark(0, 0); $('#run').textContent = '停止'; $('#run').dataset.on = 1;
  const end = () => { if (tk === token) { $('#run').textContent = '出發'; delete $('#run').dataset.on } };
  for (let i = 0; i < L.seas.length; i++) {
    seaI = i; drawSea(L.seas[i]); dots(st); const { evs, err } = sail(ed.value, L, L.seas[i]);
    if (!err?.compile) { say(`<p>${L.seas.length > 1 ? `第 ${i + 1} 片海域，` : ''}正在執行第 <span id="ln"></span> 行…</p>`); if (matchMedia('(max-width:900px)').matches) $('.stage').scrollIntoView({ block: 'start' }); if (!await playback(evs, tk)) return }
    if (err) {
      st[i] = 'no'; dots(st); ed.mark(0, err.line || 0);
      say(`<p><b>${err.compile ? '編譯沒通過' : i ? `第 ${i + 1} 片海域失敗` : '沒有成功'}${err.line ? `，第 ${err.line} 行` : ''}</b></p><p>${esc(err.zh)}</p>${err.gcc ? `<pre>${esc(err.gcc)}</pre>` : ''}`, 'bad'); offer(err); end(); return;
    }
    st[i] = 'ok'; dots(st);
  }
  ed.mark(0, 0); say('<p><b>成功了！</b>每片海域都走得通。</p>', 'good'); end(); win();
}
function win() {
  const L = LEVELS[lv], n = Math.max(1, 3 - (hintsUsed[lv] || 0)), first = next() === lv; done[lv] = Math.max(done[lv] || 0, n); LS.set('done', done); push();
  $('.bar .stars').outerHTML = stars(done[lv]); const last = lv === LEVELS.length - 1, d = $('#dlg');
  d.innerHTML = `<div class="bob">${art(L.art, '', L.name)}</div><h2 id="dlgt">救出${L.name}！</h2><p>${stars(n)}</p><p>${esc(L.end)}</p><div class="tools"><button id="stay">看詳細解釋</button><a class="btn go" href="${last ? '#home' : `#sea-${lv + 2}`}">${last ? first ? '浮上海面' : '回到海圖' : '繼續往上'}</a></div>`;
  $('.why').innerHTML = why(lv); $('#stay').onclick = () => { d.close(); $('#why').open = true; $('#why').scrollIntoView({ block: 'start' }) }; $('.go', d).onclick = () => d.close(); d.showModal();
}

/* ---------- 編輯器 ---------- */
const KW = /^(if|else|for|while|do|switch|case|default|break|continue|return|struct|class|public|private|virtual|override|const|using|namespace|new|delete|template|typename|this|true|false|nullptr|static_cast|operator)$/, TY = /^(int|double|float|char|bool|void|long|auto|string|vector|map|set|pair|unique_ptr|shared_ptr|Diver|Crate|Current)$/;
const hl = s => s.replace(/(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(\b\d[\w.]*)|([A-Za-z_]\w*)|(#\s*\w+[^\n]*)|([\s\S])/g, (m, c, q, n, w, p) => c ? `<span class="c">${esc(c)}</span>` : q ? `<span class="s">${esc(q)}</span>` : n ? `<span class="n">${n}</span>` : w ? KW.test(w) ? `<span class="k">${w}</span>` : TY.test(w) ? `<span class="ty">${w}</span>` : w : p ? `<span class="p">${esc(p)}</span>` : esc(m));
let ed;
function editor(root, code, change) {
  root.innerHTML = `<pre class="nums" aria-hidden="true"></pre><div class="src"><div><pre aria-hidden="true"></pre><textarea id="code" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="C++ 程式碼，按 Esc 再按 Tab 可以離開"></textarea></div></div>`;
  const ta = $('textarea', root), pre = $('.src pre', root), nums = $('.nums', root), box = $('.src>div', root); let cur = 0, bad = 0, esced = false;
  const marks = () => {
    box.querySelectorAll('.mark').forEach(m => m.remove());
    for (const [l, k] of [[cur, ''], [bad, ' e']]) if (l) { const m = document.createElement('div'); m.className = 'mark' + k; m.style.top = 12 + (l - 1) * 25 + 'px'; box.prepend(m) }
    nums.innerHTML = ta.value.split('\n').map((_, i) => `<span class="${i + 1 === bad ? 'err' : i + 1 === cur ? 'cur' : ''}">${i + 1}</span>`).join('\n');
    const n = $('#ln'); if (n && cur) n.textContent = cur;
  };
  const draw = () => { pre.innerHTML = hl(ta.value) + '\n'; marks() };
  const ins = t => { if (!document.execCommand('insertText', false, t)) { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')) } };
  ta.oninput = () => { cur = bad = 0; draw(); change(ta.value) };
  ta.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { esced = true; return }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); launch() }
    else if (e.key === 'Tab' && !esced && !e.shiftKey) { e.preventDefault(); ins('    ') }
    else if (e.key === 'Enter') { e.preventDefault(); const ln = ta.value.slice(0, ta.selectionStart).split('\n').pop(); ins('\n' + ln.match(/^\s*/)[0] + (/[{:]\s*$/.test(ln) ? '    ' : '')) }
    else if (e.key === '}' && /(^|\n) {4,}$/.test(ta.value.slice(0, ta.selectionStart)) && ta.selectionStart === ta.selectionEnd) { e.preventDefault(); ta.setSelectionRange(ta.selectionStart - 4, ta.selectionStart); ins('}') }
    esced = false;
  };
  ta.value = code; draw();
  return { get value() { return ta.value }, set(v) { ta.value = v; cur = bad = 0; draw(); change(v) }, mark(c, b) { cur = c; bad = b; marks() } };
}

/* ---------- 打錯字時，猜原本想打什麼 ---------- */
function compile(src, sea) {
  if (!INC.test(src)) return { line: 1, zh: 'include' };
  const r = CPP.run(src.replace(INC, () => diverH(sea)) + '\n#include <bits/stdc++.h>', '', { check: true });
  return r.error ? { line: r.error.line, zh: r.error.zh, gcc: r.error.gcc } : null;
}
const guessAt = (src, line, i) => TYPO.guess(src, line, s => compile(s, LEVELS[i].seas[0]));
function offer(err) {
  const old = ed.value; let gs = []; try { gs = guessAt(old, err.line || 1, lv) } catch (e) { console.warn(e) } if (!gs.length) return;
  const row = g => { const a = old.split('\n'), b = g.src.split('\n'), added = b.length > a.length, d = added ? { pre: '', old: '', now: g.line > a.length || a[g.line - 1] === b[g.line - 1] ? b[g.line] : b[g.line - 1], post: '' } : TYPO.diff(a[g.line - 1], b[g.line - 1]); return `<small>第 ${g.line} 行${added ? '，補上一行' : ''}</small><code>${esc(d.pre.trimStart())}${d.old.trim() ? `<del>${esc(d.old)}</del>` : ''}${d.now ? `<ins>${esc(d.now)}</ins>` : ''}${esc(d.post)}</code>` };
  const box = document.createElement('div'); box.className = 'guess';
  box.innerHTML = `<h3>你是不是想打……？</h3><p>提示：${esc(gs[0].hint)}</p><div>${gs.map((g, k) => `<button data-g="${k}">${row(g)}</button>`).join('')}<button data-g="no">都不是，我自己改</button></div>`;
  $('#msg').append(box);
  box.onclick = e => {
    const b = e.target.closest('[data-g]'); if (!b) return; if (b.dataset.g === 'no') { box.remove(); $('#code').focus(); return }
    const g = gs[b.dataset.g]; ed.set(g.src); ed.mark(g.line, 0);
    say(`<p><b>第 ${g.line} 行改好了</b></p><p>${esc(g.why)}</p><p>${g.ok ? '現在編譯會通過，按「出發」看看走不走得到。' : '這一處沒問題了，不過後面還有別的錯誤，按「出發」繼續找。'}</p><div class="tools"><button id="undo">復原</button></div>`, 'good');
    $('#undo').onclick = () => { ed.set(old); say('<p>已經復原成你原本打的程式。</p>') };
  };
}

/* ---------- 詳細解釋：觀念隨時能看，逐行解釋和測驗過關後才出現 ---------- */
const md = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
function why(i) {
  const X = EXPLAIN[i];
  return `<h3>這一關在學什麼</h3>${X.c.map(p => `<p>${md(p)}</p>`).join('')}` + (done[i] ? `
  <h3>和 Python 對照</h3><div class="pair"><div><b>Python</b><pre>${esc(X.py[0])}</pre></div><div><b>C++</b><pre>${hl(X.py[1])}</pre></div></div>
  <h3>逐行解釋</h3><ol class="steps">${X.steps.map(([a, b]) => `<li><pre>${hl(a)}</pre><p>${md(b)}</p></li>`).join('')}</ol>
  <h3>常見錯誤</h3><ul class="steps">${X.traps.map(([a, b]) => `<li class="x"><pre>${esc(a)}</pre><p>${md(b)}</p></li>`).join('')}</ul>
  <h3>考考自己</h3>${X.qa.map(([q, a]) => `<details><summary><span>${md(q)}</span></summary><p>${md(a)}</p></details>`).join('')}
  <h3>延伸挑戰</h3><p>${md(X.more)}</p>` : '<p class="lock">救出這一關的朋友後，這裡會多出 Python 對照、逐行解釋、常見錯誤和自我測驗。</p>');
}

/* ---------- 關卡畫面 ---------- */
function level(i) {
  view = 'level'; halt(); lv = i; seaI = 0; const L = LEVELS[i]; let shown = 0;
  app.innerHTML = `<header class="bar"><a class="btn" href="#home">海圖</a><h1>${L.name}</h1><span>${DEPTH[i].toLocaleString()} 公尺，第 ${i + 1} / ${LEVELS.length} 關</span>${stars(done[i] || 0)}</header>
  <div class="play"><section class="stage"><div id="sea"></div><div class="hud"><div class="seas" role="group"></div><label for="spd">速度<input id="spd" type="range" min="1" max="3" value="${speed}"></label></div><div id="msg" class="msg" role="status"></div></section>
  <section><div class="brief"><h2>${L.t}</h2><p class="topic">${L.topic}</p>${L.html}</div>
  <div class="work"><div class="ed"></div><div class="tools"><button id="run" class="go">出發</button><button id="hint">提示</button><button id="redo">重來</button></div><ul class="hints"></ul>
  <details id="why"><summary>詳細解釋</summary><div class="why">${why(i)}</div></details>
  <details><summary>diver.h 說明書</summary><dl><dt><code>py.right(n)</code></dt><dd>往右 n 格，不寫就是 1 格。另有 <code>left</code>、<code>up</code>、<code>down</code></dd><dt><code>py.see('r')</code></dt><dd>看右邊那格：<code>'#'</code> 岩石、<code>'.'</code> 水、<code>'P'</code> 珍珠、<code>'F'</code> 朋友、<code>'D'</code> 閘門</dd><dt><code>cout</code></dt><dd>印出來的字會變成 Py 說的話，可以拿來除錯</dd>${L.api ? `<dt><code>${esc(L.api[0])}</code></dt><dd>${esc(L.api[1])}</dd>` : ''}</dl></details></div></section></div>`;
  drawSea(L.seas[0]); dots();
  say(`<p>寫好程式後按「出發」，或按 Ctrl + Enter。${L.seas.length > 1 ? `同一份程式要走得通 ${L.seas.length} 片海域，按數字可以先看地圖。` : ''}</p>`);
  ed = editor($('.ed'), drafts[i] ?? HEAD + L.start, v => { drafts[i] = v; LS.set('drafts', drafts); if ($('#run')?.dataset.on) stop() });
  const stop = () => { halt(); $('#run').textContent = '出發'; delete $('#run').dataset.on; ed.mark(0, 0); drawSea(L.seas[seaI]); dots(); say('<p>停下來了，Py 回到起點。</p>') };
  $('#run').onclick = () => $('#run').dataset.on ? stop() : launch();
  $('.seas').onclick = e => { const b = e.target.closest('[data-sea]'); if (!b) return; if ($('#run').dataset.on) stop(); seaI = +b.dataset.sea; drawSea(L.seas[seaI]); dots(); $(`[data-sea="${seaI}"]`).focus() };
  $('#spd').oninput = e => { speed = +e.target.value; LS.set('speed', speed) };
  const label = () => { $('#hint').textContent = shown < L.hints.length ? `提示 ${shown + 1}` : '看解答'; $('#hint').disabled = shown > L.hints.length };
  const reveal = n => { shown = n; $('.hints').innerHTML = L.hints.slice(0, n).map(h => `<li>${esc(h)}</li>`).join('') + (n > L.hints.length ? '<li>解答已經放進編輯器。讀懂之後按「重來」，自己再寫一次。</li>' : ''); label() };
  label();
  $('#hint').onclick = () => { const n = shown + 1; hintsUsed[i] = Math.max(hintsUsed[i] || 0, n); LS.set('hints', hintsUsed); if (n > L.hints.length) ed.set(HEAD + L.sol); reveal(n) };
  $('#redo').onclick = () => { ed.set(HEAD + L.start); hintsUsed[i] = 0; LS.set('hints', hintsUsed); reveal(0); drawSea(L.seas[seaI]); dots(); say('<p>已經放回原本的程式，提示也重新計算。</p>') };
  scrollTo(0, 0);
}
function route() { if ($('#dlg').open) $('#dlg').close(); const m = location.hash.match(/^#sea-(\d+)$/), i = m ? m[1] - 1 : -1; LEVELS[i] && (done[i] || i <= next()) ? level(i) : home() }
addEventListener('hashchange', route); route();
/* 開發用：在主控台執行 checkAll()，會用解答和初始程式跑過每片海域。 */
window.guessAt = guessAt;
window.checkAll = () => LEVELS.map((L, i) => ({ i: i + 1, name: L.name, sol: L.seas.map(s => sail(HEAD + L.sol, L, s).err?.zh || 'ok').join(' | '), start: L.seas.map(s => sail(HEAD + L.start, L, s).err?.zh || 'ok').join(' | '), widths: L.seas.every(s => s.map.every(r => r.length === s.map[0].length)) }));
}
