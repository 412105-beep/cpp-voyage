/* 猜玩家原本想打什麼。
   做法：在出錯的地方附近產生很多種可能的改法，每一種都真的拿去編譯，只留下有幫助的，再挑最像的前三個。
   TYPO.guess(原始碼, 出錯行, 編譯函式) → [{ src, line, hint, why, ok }]；編譯函式回傳 null 或 { line, zh }。 */
const TYPO = (() => {
  const WORDS = ('int double float char bool void long auto string vector map set pair unique_ptr shared_ptr make_unique if else for while do switch case default break continue return struct class public private protected virtual override const using namespace new delete template typename this true false nullptr static_cast operator main cout cin endl getline sort begin end size push_back pop_back back front move swap max min substr to_string stoi first second count find include '
    + 'py right left up down see pearls sonar note signal currents cargo door openGate closeGate Diver Crate Current step next depth').split(' ');
  const FROM_PY = { True: 'true', False: 'false', None: 'nullptr', elif: 'else if', str: 'string', append: 'push_back', len: 'size', print: 'cout' };
  const FULL = { '；': ';', '，': ',', '（': '(', '）': ')', '｛': '{', '｝': '}', '：': ':', '＜': '<', '＞': '>', '＝': '=', '＋': '+', '－': '-', '！': '!', '．': '.', '。': '.', '“': '"', '”': '"', '‘': "'", '’': "'", '　': ' ', '＃': '#', '＆': '&', '＊': '*', '［': '[', '］': ']' };

  /* 兩個字差幾步：增、刪、改、相鄰對調各算一步，只差大小寫算半步 */
  function dist(a, b) {
    if (a.toLowerCase() === b.toLowerCase()) return .5;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  const near = (a, b) => { if (a === b) return 0; const d = dist(a, b), n = Math.max(a.length, b.length); return d <= .5 || d <= (n <= 3 ? 1 : n <= 5 ? 1.5 : 2) && Math.min(a.length, b.length) > 1 ? d : 0 };

  /* 把註解和字串內容換成空白，位置不變，免得改到裡面的字 */
  const mask = s => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, m => m.replace(/[^\n]/g, ' '));

  // 編譯器先檢查文法，再檢查名稱和型別。從前者進到後者就算有進展，即使行號變小
  const syntax = e => /^(expected|stray|missing|unterminated|character constant)/.test(e.gcc || '');
  function guess(src, line, compile) {
    const L = src.split('\n'), M = mask(src).split('\n'), base = compile(src), out = [], seen = new Set([src]);
    const add = (i, text, cost, hint, why) => { if (text === L[i]) return; const s = [...L.slice(0, i), text, ...L.slice(i + 1)].join('\n'); if (!seen.has(s)) { seen.add(s); out.push({ src: s, line: i + 1, cost, hint, why }) } };
    const at = Math.min(Math.max(line, 1), L.length) - 1; let prev = at - 1; while (prev > 0 && !M[prev].trim()) prev--;
    const spots = [...new Set([at, prev])].filter(i => i >= 0);

    // 檔頭
    if (!/^[ \t]*#\s*include\s*"diver\.h"/m.test(src)) {
      const h = 'py 是從 diver.h 帶進來的，檢查最上面那一行。', w = '自己專案的檔案用雙引號，檔名要一字不差：#include "diver.h"', i = L.findIndex(l => /includ|diver|^\s*[#＃]/i.test(l));
      if (i >= 0) add(i, '#include "diver.h"', .5, h, w); else add(0, '#include "diver.h"\n' + L[0], .5, h, w);
    }
    // 全形符號
    L.forEach((l, i) => { let t = ''; const m = M[i]; for (let j = 0; j < l.length; j++) t += m[j] !== ' ' || l[j] === '　' ? FULL[l[j]] || l[j] : l[j]; add(i, t, .3, '有符號長得很像，但寬度不對。', '中文輸入法打出的是全形符號，編譯器只認得半形。寫程式時切到英文輸入法。') });

    // 名稱拼錯
    const names = new Set(WORDS); for (const m of M.join('\n').matchAll(/[A-Za-z_]\w*/g)) names.add(m[0]);
    const swap = (i, m, w) => L[i].slice(0, m.index) + w + L[i].slice(m.index + m[0].length);
    for (const i of spots) for (const m of M[i].matchAll(/[A-Za-z_]\w*/g)) {
      const w = m[0], known = WORDS.includes(w);
      if (FROM_PY[w]) add(i, swap(i, m, FROM_PY[w]), .4, `${w} 是 Python 的寫法，C++ 用另一個字。`, `Python 的 ${w}，在 C++ 要寫成 ${FROM_PY[w]}。`);
      for (const n of names) { const d = near(w, n); if (!d) continue;
        add(i, swap(i, m, n), d + (known ? 1.5 : 0) + (i === at ? 0 : .6), d === .5 ? `看看 ${w} 的大小寫。` : `${w} 這個名稱怪怪的，數一數少了、多了還是調換了哪個字母。`, d === .5 ? 'C++ 區分大小寫，只差一個大寫也是不同的名稱。' : `編譯器只認得一模一樣的名稱，${w} 和 ${n} 對它來說毫無關係。`);
        // 也可能是另一處（宣告的地方）打錯
        if (!WORDS.includes(n) && !known) M.forEach((x, k) => { if (k !== i) for (const q of x.matchAll(/[A-Za-z_]\w*/g)) if (q[0] === n) add(k, swap(k, q, w), d + 1.2, `第 ${k + 1} 行的 ${n} 和這裡的 ${w} 很像，哪一個才是你要的？`, '宣告和使用的名稱要完全相同，改哪一邊都可以。') }) }
    }

    // main 拼錯時，錯誤不會指到那一行
    if (!/\bmain\b/.test(M.join('\n'))) M.forEach((m, i) => { const x = m.match(/^\s*int\s+(\w+)\s*\(\s*\)/); if (x) add(i, L[i].replace(x[1], 'main'), .4, '程式的起點叫什麼名字？', '每個程式都從 int main() 開始，名稱要一字不差。') });
    // 請 py 做的動作打錯：除了最像的字，也列出其他方向
    for (const m of M[at].matchAll(/\bpy\s*\.\s*(\w+)/g)) if (!WORDS.includes(m[1])) for (const n of ['right', 'left', 'up', 'down', 'see']) { const k = m.index + m[0].length; add(at, L[at].slice(0, k - m[1].length) + n + L[at].slice(k), Math.max(1.8, 2.5 - (n[0] === m[1][0] ? .3 : 0)), 'py 會的動作有 right、left、up、down、see，你想做哪一個？', `py 沒有 ${m[1]} 這個動作，編譯器只認得 diver.h 裡寫好的名稱。`) }

    // 符號
    for (const i of spots) {
      const l = L[i], m = M[i], end = m.trimEnd().length, far = i === at ? 0 : .3, body = l.slice(0, end), tail = l.slice(end);
      const rep = (re, to, cost, hint, why) => { for (const x of m.matchAll(re)) add(i, l.slice(0, x.index) + to + l.slice(x.index + x[0].length), cost + far, hint, why) };
      if (end && !/[;{}:,]$/.test(m.trimEnd())) add(i, body + ';' + tail, .6 + (i === at ? .1 : 0), `看看第 ${i + 1} 行的結尾，指令說完了嗎？`, '每個指令都要用分號結尾。編譯器讀到下一個字才會發現，所以訊息常常指到下一行。');
      if (/\)\s*:?$/.test(m.trimEnd()) || /\belse\s*:?$/.test(m.trimEnd())) add(i, l.slice(0, end).replace(/\s*:$/, '') + ' {' + tail, .9 + far, '這一行後面應該有一個區塊，區塊要用什麼開頭？', 'C++ 用大括號包住區塊，不像 Python 用冒號和縮排。');
      rep(/:(?=\s*$)/g, ';', 1, '結尾的符號是冒號，再看一次。', '冒號和分號在鍵盤上是同一顆鍵，分號不用按 Shift。');
      rep(/,(?=\s*$)/g, ';', 1, '結尾的符號是逗號，再看一次。', '指令用分號結尾，逗號是用來隔開參數的。');
      rep(/,(?=\s*[A-Za-z_]+\()/g, '.', 1.1, '物件和動作之間用的是哪個符號？', '請物件做事用點：py.right(4)。');
      if (/\b(if|while)\b/.test(m)) for (const [to, t] of [['==', 0], ['!=', .1]]) rep(/(?<![=!<>+\-*\/%])=(?![=!<>])/g, to, .5 + t, '條件裡是在比較，還是在放東西進去？', '一個 = 是放進去。比較相等用 ==，比較不相等用 !=。');
      rep(/=!/g, '!=', .5, '「不等於」的兩個符號，順序是什麼？', '不等於寫成 !=，驚嘆號在前。');
      rep(/=>/g, '>=', .5, '「大於等於」的兩個符號，順序是什麼？', '大於等於寫成 >=，等號在後。');
      rep(/=</g, '<=', .5, '「小於等於」的兩個符號，順序是什麼？', '小於等於寫成 <=，等號在後。');
      rep(/->/g, '.', .9, '這個東西是指標，還是物件本身？', '物件用點，指標才用箭頭。'); rep(/\./g, '->', 1, '這個東西是指標，還是物件本身？', '指標要用箭頭 -> 才能拿到裡面的東西，物件才用點。');
      if (/\bcout\b/.test(m)) rep(/>>/g, '<<', .5, '資料往哪個方向流？', 'cout 是輸出，箭頭指向 cout：cout << x。'); if (/\bcin\b/.test(m)) rep(/<</g, '>>', .5, '資料往哪個方向流？', 'cin 是輸入，箭頭指向變數：cin >> x。');
      const n = (s, c) => s.split(c).length - 1, miss = n(m, '(') - n(m, ')');
      if (miss > 0) add(i, body.replace(/\s*([;{]?)$/, (_, e) => ')'.repeat(miss) + (e === '{' ? ' {' : e || ';')) + tail, .5 + far, '數一數左括號和右括號，數量一樣嗎？', '每個左括號都要有對應的右括號。');
      if (miss < 0) { const k = m.lastIndexOf(')'); add(i, l.slice(0, k) + l.slice(k + 1), .7 + far, '數一數左括號和右括號，數量一樣嗎？', '右括號多了一個。') }
      // 引號
      for (const q of l.matchAll(/'((?:\\.|[^'\\]){2,})'/g)) add(i, l.slice(0, q.index) + `"${q[1]}"` + l.slice(q.index + q[0].length), .5 + far, '單引號裡面可以放幾個字元？', '單引號只能放一個字元（char），一串文字要用雙引號。');
      for (const q of l.matchAll(/"(\\?.)"/g)) add(i, l.slice(0, q.index) + `'${q[1]}'` + l.slice(q.index + q[0].length), .6 + far, '這裡要的是一個字元，還是一個字串？', '一個字元（char）要用單引號，雙引號是字串。');
      if (n(l, '"') % 2) for (const k of [...l.matchAll(/(?=[;)]|\s*<<|$)/g)].map(x => x.index).filter(k => k > l.lastIndexOf('"'))) add(i, l.slice(0, k) + '"' + l.slice(k), .8 + far, '字串有開頭，有結尾嗎？', '字串的前後都要有雙引號。');
      if (n(l, "'") % 2) add(i, l.replace(/'(\\?.)(?!')/, "'$1'"), .8 + far, '單引號有成對嗎？', '字元的前後都要有單引號。');
    }
    // 大括號
    const all = M.join(''), open = all.split('{').length - all.split('}').length, last = L.length - 1;
    if (open > 0) add(last, (L[last] ? L[last] + '\n' : '') + '}', .7, '數一數左大括號和右大括號，數量一樣嗎？', '每個 { 都要有對應的 }。最後少一個時，錯誤通常指到檔案結尾。');
    M.forEach((m, i) => { if (/^\s*}\s*$/.test(m) && L.slice(0, i).some(l => /^\s*(class|struct)\b/.test(l)) && /^}/.test(m)) add(i, L[i].replace('}', '};'), .8, `第 ${i + 1} 行是類別的結尾，還少了什麼？`, 'class 和 struct 的最後一個 } 後面要有分號，函式則不用。') });
    // 編譯得過，但很可能打錯的寫法
    if (!base) { out.length = 0; seen.clear(); seen.add(src); M.forEach((m, i) => {
      const l = L[i], a = m.match(/\b(if|while)\s*\(.*[^=!<>+\-*/%]=(?!=)/), b = m.match(/^\s*(if|while|for)\s*\(.*\)\s*;\s*\{?\s*$/);
      if (a) { const k = a.index + a[0].length; add(i, l.slice(0, k - 1) + '==' + l.slice(k), .5, `第 ${i + 1} 行的條件裡，是在比較，還是在放東西進去？`, '一個等號是放進去，兩個等號才是比較。寫錯不會有錯誤訊息，是很有名的陷阱。') }
      if (b) add(i, l.replace(/\s*;\s*(\{?)\s*$/, ' $1').trimEnd(), .6, `第 ${i + 1} 行的結尾多了什麼嗎？`, `${b[1]} 的小括號後面加分號，等於它的內容是空的。`);
    }) }

    out.sort((a, b) => a.cost - b.cost); const good = [];
    for (const g of out.slice(0, 160)) {
      const e = compile(g.src), word = base?.zh.match(/「(\w+)」/)?.[1];
      if (!e) g.ok = true; else if (!base || !(syntax(base) && !syntax(e) && g.line >= base.line - 3 || e.line > base.line && g.line >= base.line - 3 || e.line === base.line && e.zh !== base.zh && word && !e.zh.includes(`「${word}」`) && g.line === base.line)) continue;
      good.push(g);
    }
    good.sort((a, b) => !!b.ok - !!a.ok || a.cost - b.cost);
    return good.filter(g => g.cost <= good[0].cost + 1.7).slice(0, 3);
  }
  /* 找出兩行之間改動的部分，畫面用來標色 */
  function diff(a, b) { let s = 0, e = 0; while (s < a.length && a[s] === b[s]) s++; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++; return { pre: b.slice(0, s), old: a.slice(s, a.length - e), now: b.slice(s, b.length - e), post: b.slice(b.length - e) } }
  return { guess, diff };
})();
