/* 教學用 C++ 直譯器：詞法分析 → 語法分析 → 靜態型別檢查並編成閉包 → 執行並記錄每一步的記憶體。
   支援的是 C++ 的教學子集，不是完整標準。用法：CPP.run(原始碼, 標準輸入, {trace:true}) */
const CPP = (() => {
  class CE extends Error { constructor(line, zh, gcc) { super(zh); this.line = line; this.zh = zh; this.gcc = gcc || '' } }
  class RE extends CE { }

  const enc = s => unescape(encodeURIComponent(s));
  const dec = s => { try { return new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0))) } catch { return s } };

  /* ---------- 詞法 ---------- */
  const OPS = ['<<=', '>>=', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::', ...'+-*/%<>=!&|^~?:;,.(){}[]'];
  const ESC = { n: '\n', t: '\t', '0': '\0', '\\': '\\', "'": "'", '"': '"', r: '\r' };
  function lex(src) {
    const out = [], inc = new Set(); let i = 0, line = 1, using = false;
    while (i < src.length) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue }
      if (/\s/.test(c)) { i++; continue }
      if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue }
      if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2); if (e < 0) throw new CE(line, '註解 /* 沒有用 */ 結尾', 'unterminated comment'); line += src.slice(i, e).split('\n').length - 1; i = e + 2; continue }
      if (c === '#') {
        let e = src.indexOf('\n', i); if (e < 0) e = src.length;
        const d = src.slice(i, e), m = d.match(/^#\s*include\s*[<"]([\w./+]+)[>"]/);
        if (m) inc.add(m[1]); else if (!/^#\s*pragma/.test(d)) throw new CE(line, /include/.test(d) ? '#include 的寫法是 #include <iostream>，檔名要用 < > 包起來' : '這個學習引擎只支援 #include 這種前置指令', /include/.test(d) ? '#include expects "FILENAME" or <FILENAME>' : '');
        i = e; continue
      }
      if (/[A-Za-z_]/.test(c)) { let j = i; while (/\w/.test(src[j] || '')) j++; out.push({ t: 'id', v: src.slice(i, j), line }); i = j; continue }
      if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] || ''))) {
        const m = src.slice(i).match(/^(0x[\da-fA-F]+|\d[\d']*(\.\d*)?([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)([uUlLfF]*)/), raw = m[1].replace(/'/g, '');
        const dbl = !/^0x/.test(raw) && /[.eE]/.test(raw), suf = m[5].toLowerCase(), v = Number(raw);
        if (/[A-Za-z_]/.test(src[i + m[0].length] || '')) throw new CE(line, `名稱不能用數字開頭（${src.slice(i).match(/^\w+/)[0]}）`, 'invalid suffix on integer constant');
        out.push({ t: 'num', v, k: dbl ? (suf === 'f' ? 'float' : 'double') : suf.includes('u') ? 'size' : suf.includes('l') || Math.abs(v) > 2147483647 ? 'll' : 'int', line }); i += m[0].length; continue
      }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (src[j] !== c) {
          if (j >= src.length || src[j] === '\n') throw new CE(line, c === '"' ? '字串少了結尾的雙引號 "' : "字元少了結尾的單引號 '", `missing terminating ${c} character`);
          if (src[j] === '\\') { s += ESC[src[j + 1]] ?? src[j + 1]; j += 2 } else s += src[j++];
        }
        const b = enc(s);
        if (c === "'" && b.length !== 1) throw new CE(line, "單引號只能放一個字元（char）。字串要用雙引號，這點跟 Python 不同！", 'character constant too long for its type');
        out.push({ t: c === '"' ? 'str' : 'chr', v: c === '"' ? b : b.charCodeAt(0), line }); i = j + 1; continue
      }
      const op = OPS.find(o => src.startsWith(o, i));
      if (op) { out.push({ t: 'op', v: op, line }); i += op.length; continue }
      throw new CE(line, /[；，（）｛｝“”‘’：＜＞＝＋　]/.test(c) ? `這裡用了全形符號「${c}」，請切換成英文輸入法重打` : `看不懂的字元「${c}」`, `stray '${c}' in program`);
    }
    const r = [];
    for (let k = 0; k < out.length; k++) {
      const a = out[k];
      if (a.v === 'std' && a.t === 'id' && out[k + 1]?.v === '::' && out[k + 2]) { r.push({ ...out[k + 2], std: true }); k += 2; continue }
      if (a.v === 'using' && out[k + 1]?.v === 'namespace') {
        if (out[k + 2]?.v !== 'std' || out[k + 3]?.v !== ';') throw new CE(a.line, "using namespace std 後面少了分號 ;", "expected ';'");
        using = true; k += 3; continue
      }
      r.push(a);
    }
    r.push({ t: 'eof', v: '檔案結尾', line });
    return { toks: r, inc, using };
  }

  /* ---------- 名稱與標頭檔 ---------- */
  const HDR = { cout: 'iostream', cin: 'iostream', endl: 'iostream', cerr: 'iostream', ostream: 'iostream', istream: 'iostream', vector: 'vector', map: 'map', unordered_map: 'unordered_map', set: 'set', unordered_set: 'unordered_set', unique_ptr: 'memory', shared_ptr: 'memory', make_unique: 'memory', make_shared: 'memory', sort: 'algorithm', reverse: 'algorithm', count: 'algorithm', find: 'algorithm', count_if: 'algorithm', find_if: 'algorithm', max_element: 'algorithm', min_element: 'algorithm', accumulate: 'numeric', setprecision: 'iomanip', setw: 'iomanip', sqrt: 'cmath', pow: 'cmath', floor: 'cmath', ceil: 'cmath', round: 'cmath' };
  const STDT = new Set(['string', 'vector', 'map', 'unordered_map', 'set', 'unordered_set', 'pair', 'unique_ptr', 'shared_ptr', 'ostream', 'istream']);
  const STDF = new Set([...Object.keys(HDR).filter(k => !STDT.has(k)), 'getline', 'max', 'min', 'swap', 'abs', 'to_string', 'stoi', 'stod', 'make_pair', 'move', 'fixed', 'boolalpha', 'left', 'right', 'toupper', 'tolower', 'isdigit', 'isalpha', 'isupper', 'islower', 'isspace']);
  const PRIM = new Set(['int', 'double', 'float', 'char', 'bool', 'void', 'long', 'short', 'unsigned', 'signed', 'size_t', 'auto']);
  const NOSUP = { try: '例外處理', throw: '例外處理', catch: '例外處理', enum: 'enum', goto: 'goto', union: 'union', namespace: '自訂 namespace', typedef: 'typedef', friend: 'friend', deque: 'deque', stack: 'std::stack', queue: 'std::queue', function: 'std::function', array: 'std::array', tuple: 'std::tuple' };

  /* ---------- 語法 ---------- */
  function parse(src) {
    const { toks, inc, using } = lex(src); let p = 0, order = 0;
    const classes = new Set(), tps = new Set(), tfn = new Set();
    const cur = () => toks[p], at = v => cur().v === v && cur().t !== 'str' && cur().t !== 'chr', peek = (n = 1) => toks[Math.min(p + n, toks.length - 1)];
    const eat = v => at(v) ? toks[p++] : null;
    const need = (v, why) => {
      if (at(v)) return toks[p++];
      const pr = toks[p - 1] || cur();
      if (v === ';') throw new CE(pr.line, `「${pr.t === 'str' ? '"' + dec(pr.v) + '"' : pr.v}」後面少了分號 ;`, `expected ';' before '${cur().v}'`);
      throw new CE(v === '}' || cur().t === 'eof' ? pr.line : cur().line, why || `這裡應該要有「${v}」，卻看到「${cur().v}」`, `expected '${v}' before '${cur().v}'`);
    };
    const ident = () => { const t = cur(); if (t.t !== 'id') throw new CE(t.line, `這裡需要一個名稱，卻看到「${t.v}」`, `expected unqualified-id before '${t.v}'`); p++; return t.v };
    const stdOK = t => {
      if (!t.std && !using) throw new CE(t.line, `找不到 ${t.v}。它住在 std 裡：寫成 std::${t.v}，或在最上面加 using namespace std;`, `'${t.v}' was not declared in this scope; did you mean 'std::${t.v}'?`);
      const h = HDR[t.v]; if (h && !inc.has(h) && !inc.has('bits/stdc++.h')) throw new CE(t.line, `要用 ${t.v}，請先在最上面寫 #include <${h}>`, `'${t.v}' was not declared in this scope`);
    };
    const closeA = () => { if (at('>>')) { toks[p] = { ...cur(), v: '>' }; return } need('>') };
    const typeTok = t => t.t === 'id' && (PRIM.has(t.v) || STDT.has(t.v) || classes.has(t.v) || tps.has(t.v) || t.v === 'const' || t.v === 'constexpr' || t.v === 'static');
    function type() {
      const te = { line: cur().line, const: false, ptr: 0, args: [] };
      while (at('const') || at('constexpr') || at('static')) { if (cur().v !== 'static') te.const = true; p++ }
      const t = cur();
      if (t.t !== 'id' || !typeTok(t)) {
        if (NOSUP[t.v]) throw new CE(t.line, `這個學習引擎還不支援 ${NOSUP[t.v]}（真正的 C++ 有）`);
        throw new CE(t.line, `「${t.v}」不是認識的型別`, `'${t.v}' does not name a type`);
      }
      p++;
      if (['long', 'short', 'unsigned', 'signed'].includes(t.v)) {
        const w = [t.v]; while (['long', 'int', 'short', 'unsigned', 'signed', 'double', 'char'].includes(cur().v)) w.push(toks[p++].v);
        te.base = w.includes('double') ? 'double' : w.includes('unsigned') ? 'size_t' : w.includes('long') ? 'll' : 'int';
      } else te.base = t.v;
      if (STDT.has(t.v) && !classes.has(t.v)) stdOK(t);
      if (at('<') && !PRIM.has(t.v)) { p++; do te.args.push(type()); while (eat(',')); closeA() }
      if (eat('const')) te.const = true;
      while (at('*')) { p++; te.ptr++; if (eat('const')) te.cptr = true }
      if (eat('&')) te.ref = true; else if (eat('&&')) te.ref = te.rref = true;
      return te;
    }
    function isDecl() {
      if (!typeTok(cur())) return false;
      if (['const', 'constexpr', 'static', 'auto'].includes(cur().v)) return true;
      const s = p, bak = toks.slice(p, p + 40);
      let r = false;
      try { type(); r = cur().t === 'id' && !['operator'].includes(cur().v) || PRIM.has(toks[s].v) && !at('(') && !at('{') } catch (e) { if (/include|std/.test(e.zh || '')) throw e }
      bak.forEach((t, i) => toks[s + i] = t); p = s; return r;
    }
    function params() {
      need('('); const ps = [];
      if (!at(')')) do {
        const te = type(); let name = ''; if (cur().t === 'id') name = ident();
        if (eat('[')) { if (!at(']')) expr(); need(']'); te.ptr++ }
        ps.push({ te, name, def: eat('=') ? asg() : null });
      } while (eat(','));
      need(')'); return ps;
    }
    const block = () => { const line = need('{').line, l = []; while (!at('}')) { if (cur().t === 'eof') throw new CE(line, '這個 { 沒有對應的 }', "expected '}' at end of input"); l.push(stmt()) } const end = toks[p++].line; return { k: 'block', l, line, end } };
    function declr(te) {
      const ds = [];
      do {
        const line = cur().line, t2 = { ...te };
        if (ds.length) { t2.ptr = 0; t2.ref = false; while (eat('*')) t2.ptr++; if (eat('&')) t2.ref = true }
        if (at('[') && te.base === 'auto') { p++; const names = []; do names.push(ident()); while (eat(',')); need(']'); need('='); ds.push({ te: t2, names, init: expr(), line }); continue }
        const name = ident(), d = { te: t2, name, line, dims: [] };
        while (eat('[')) { d.dims.push(at(']') ? null : expr()); need(']') }
        if (eat('=')) d.init = at('{') ? list() : asg(); else if (at('{')) { d.init = list(); d.brace = true } else if (eat('(')) { d.args = args(')') }
        ds.push(d);
      } while (eat(','));
      return ds;
    }
    const args = end => { const a = []; if (!at(end)) do a.push(at('{') ? list() : asg()); while (eat(',')); need(end); return a };
    const list = () => { const line = need('{').line, items = []; while (!at('}')) { items.push(at('{') ? list() : asg()); if (!eat(',')) break } need('}'); return { k: 'list', items, line } };
    function stmt() {
      const t = cur(), line = t.line;
      if (at('{')) return block();
      if (eat(';')) return { k: 'empty', line };
      if (t.t === 'id') switch (t.v) {
        case 'if': { p++; if (!at('(')) throw new CE(line, 'C++ 的 if 條件一定要用小括號 ( ) 包起來', "expected '(' before '" + cur().v + "'"); p++; const c = expr(); need(')'); if (at(':')) throw new CE(line, 'C++ 的 if 後面不用冒號，改用大括號 { }', "expected primary-expression before ':'"); const a = stmt(); return { k: 'if', c, a, b: eat('else') ? stmt() : null, line } }
        case 'while': { p++; need('('); const c = expr(); need(')'); return { k: 'while', c, b: stmt(), line } }
        case 'do': { p++; const b = stmt(); need('while'); need('('); const c = expr(); need(')'); need(';'); return { k: 'do', c, b, line } }
        case 'for': {
          p++; need('('); let init = null;
          if (isDecl()) {
            const te = type(), s = p; let names = null, name = null;
            if (eat('[')) { names = []; do names.push(ident()); while (eat(',')); need(']') } else name = ident();
            if (eat(':')) { const e = at('{') ? list() : expr(); need(')'); return { k: 'rfor', te, name, names, e, b: stmt(), line } }
            p = s; init = { k: 'var', ds: declr(te), line };
          } else if (!at(';')) init = { k: 'expr', e: expr(), line };
          if (cur().v === 'in') throw new CE(line, 'C++ 沒有 for…in，要寫成 for (int x : 容器)', "expected ':' before 'in'");
          need(';'); const c = at(';') ? null : expr(); need(';'); const u = at(')') ? null : expr(); need(')');
          return { k: 'for', init, c, u, b: stmt(), line }
        }
        case 'switch': {
          p++; need('('); const e = expr(); need(')'); need('{'); const cs = [];
          while (!eat('}')) {
            if (eat('case')) { const v = tern(); need(':'); cs.push({ v, l: [] }) } else if (eat('default')) { need(':'); cs.push({ v: null, l: [] }) }
            else { if (!cs.length) throw new CE(cur().line, 'switch 裡要先寫 case'); cs[cs.length - 1].l.push(stmt()) }
          } return { k: 'switch', e, cs, line }
        }
        case 'return': { p++; const e = at(';') ? null : at('{') ? list() : expr(); need(';'); return { k: 'return', e, line } }
        case 'break': case 'continue': p++; need(';'); return { k: t.v, line };
        case 'else': throw new CE(line, 'else 前面找不到對應的 if（檢查大括號或多餘的分號）', "'else' without a previous 'if'");
        case 'elif': throw new CE(line, 'C++ 沒有 elif，要寫 else if', "'elif' was not declared in this scope");
        case 'def': throw new CE(line, 'def 是 Python 的寫法。C++ 函式要寫「回傳型別 名稱(參數)」', "'def' does not name a type");
        case 'struct': case 'class': throw new CE(line, '請把 struct / class 寫在 main 外面');
      }
      if (NOSUP[t.v] && t.t === 'id' && peek().t !== 'op') throw new CE(line, `這個學習引擎還不支援 ${NOSUP[t.v]}（真正的 C++ 有）`);
      if (isDecl()) { const ds = declr(type()); need(';'); return { k: 'var', ds, line } }
      const e = expr();
      if (e.k === 'id' && cur().t === 'id') throw new CE(line, `「${e.name}」不是認識的型別或指令`, `'${e.name}' was not declared in this scope`);
      need(';'); return { k: 'expr', e, line };
    }
    const expr = () => { let e = asg(); while (at(',')) { const line = toks[p++].line; e = { k: 'comma', a: e, b: asg(), line } } return e };
    function asg() {
      const a = tern(), t = cur();
      if (t.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) { p++; return { k: 'asg', op: t.v, a, b: at('{') ? list() : asg(), line: t.line } }
      return a;
    }
    function tern() { const c = bin(0); if (at('?')) { const line = toks[p++].line, a = asg(); need(':'); return { k: 'cond', c, a, b: asg(), line } } return c }
    const LV = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    function bin(l) {
      if (l === LV.length) return un();
      let a = bin(l + 1);
      for (;;) {
        const t = cur();
        if (t.t === 'id' && ((l === 0 && t.v === 'or') || (l === 1 && t.v === 'and'))) t.v = l ? '&&' : '||', t.t = 'op';
        if (t.t !== 'op' || !LV[l].includes(t.v)) return a;
        p++; if (t.v === '*' && at('*')) throw new CE(t.line, 'C++ 沒有 ** 次方運算，用 pow(a, b) 或自己乘', "invalid type argument of unary '*'");
        if (t.v === '/' && at('/')) throw new CE(t.line, 'C++ 沒有 //');
        a = { k: 'bin', op: t.v, a, b: bin(l + 1), line: t.line };
      }
    }
    function un() {
      const t = cur(), line = t.line;
      if (t.t === 'op' && ['-', '+', '!', '~', '*', '&', '++', '--'].includes(t.v)) { p++; return { k: 'un', op: t.v, a: un(), line } }
      if (t.t === 'id') {
        if (t.v === 'not') { p++; return { k: 'un', op: '!', a: un(), line } }
        if (t.v === 'new') {
          p++; const te = type();
          if (eat('[')) { const n = expr(); need(']'); let init = null; if (at('{')) init = list(); if (at('(')) { p++; need(')'); init = { k: 'list', items: [], line } } return { k: 'new', te, n, init, line } }
          if (at('{')) return { k: 'new', te, args: list().items, brace: true, line };
          return { k: 'new', te, args: eat('(') ? args(')') : null, line };
        }
        if (t.v === 'delete') { p++; let arr = false; if (eat('[')) { need(']'); arr = true } return { k: 'del', arr, a: un(), line } }
        if (t.v === 'sizeof') { p++; need('('); let r; if (typeTok(cur())) r = { k: 'sizeof', te: type(), line }; else r = { k: 'sizeof', e: expr(), line }; need(')'); return r }
      }
      return post();
    }
    function post() {
      let e = prim();
      for (;;) {
        const line = cur().line;
        if (eat('(')) e = { k: 'call', f: e, args: args(')'), line };
        else if (eat('[')) { const i = expr(); if (at(':')) throw new CE(line, 'C++ 沒有切片 [a:b]，字串可用 substr(起點, 長度)', "expected ']' before ':'"); need(']'); e = { k: 'idx', a: e, i, line } }
        else if (at('.') || at('->')) { const arrow = toks[p++].v === '->'; e = { k: 'mem', o: e, name: ident(), arrow, line } }
        else if (at('++') || at('--')) e = { k: 'post', op: toks[p++].v, a: e, line };
        else return e;
      }
    }
    function prim() {
      const t = cur(), line = t.line;
      if (t.t === 'num') { p++; return { k: 'num', v: t.v, t: t.k, line } }
      if (t.t === 'str') { p++; let v = t.v; while (cur().t === 'str') v += toks[p++].v; return { k: 'str', v, line } }
      if (t.t === 'chr') { p++; return { k: 'chr', v: t.v, line } }
      if (eat('(')) { const e = expr(); need(')'); return e }
      if (at('[')) {
        p++; let mode = '', caps = [];
        while (!at(']')) { if (at('&') && [']', ','].includes(peek().v)) { p++; mode = '&' } else if (at('=')) { p++; mode = '=' } else { const r = !!eat('&'); caps.push({ name: ident(), r }) } if (!eat(',')) break }
        need(']'); const ps = at('(') ? params() : []; eat('mutable'); const ret = eat('->') ? type() : null; return { k: 'lam', mode, caps, ps, ret, body: block(), line };
      }
      if (t.t === 'id') {
        if (t.v === 'true' || t.v === 'false') { p++; return { k: 'bool', v: t.v === 'true' ? 1 : 0, line } }
        if (t.v === 'True' || t.v === 'False') throw new CE(line, `C++ 的布林值是小寫：${t.v.toLowerCase()}`, `'${t.v}' was not declared in this scope`);
        if (t.v === 'None') throw new CE(line, 'None 是 Python 的寫法，C++ 的空指標是 nullptr', "'None' was not declared in this scope");
        if (t.v === 'nullptr') { p++; return { k: 'null', line } }
        if (t.v === 'this') { p++; return { k: 'this', line } }
        if (['static_cast', 'make_unique', 'make_shared'].includes(t.v)) {
          p++; if (t.v !== 'static_cast') stdOK(t); need('<'); const te = type(); closeA(); need('('); const a = args(')');
          return t.v === 'static_cast' ? { k: 'cast', te, e: a[0], line } : { k: t.v, te, args: a, line };
        }
        if (t.v === 'string' && peek().v === '::' && peek(2).v === 'npos') { p += 3; return { k: 'npos', line } }
        if (classes.has(t.v) && peek().v === '::') { p += 2; return { k: 'id', name: ident(), q: t.v, line } }
        if (typeTok(t)) {
          const te = type();
          if (at('{')) return { k: 'ctor', te, args: list().items, brace: true, line };
          if (eat('(')) return { k: 'ctor', te, args: args(')'), line };
          throw new CE(line, `型別「${t.v}」不能單獨當成值使用`, `expected primary-expression before '${cur().v}'`);
        }
        p++;
        if (tfn.has(t.v) && at('<')) { p++; const targs = [type()]; while (eat(',')) targs.push(type()); closeA(); return { k: 'id', name: t.v, targs, line } }
        return { k: 'id', name: t.v, std: t.std, tok: t, line };
      }
      throw new CE(t.t === 'eof' ? toks[p - 1].line : line, t.v === ';' || t.v === ')' ? `「${t.v}」前面好像少寫了一個值` : `這裡不應該出現「${t.v}」`, `expected primary-expression before '${t.v}'`);
    }
    const opname = () => { p++; if (eat('(')) { need(')'); return 'operator()' } if (eat('[')) { need(']'); return 'operator[]' } return 'operator' + toks[p++].v };
    function fnTail(f) {
      for (;;) { if (eat('const')) f.cm = true; else if (eat('override')) f.ovr = true; else if (eat('noexcept') || eat('final')); else break }
      if (eat('=')) { const w = toks[p++]; if (w.v === '0' || w.v === 0) f.pure = true; else if (w.v === 'delete') f.del = true; else f.dflt = true; need(';'); return f }
      if (f.ctor && eat(':')) { f.inits = []; do { const line = cur().line, name = ident(); while (at('<')) { p++; type(); closeA() } const br = at('{'); f.inits.push({ name, line, args: br ? list().items : (need('('), args(')')) }) } while (eat(',')) }
      if (at('{')) f.body = block(); else need(';');
      return f;
    }
    function cls(tp) {
      const isS = toks[p++].v === 'struct', line = cur().line, name = ident(); classes.add(name);
      const c = { k: 'class', name, isS, line, fields: [], fns: [], tp, order: order++ };
      eat('final');
      if (eat(':')) { c.bacc = isS ? 'public' : 'private'; if (['public', 'private', 'protected'].includes(cur().v)) c.bacc = toks[p++].v; c.base = type() }
      need('{'); let acc = isS ? 'public' : 'private';
      while (!at('}')) {
        const t = cur(); if (t.t === 'eof') throw new CE(line, `${name} 的 { 沒有對應的 }`, "expected '}' at end of input");
        if (['public', 'private', 'protected'].includes(t.v)) { p++; need(':'); acc = t.v; continue }
        let virt = false; while (at('virtual') || at('explicit')) { if (toks[p++].v === 'virtual') virt = true }
        const base = { k: 'fn', acc, virt, line: cur().line, order: c.order };
        if (eat('~')) { ident(); need('('); need(')'); c.fns.push(fnTail({ ...base, name: '~', dtor: true, params: [], ret: null })); continue }
        if (at(name) && peek().v === '(') { p++; const ps = params(); c.fns.push(fnTail({ ...base, name, ctor: true, params: ps, ret: null })); continue }
        const te = type();
        if (at('operator') || peek().v === '(') { const nm = at('operator') ? opname() : ident(); const ps = params(); c.fns.push(fnTail({ ...base, name: nm, params: ps, ret: te })); continue }
        for (const d of declr(te)) c.fields.push({ ...d, acc }); need(';');
      }
      p++; if (!at(';')) throw new CE(toks[p - 1].line, `${isS ? 'struct' : 'class'} 的 } 後面要加分號 ;（函式就不用）`, `expected ';' after ${isS ? 'struct' : 'class'} definition`); p++;
      return c;
    }
    const top = [];
    while (cur().t !== 'eof') {
      let tp = null; const line = cur().line;
      if (eat(';')) continue;
      if (eat('template')) { need('<'); tp = []; do { if (!eat('typename') && !eat('class')) throw new CE(line, 'template 裡要寫 typename T'); const n = ident(); tp.push(n); tps.add(n) } while (eat(',')); closeA() }
      if (at('class') || at('struct')) { top.push(cls(tp)); continue }
      if (at('def')) throw new CE(line, 'def 是 Python 的寫法。C++ 函式要寫「回傳型別 名稱(參數)」', "'def' does not name a type");
      const t0 = cur();
      if (!typeTok(t0) && t0.t === 'id' && !NOSUP[t0.v]) {
        if (peek().v === '(' && toks.slice(p).some(x => x.v === '{')) throw new CE(line, `函式「${t0.v}」前面少了回傳型別，例如 int ${t0.v}(…) 或 void ${t0.v}(…)`, 'ISO C++ forbids declaration with no type');
        if (peek().t === 'op') throw new CE(line, 'C++ 的指令必須寫在函式裡，程式從 int main() { } 開始跑', `'${t0.v}' does not name a type`);
      }
      const te = type(); let q = null, name;
      if (classes.has(cur().v) && peek().v === '::') { q = ident(); p++ }
      if (at('operator')) name = opname(); else {
        name = cur().v;
        if (peek().v !== '(' || (cur().t === 'id' && peek().v === '(' && peek(2).v !== ')' && !typeTok(peek(2)))) { const ds = declr(te); need(';'); top.push({ k: 'var', ds, line, order: order++ }); continue }
        ident();
      }
      if (tp) tfn.add(name);
      const f = fnTail({ k: 'fn', name, q, ret: te, params: params(), line, tp, order: order++ }); f.proto = !f.body; top.push(f);
    }
    return { top, inc, using, stdOK };
  }

  /* ---------- 型別 ---------- */
  const T = k => ({ k }), INT = T('int'), DBL = T('double'), BOOL = T('bool'), CHAR = T('char'), LL = T('ll'), SIZE = T('size'), STR = T('str'), CSTR = T('cstr'), VOID = T('void'), OS = T('os'), IS = T('is'), MANIP = T('manip'), NUL = T('null'), AUTO = T('auto');
  const NM = { ll: 'long long', size: 'size_t', str: 'string', cstr: 'const char*', os: 'ostream', is: 'istream', null: 'nullptr_t', lam: 'lambda', list: '{ }' };
  const ts = t => { switch (t.k) { case 'vec': return `vector<${ts(t.e)}>`; case 'arr': return `${ts(t.e)}[${t.n}]`; case 'ptr': return (t.c ? 'const ' : '') + ts(t.e) + '*'; case 'uptr': return `unique_ptr<${ts(t.e)}>`; case 'sptr': return `shared_ptr<${ts(t.e)}>`; case 'map': return `${t.u ? 'unordered_' : ''}map<${ts(t.K)}, ${ts(t.V)}>`; case 'set': return `${t.u ? 'unordered_' : ''}set<${ts(t.e)}>`; case 'pair': return `pair<${ts(t.a)}, ${ts(t.b)}>`; case 'cls': return t.d.name; default: return NM[t.k] || t.k } };
  const same = (a, b) => a === b || (a.k === b.k && (a.k === 'cls' ? a.d === b.d : a.k === 'ptr' ? same(a.e, b.e) : a.k === 'lam' ? false : ts(a) === ts(b)));
  const isInt = t => ['int', 'll', 'size', 'char', 'bool'].includes(t.k), isFl = t => t.k === 'double' || t.k === 'float', isNum = t => isInt(t) || isFl(t);
  const derives = (d, b) => { while (d) { if (d === b) return true; d = d.base } return false };
  const SZ = { int: 4, float: 4, double: 8, char: 1, bool: 1, ll: 8, size: 8, ptr: 8, uptr: 8, sptr: 16, str: 32, vec: 24, map: 48, set: 48, lam: 8, cstr: 8, os: 8, is: 8 };
  const allF = d => d ? [...allF(d.base), ...d.fields] : [];
  const lay = t => {
    if (t.k === 'arr') { const [s, a] = lay(t.e); return [s * t.n, a] }
    if (t.k === 'cls' || t.k === 'pair') {
      const fs = t.k === 'pair' ? [t.a, t.b] : allF(t.d).map(f => f.t); let o = 0, m = 1;
      if (t.k === 'cls' && t.d.hasV) { o = 8; m = 8 }
      for (const f of fs) { const [s, a] = lay(f); o = Math.ceil(o / a) * a + s; m = Math.max(m, a) }
      return [Math.max(1, Math.ceil(o / m) * m), m]
    }
    const s = SZ[t.k] || 8; return [s, Math.min(s, 8)];
  };
  const sizeOf = t => lay(t)[0];

  function run(src, stdin = '', opt = {}) {
    const warns = [], R = { out: '', inp: enc(stdin), ip: 0, isOK: true, line: 0, steps: 0, stack: [], sp: 0x7ffe40, hp: 0x5000, heap: [], G: [], gvis: [], trace: [], fmt: { prec: 6, fixed: false, w: 0, ba: false, left: false } };
    const warn = (line, zh) => { if (warns.length < 12 && !warns.some(w => w.line === line && w.zh === zh)) warns.push({ line, zh }) };
    const rte = (zh, gcc) => { throw new RE(R.line, zh, gcc) };
    const MAXS = opt.max || 400000;

    /* ---------- 記憶體 ---------- */
    const mk = (t, v, un) => { const c = { t, v, a: 0, live: true }; if (un) c.un = true; return c };
    const halloc = n => { const a = R.hp; R.hp += Math.max(16, Math.ceil(n / 16) * 16); return a };
    function place(c, a) {
      c.a = a; const v = c.v, t = c.t;
      if (!v) return c;
      if (t.k === 'cls') { let o = v.cls.hasV ? 8 : 0; for (const f of allF(v.cls)) { const x = v.f[f.name]; if (!x) continue; const [s, al] = lay(f.t); o = Math.ceil(o / al) * al; place(x, a + o); o += s } }
      else if (t.k === 'pair') { place(v.f.first, a); place(v.f.second, a + Math.ceil(sizeOf(t.a) / lay(t.b)[1]) * lay(t.b)[1]) }
      else if (t.k === 'arr') v.items.forEach((x, i) => place(x, a + i * sizeOf(t.e)));
      else if (t.k === 'vec') grow(v, t);
      return c;
    }
    function grow(v, t) {
      const n = v.items.length, s = sizeOf(t.e);
      if (n > (v.cap || 0)) { v.cap = v.cap ? Math.max(n, v.cap * 2) : n; v.base = halloc(v.cap * s) }
      v.items.forEach((x, i) => { x.own = v.items; if (x.a !== v.base + i * s || x.v?.f) place(x, v.base + i * s) });
    }
    const stk = c => { const [s, a] = lay(c.t); R.sp = Math.floor((R.sp - s) / a) * a; return place(c, R.sp) };
    const items = (t, vs) => { const a = vs.map(v => mk(t, v)); a.forEach(c => c.own = a); return a };
    function copy(t, v) {
      if (v == null || typeof v !== 'object') return v;
      switch (t.k) {
        case 'vec': case 'arr': case 'set': return { items: items(t.e, v.items.map(c => copy(t.e, c.v))) };
        case 'map': return { items: v.items.map(c => mk(c.t, copy(c.t, c.v))) };
        case 'pair': return { f: { first: mk(t.a, copy(t.a, v.f.first.v)), second: mk(t.b, copy(t.b, v.f.second.v)) } };
        case 'cls': { const f = {}; for (const x of allF(t.d)) { const s = v.f[x.name]; f[x.name] = x.ref ? s : mk(x.t, copy(x.t, s.v), s.un) } return { cls: t.d, f } }
        case 'sptr': if (v.c) v.c.n++; return { c: v.c };
        default: return v;
      }
    }
    const kill = c => { c.live = false; const v = c.v; if (v && typeof v === 'object') { if (v.f && c.t.k !== 'ptr') for (const k in v.f) { if (!(c.t.d && allF(c.t.d).find(x => x.name === k)?.ref)) kill(v.f[k]) } else if (v.items) v.items.forEach(kill) } };
    function fin(t, v) {
      if (!v || typeof v !== 'object') return;
      if (t.k === 'cls') {
        const chain = []; for (let d = t.d; d; d = d.base) chain.push(d);
        const c = mk(t, v); place(c, v.f[Object.keys(v.f)[0]]?.a || 0);
        for (const d of chain) { v.cls = d; if (d.dtor?.body) invoke(d.dtor, [], c); for (const f of [...d.fields].reverse()) if (!f.ref) fin(f.t, v.f[f.name]?.v) }
      } else if (t.k === 'vec' || t.k === 'arr' || t.k === 'set' || t.k === 'map') v.items.forEach(c => fin(c.t, c.v));
      else if (t.k === 'pair') { fin(t.a, v.f.first.v); fin(t.b, v.f.second.v) }
      else if (t.k === 'uptr') { if (v.p) { const q = v.p; v.p = null; release(q, t.e) } }
      else if (t.k === 'sptr') { if (v.c) { const q = v.c; v.c = null; if (--q.n === 0) release(q.p, t.e) } }
    }
    const dynT = (c, t) => c.v?.cls && t.k === 'cls' && t.d.dtor?.virt ? { k: 'cls', d: c.v.cls } : t;
    function release(c, t) { if (t.k === 'cls' && c.v.cls !== t.d && !t.d.dtor?.virt) warn(R.line, `用 ${t.d.name} 的指標刪除 ${c.v.cls.name}，但 ${t.d.name} 的解構子不是 virtual，子類別的解構子不會被呼叫`); fin(dynT(c, t), c.v); kill(c); const h = R.heap.find(h => h.c === c); if (h) h.freed = true }
    const destroy = c => { fin(c.t, c.v); kill(c) };
    const hnew = (t, v, un) => { const c = place(mk(t, v, un), halloc(sizeOf(t))); R.heap.push({ c }); return c };
    const deref = p => {
      if (p == null) rte('對空指標 nullptr 取值，程式當場崩潰（segmentation fault）', 'Segmentation fault');
      const c = p.a ? p.a[p.i] : p.c;
      if (!c) rte('指標跑到陣列／容器的範圍外了，這是未定義行為', 'undefined behavior: out-of-bounds pointer access');
      if (!c.live) rte('這個指標指向的東西已經被釋放了（懸空指標）', 'heap-use-after-free / dangling pointer');
      return c;
    };
    const paddr = p => p == null ? 0 : p.a ? (p.a[p.i] ? p.a[p.i].a : p.a.length ? p.a[0].a + p.i * sizeOf(p.a[0].t) : 1) : p.c.a;
    const load = c => { if (!c.live) rte('這個參考指向的變數已經不存在了（懸空參考）', 'dangling reference'); if (c.un) { warn(R.line, '讀取了還沒初始化的變數。真正的 C++ 會拿到不可預測的垃圾值'); } return c.v };
    function store(c, v) {
      if (!c.live) rte('這個參考指向的變數已經不存在了（懸空參考）', 'dangling reference');
      const t = c.t; c.un = false;
      if (t.k === 'cls') { const s = v; for (const f of allF(t.d)) if (!f.ref) { c.v.f[f.name].un = s.f[f.name].un; const u = s.f[f.name].un; store(c.v.f[f.name], s.f[f.name].v); c.v.f[f.name].un = u } return }
      if (t.k === 'uptr' || t.k === 'sptr') { const o = c.v; c.v = v; if (o !== v) fin(t, o); return }
      c.v = v; if (typeof v === 'object' && v) place(c, c.a);
    }

    /* ---------- 記錄每一步 ---------- */
    const hex = a => '0x' + a.toString(16);
    function gfmt(v, pr, fixed) {
      if (!isFinite(v)) return isNaN(v) ? 'nan' : v < 0 ? '-inf' : 'inf';
      if (fixed) return v.toFixed(pr); if (v === 0) return '0';
      pr = pr || 1; const e = +v.toExponential(pr - 1).split('e')[1];
      if (e < -4 || e >= pr) { let [m, x] = v.toExponential(pr - 1).split('e'); if (m.includes('.')) m = m.replace(/\.?0+$/, ''); return m + 'e' + x[0] + x.slice(1).padStart(2, '0') }
      const s = v.toFixed(Math.max(0, pr - 1 - e)); return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
    }
    const istr = (t, v) => t.k === 'size' && v >= 1.8446744073709552e19 ? '18446744073709551615' : Number.isSafeInteger(v) ? String(v === 0 ? 0 : v) : String(BigInt(v));
    const show = (t, v) => t.k === 'str' || t.k === 'cstr' ? '"' + dec(v) + '"' : t.k === 'char' ? v ? `'${v === 10 ? '\\n' : v === 32 ? ' ' : v > 127 ? '·' : String.fromCharCode(v)}'` : "'\\0'" : t.k === 'bool' ? v ? 'true' : 'false' : isFl(t) ? gfmt(v, 8) : isInt(t) ? istr(t, v) : '';
    function ser(c, dp = 0) {
      const t = c.t, v = c.v, o = { a: hex(c.a), t: ts(t) };
      if (!c.live) o.dead = 1;
      if (c.un) { o.v = '?'; return o }
      if (dp > 4) { o.v = '…'; return o }
      const kids = l => { o.k = l.slice(0, 16); if (l.length > 16) o.more = l.length - 16 };
      switch (t.k) {
        case 'ptr': o.v = v == null ? 'nullptr' : hex(paddr(v)); if (v) { o.p = hex(paddr(v)); const q = v.a ? v.a[v.i] : v.c; if (q && !q.live) o.dang = 1 } break;
        case 'uptr': o.v = v?.p ? hex(v.p.a) : 'nullptr'; if (v?.p) o.p = hex(v.p.a); break;
        case 'sptr': o.v = v?.c ? hex(v.c.p.a) + `（共 ${v.c.n} 個擁有者）` : 'nullptr'; if (v?.c) o.p = hex(v.c.p.a); break;
        case 'cls': kids(allF(v.cls).filter(f => v.f[f.name]).map(f => [f.name, ser(v.f[f.name], dp + 1)])); if (v.cls !== t.d) o.t = v.cls.name; break;
        case 'pair': kids([['first', ser(v.f.first, dp + 1)], ['second', ser(v.f.second, dp + 1)]]); break;
        case 'vec': case 'arr': case 'set': kids(v.items.map((x, i) => [t.k === 'set' ? '' : i, ser(x, dp + 1)])); if (t.k === 'vec') o.info = `size ${v.items.length}・capacity ${v.cap || 0}`; break;
        case 'map': kids(v.items.map(x => [show(t.K, x.v.f.first.v), ser(x.v.f.second, dp + 1)])); break;
        case 'lam': o.v = 'λ'; break;
        default: o.v = show(t, v);
      }
      return o;
    }
    const snap = line => {
      if (!opt.trace || line === opt.skip || R.trace.length >= 1200) return;
      const vis = l => l.filter(x => x.cell).map(x => ({ n: x.n, ref: x.ref ? 1 : 0, c: ser(x.cell) }));
      R.trace.push({ line, out: R.out.length, g: vis(R.gvis), fr: R.stack.map(E => ({ n: E.name, v: [...(E.th && E.showThis ? [{ n: '*this', ref: 1, c: ser(E.th) }] : []), ...vis(E.vis)] })), hp: R.heap.slice(-24).map(h => ({ c: ser(h.c), freed: h.freed ? 1 : 0 })) });
    };
    const tick = line => { R.line = line; if (++R.steps > MAXS) rte('跑太久了，很可能是無窮迴圈。檢查迴圈的條件會不會變成 false', 'time limit exceeded'); snap(line) };

    /* ---------- 呼叫 ---------- */
    function unwind(E, m) { while (E.vis.length > m) { const x = E.vis.pop(); if (x.ref || !x.cell) continue; if (x.cell === E.keep) { x.cell.live = false; continue } destroy(x.cell) } }
    function invoke(fn, cells, th, caps) {
      if (R.stack.length >= 300) rte('函式呼叫太多層，堆疊爆了（stack overflow）。遞迴有寫停止條件嗎？', 'Segmentation fault (stack overflow)');
      const E = { s: [], vis: [], th, name: fn.label || fn.name, rv: undefined, showThis: !!th }, ln = R.line, sp = R.sp;
      fn.ps.forEach((q, i) => { E.s[i] = cells[i]; E.vis.push({ n: q.name, cell: cells[i], ref: q.T.ref }) });
      if (caps) caps.forEach(c => { E.s[c.slot] = c.cell; E.vis.push({ n: c.name, cell: c.cell, ref: true }) });
      R.stack.push(E); const sig = fn.code(E);
      if (sig !== 3 && fn.rt && fn.rt.t.k !== 'void' && fn.name !== 'main') { rte(`函式 ${fn.name} 應該回傳 ${ts(fn.rt.t)}，但執行到最後都沒有 return`, 'control reaches end of non-void function') }
      unwind(E, 0); R.stack.pop(); R.line = ln; R.sp = sp; return E.rv;
    }

    /* ---------- 編譯：宣告 ---------- */
    const fns = {}, cdefs = {}, ctpl = {}, gscope = new Map(); let prog, mainFn = null; const todo = [];
    const err = (line, zh, gcc) => { throw new CE(line, zh, gcc) };
    function resT(te, tv) {
      let t; const A = i => { if (!te.args[i]) err(te.line, `${te.base} 要在 < > 裡寫清楚裝什麼型別`, `missing template arguments before`); return resT(te.args[i], tv).t };
      switch (te.base) {
        case 'int': t = INT; break; case 'double': t = DBL; break; case 'float': t = T('float'); break; case 'char': t = CHAR; break; case 'bool': t = BOOL; break; case 'void': t = VOID; break; case 'll': t = LL; break; case 'size_t': t = SIZE; break; case 'auto': t = AUTO; break; case 'string': t = STR; break; case 'ostream': t = OS; break; case 'istream': t = IS; break;
        case 'vector': t = { k: 'vec', e: A(0) }; break; case 'map': case 'unordered_map': t = { k: 'map', K: A(0), V: A(1), u: te.base !== 'map' }; break; case 'set': case 'unordered_set': t = { k: 'set', e: A(0), u: te.base !== 'set' }; break;
        case 'pair': t = { k: 'pair', a: A(0), b: A(1) }; break; case 'unique_ptr': t = { k: 'uptr', e: A(0) }; break; case 'shared_ptr': t = { k: 'sptr', e: A(0) }; break;
        default:
          if (tv && tv[te.base]) t = tv[te.base];
          else if (ctpl[te.base]) {
            if (!te.args.length) { if (tv?.$self?.tplOf === te.base) { t = { k: 'cls', d: tv.$self }; break } err(te.line, `${te.base} 是樣板，要指定型別，例如 ${te.base}<int>`, `missing template arguments before`) }
            const c = ctpl[te.base], as = te.args.map((_, i) => A(i)), nm = `${te.base}<${as.map(ts).join(', ')}>`;
            if (!cdefs[nm]) regClass(c, Object.fromEntries(c.tp.map((n, i) => [n, as[i]])), nm); t = { k: 'cls', d: cdefs[nm] };
          } else if (cdefs[te.base]) t = { k: 'cls', d: cdefs[te.base] };
          else err(te.line, `「${te.base}」不是認識的型別`, `'${te.base}' does not name a type`);
      }
      let c = !!te.const;
      for (let i = 0; i < te.ptr; i++) { t = { k: 'ptr', e: t, c: i === 0 && c }; } if (te.ptr) c = !!te.cptr;
      return { t, c, ref: !!te.ref, rref: !!te.rref };
    }
    function mkfn(a, d, tv) {
      const f = { name: a.name, line: a.line, ast: a, d, tv, body: a.body, cm: a.cm, virt: a.virt, pure: a.pure, ovr: a.ovr, del: a.del, dflt: a.dflt, acc: a.acc, order: a.order, ctor: a.ctor, dtor: a.dtor };
      f.ps = a.params.map(q => { const X = resT(q.te, tv); if (X.t.k === 'os' && !X.ref) err(a.line, 'ostream 要用參考傳遞：ostream&'); return { name: q.name, T: X, def: q.def } });
      f.rt = a.ret ? resT(a.ret, tv) : null; f.sig = f.ps.map(q => ts(q.T.t) + (q.T.ref ? '&' : '')).join(','); f.label = d ? `${d.name}::${a.dtor ? '~' + d.name : a.name}` : a.name;
      return f;
    }
    function regClass(c, tv, nm) {
      const d = cdefs[nm] = { name: nm, line: c.line, isS: c.isS, fields: [], ms: {}, ctors: [], dtor: null, base: null, tv: tv ? { ...tv } : null, tplOf: c.tp ? c.name : null, order: c.order };
      if (d.tv) d.tv.$self = d;
      if (c.base) { const b = resT(c.base, d.tv).t; if (b.k !== 'cls') err(c.line, '只能繼承 class 或 struct'); d.base = b.d; d.bacc = c.bacc }
      d.hasV = !!d.base?.hasV || c.fns.some(f => f.virt);
      for (const f of c.fields) { const X = resT(f.te, d.tv); let t = X.t; for (const n of [...f.dims].reverse()) t = { k: 'arr', e: t, n: constN(n) }; if (t.k === 'cls' && t.d === d) err(f.line, '類別不能直接包含自己，要用指標', `field '${f.name}' has incomplete type`); if (t.k === 'auto') err(f.line, '成員變數不能用 auto'); d.fields.push({ name: f.name, t, c: X.c, ref: X.ref, init: f.init, args: f.args, brace: f.brace, acc: f.acc, line: f.line, d }) }
      for (const a of c.fns) {
        const f = mkfn(a, d, d.tv);
        if (a.ctor) d.ctors.push(f); else if (a.dtor) { d.dtor = f; if (d.base?.dtor?.virt) f.virt = true } else {
          const b = d.base && findVirt(d.base, a.name, f.sig, f.cm); if (b) f.virt = true; else if (f.ovr) err(a.line, `${a.name} 寫了 override，但父類別沒有一模一樣的 virtual 函式（檢查名稱、參數、const）`, `'${nm}::${a.name}' marked 'override', but does not override`);
          (d.ms[a.name] ||= []).push(f);
        }
        todo.push(f);
      }
      if (!d.dtor && d.base?.dtor?.virt) d.dtor = { virt: true, ps: [] };
      return d;
    }
    const findVirt = (d, n, sig, cm) => { for (; d; d = d.base) { const m = (d.ms[n] || []).find(f => f.virt && f.sig === sig && !!f.cm === !!cm); if (m) return m } return null };
    const findMs = (d, n) => { for (; d; d = d.base) if (d.ms[n]) return d.ms[n]; return null };
    const findF = (d, n) => { for (; d; d = d.base) { const f = d.fields.find(f => f.name === n); if (f) return f } return null };
    const pures = d => { const seen = new Set(), r = []; for (let x = d; x; x = x.base) for (const n in x.ms) for (const f of x.ms[n]) { const k = n + f.sig; if (!seen.has(k)) { seen.add(k); if (f.pure) r.push(n) } } return r };
    const constN = e => { if (e?.k === 'num') return e.v; if (e?.k === 'id') { const v = gscope.get(e.name); if (v?.cv != null) return v.cv } if (e?.k === 'bin') { const a = constN(e.a), b = constN(e.b); return { '+': a + b, '-': a - b, '*': a * b }[e.op] } err(e?.line || 0, '陣列大小必須是編譯時就知道的常數；大小會變的話請用 vector', 'variable-sized array') };

    /* ---------- 編譯：範圍與變數 ---------- */
    const newFx = o => ({ n: 0, scopes: [new Map()], caps: [], ...o });
    const declare = (fx, name, t, c, ref, line) => { const s = fx.scopes[fx.scopes.length - 1]; if (name && s.has(name)) err(line, `變數 ${name} 在這個範圍已經宣告過了。改值時不要再寫一次型別`, `redeclaration of '${name}'`); const v = { name, slot: fx.n++, t, c, ref }; if (name) s.set(name, v); return v };
    const varE = v => ({ t: v.t, lv: true, c: v.c, vr: v, ref: v.g ? () => R.G[v.slot] : E => E.s[v.slot], f: v.g ? () => load(R.G[v.slot]) : E => load(E.s[v.slot]) });
    function lookup(fx, name) {
      for (let i = fx.scopes.length - 1; i >= 0; i--) { const v = fx.scopes[i].get(name); if (v) return v }
      if (fx.outer) {
        const o = lookup(fx.outer, name); if (!o || o.g) return o;
        const x = fx.lam.caps.find(c => c.name === name), by = x ? x.r : fx.lam.mode === '&' ? true : fx.lam.mode === '=' ? false : null;
        if (by === null) err(fx.lam.line, `lambda 沒有捕獲外面的變數 ${name}。在 [ ] 裡寫 &${name} 或 ${name}`, `'${name}' is not captured`);
        const v = { name, slot: 1000 + fx.caps.length, t: o.t, c: by ? o.c : true }; fx.scopes[0].set(name, v); fx.caps.push({ name, slot: v.slot, by, e: varE(o), t: o.t }); return v;
      }
      return gscope.get(name) || null;
    }

    /* ---------- 轉型與初始化 ---------- */
    const val = (t, f) => ({ t, f });
    const num = (t, v) => { switch (t.k) { case 'int': return Number.isFinite(v) ? (v > 2147483647 || v < -2147483648 ? (warn(R.line, '數值超過 int 能放的範圍（約 ±21 億），溢位了。大數字請用 long long'), Math.trunc(v) % 4294967296 | 0) : Math.trunc(v) | 0) : 0; case 'char': return (Math.trunc(v) % 256 + 256) % 256; case 'bool': return v ? 1 : 0; case 'll': return Math.trunc(v) + 0; case 'size': v = Math.trunc(v); return v < 0 ? v + 18446744073709551616 : v; case 'float': return Math.fround(v); default: return v } };
    function rank(e, t) {
      const f = e.t;
      if (e.list) return ['vec', 'map', 'set', 'cls', 'pair', 'arr'].includes(t.k) ? (t.k === 'cls' ? (t.d.ctors.length || t.d.fields.length >= e.list.length ? 2 : -1) : 2) : e.list.length === 1 && isNum(t) ? 2 : -1;
      if (same(f, t)) return f.k === 'ptr' && f.c && !t.c ? -1 : f.k === 'ptr' && t.c && !f.c ? 1 : 0;
      if (isNum(f) && isNum(t)) return (f.k === 'char' || f.k === 'bool') && t.k === 'int' || f.k === 'float' && t.k === 'double' ? 1 : 2;
      if (f.k === 'cstr' && t.k === 'str') return 1;
      if (f.k === 'arr' && t.k === 'ptr' && same(f.e, t.e)) return e.c && !t.c ? -1 : 1;
      if (f.k === 'null' && ['ptr', 'uptr', 'sptr'].includes(t.k)) return 1;
      if (f.k === 'ptr' && t.k === 'ptr' && f.e.k === 'cls' && t.e.k === 'cls' && derives(f.e.d, t.e.d)) return f.c && !t.c ? -1 : 2;
      if (t.k === 'bool' && ['ptr'].includes(f.k)) return 3;
      if (f.k === t.k && (f.k === 'uptr' || f.k === 'sptr') && f.e.k === 'cls' && t.e.k === 'cls' && derives(f.e.d, t.e.d)) return 2;
      if (f.k === 'uptr' && t.k === 'sptr' && same(f.e, t.e)) return 2;
      if (f.k === 'cls' && t.k === 'cls' && derives(f.d, t.d)) return 2;
      if (f.k === 'pair' && t.k === 'pair') { const a = rank({ t: f.a }, t.a), b = rank({ t: f.b }, t.b); return a < 0 || b < 0 ? -1 : 2 }
      if (t.k === 'cls' && !e.noU && t.d.ctors.some(c => c.ps.length === 1 && !(c.ps[0].T.t.k === 'cls' && c.ps[0].T.t.d === t.d) && rank({ ...e, noU: true }, c.ps[0].T.t) >= 0)) return 4;
      return -1;
    }
    const noConv = (e, t, line) => {
      const f = e.t;
      if (f.k === 'void') err(line, '這個函式沒有回傳值（void），不能拿來用', 'void value not ignored as it ought to be');
      if (t.k === 'str' && isNum(f)) err(line, '數字不能直接變成字串，請用 to_string(數字)', `conversion from '${ts(f)}' to non-scalar type 'std::string' requested`);
      if (isNum(t) && (f.k === 'str' || f.k === 'cstr')) err(line, `字串不能直接變成 ${ts(t)}。要轉換請用 stoi() 或 stod()`, `invalid conversion from '${ts(f)}' to '${ts(t)}'`);
      if (t.k === 'ptr' && same(f, t.e)) err(line, `指標要存的是位址，變數前面要加 &`, `cannot convert '${ts(f)}' to '${ts(t)}'`);
      if (t.k === 'ptr' && f.k === 'ptr' && f.c && !t.c) err(line, '不能把 const 的位址交給可修改的指標', `invalid conversion from '${ts(f)}' to '${ts(t)}'`);
      if (f.k === 'ptr' && same(f.e, t)) err(line, `這是指標（位址），想拿裡面的值要加 * 解參考`, `invalid conversion from '${ts(f)}' to '${ts(t)}'`);
      err(line, `型別不合：需要 ${ts(t)}，卻給了 ${ts(f)}`, `cannot convert '${ts(f)}' to '${ts(t)}'`);
    };
    /* 把運算式 e 轉成型別 t 的「獨立值」 */
    function cv(e, t, line, brace) {
      if (e.list) return listTo(e, t, line);
      const f = e.t, g = e.f;
      if (rank(e, t) < 0) noConv(e, t, line);
      if (same(f, t)) {
        if (!e.lv) return g;
        if (hasU(t)) err(line, 'unique_ptr 只能有一個擁有者，不能複製。要交出所有權請寫 move(…)', `use of deleted function 'std::unique_ptr<…>(const std::unique_ptr<…>&)'`);
        return E => copy(t, g(E));
      }
      if (isNum(f) && isNum(t)) {
        if (brace && isFl(f) && isInt(t)) err(line, `大括號初始化不允許把 ${ts(f)} 塞進 ${ts(t)}（會遺失小數）`, `narrowing conversion from '${ts(f)}' to '${ts(t)}' [-Wnarrowing]`);
        return E => num(t, g(E));
      }
      if (f.k === 'arr') return E => ({ a: g(E).items, i: 0 });
      if (f.k === 'null') return t.k === 'ptr' ? () => null : () => ({ p: null, c: null });
      if (t.k === 'bool') return E => g(E) == null ? 0 : 1;
      if (f.k === 'cls' && derives(f.d, t.k === 'cls' ? t.d : null)) return E => copy(t, g(E));
      if (f.k === 'uptr' && e.lv) err(line, 'unique_ptr 不能複製，要交出所有權請寫 move(…)', 'use of deleted function');
      if (f.k === 'uptr' && t.k === 'sptr') return E => { const v = g(E); return { c: v.p ? { p: v.p, n: 1 } : null } };
      if (f.k === 'sptr') return E => e.lv ? copy(t, g(E)) : g(E);
      if (f.k === 'pair') return E => { const v = g(E); return { f: { first: mk(t.a, conv1(f.a, t.a, v.f.first.v)), second: mk(t.b, conv1(f.b, t.b, v.f.second.v)) } } };
      if (t.k === 'cls') return construct(t, [e], line);
      return g;
    }
    const conv1 = (f, t, v) => isNum(t) ? num(t, v) : copy(t, v);
    const hasU = t => t.k === 'uptr' || (t.k === 'vec' && hasU(t.e)) || (t.k === 'cls' && allF(t.d).some(f => hasU(f.t))) || (t.k === 'map' && hasU(t.V));
    const own = (e, line) => cv(e, e.t.k === 'cstr' ? CSTR : e.t, line);
    const cmpV = (t, a, b) => t.k === 'pair' ? cmpV(t.a, a.f.first.v, b.f.first.v) || cmpV(t.b, a.f.second.v, b.f.second.v) : t.k === 'vec' ? (() => { for (let i = 0; i < Math.min(a.items.length, b.items.length); i++) { const c = cmpV(t.e, a.items[i].v, b.items[i].v); if (c) return c } return a.items.length - b.items.length })() : a < b ? -1 : a > b ? 1 : 0;
    const mPos = (t, v, k) => { let lo = 0, hi = v.items.length, m, key = t.k === 'map'; while (lo < hi) { m = lo + hi >> 1; if (cmpV(key ? t.K : t.e, key ? v.items[m].v.f.first.v : v.items[m].v, k) < 0) lo = m + 1; else hi = m } const c = v.items[lo]; return [lo, !!c && cmpV(key ? t.K : t.e, key ? c.v.f.first.v : c.v, k) === 0] };
    const mPut = (t, v, k, x) => { const [i, hit] = mPos(t, v, k); if (!hit) v.items.splice(i, 0, mk({ k: 'pair', a: t.K, b: t.V }, { f: { first: mk(t.K, k), second: mk(t.V, x) } })); return v.items[i] };
    const sAdd = (t, v, x) => { const [i, hit] = mPos(t, v, x); if (!hit) v.items.splice(i, 0, mk(t.e, x)); return !hit };
    function listTo(e, t, line) {
      const l = e.list;
      if (t.k === 'vec' || t.k === 'arr' || t.k === 'set') {
        if (t.k === 'arr' && l.length > t.n) err(line, `陣列只有 ${t.n} 格，卻給了 ${l.length} 個值`, 'too many initializers');
        const fs = l.map(x => cv(x, t.e, line, true));
        if (t.k === 'set') return E => { const v = { items: [] }; fs.forEach(f => sAdd(t, v, f(E))); return v };
        const pad = t.k === 'arr' && l.length < t.n ? defv(t.e, line, true) : null;
        return E => { const vs = fs.map(f => f(E)); if (pad) while (vs.length < t.n) vs.push(pad(E)); return { items: items(t.e, vs) } };
      }
      if (t.k === 'map') { const fs = l.map(x => { if (!x.list || x.list.length !== 2) err(line, 'map 的每一項要寫成 {鍵, 值}'); return [cv(x.list[0], t.K, line), cv(x.list[1], t.V, line)] }); return E => { const v = { items: [] }; fs.forEach(([a, b]) => mPut(t, v, a(E), b(E))); return v } }
      if (t.k === 'pair' && l.length === 2) { const a = cv(l[0], t.a, line), b = cv(l[1], t.b, line); return E => ({ f: { first: mk(t.a, a(E)), second: mk(t.b, b(E)) } }) }
      if (t.k === 'cls') return construct(t, l, line, true);
      if (l.length === 0) return defv(t, line, true);
      if (l.length === 1) return cv(l[0], t, line, true);
      err(line, `{ } 裡的值沒辦法變成 ${ts(t)}`, `cannot convert '<brace-enclosed initializer list>' to '${ts(t)}'`);
    }
    const isUn = t => isNum(t) || t.k === 'ptr';
    const GARB = t => t.k === 'ptr' ? null : isFl(t) ? 6.95e-310 : t.k === 'bool' ? 1 : t.k === 'char' ? 63 : 32764;
    function defv(t, line, zero) {
      if (isNum(t)) return zero ? () => 0 : () => GARB(t);
      switch (t.k) {
        case 'str': return () => ''; case 'ptr': return () => null; case 'uptr': case 'sptr': return () => ({ p: null, c: null });
        case 'vec': case 'map': case 'set': return () => ({ items: [] });
        case 'arr': { const d = defv(t.e, line, zero), u = !zero && isUn(t.e); return E => { const a = items(t.e, Array.from({ length: t.n }, () => d(E))); if (u) a.forEach(c => c.un = true); return { items: a } } }
        case 'pair': { const a = defv(t.a, line, true), b = defv(t.b, line, true); return E => ({ f: { first: mk(t.a, a(E)), second: mk(t.b, b(E)) } }) }
        case 'cls': return construct(t, [], line, zero);
        case 'void': err(line, '變數不能是 void 型別', 'variable declared void');
        default: err(line, `${ts(t)} 需要初始值`, 'declaration has no initializer');
      }
    }
    function fieldInit(f, fx) {
      const line = f.line; let g, un = false;
      if (f.init) g = cv(ex(f.init, fx), f.t, line, f.brace); else { g = defv(f.t, line); un = isUn(f.t) }
      return E => { E.th.v.f[f.name] = mk(f.t, g(E), un) };
    }
    function implicit(d) {
      if (d.impl) return d.impl;
      const o = { name: d.name, label: `${d.name}::${d.name}`, ps: [], rt: null }; d.impl = o;
      const fx = newFx({ cls: d, tv: d.tv, order: d.order }), b = d.base ? baseCtor(d, [], d.line, fx) : null, fs = d.fields.map(f => fieldInit(f, fx));
      o.code = E => { if (b) b(E); E.th.v.cls = d; fs.forEach(f => f(E)); place(E.th, E.th.a) }; return o;
    }
    function baseCtor(d, as, line, fx) {
      const b = d.base; if (!b.ctors.length) { return E => { implicit(b).code(E) } }
      const { fn, mkA } = pick(b.ctors, as, line, b.name); return E => { invoke(fn, mkA(E), E.th) };
    }
    function construct(t, as, line, brace) {
      const d = t.d, pv = pures(d); if (pv.length) err(line, `${d.name} 是抽象類別（${pv[0]} 還沒有實作），不能直接建立物件`, `cannot declare variable to be of abstract type '${d.name}'`);
      if (as.length === 1 && as[0].t.k === 'cls' && derives(as[0].t.d, d)) return cv(as[0], t, line);
      if (d.ctors.length) {
        const { fn, mkA } = pick(d.ctors, as, line, d.name); if (fn.acc !== 'public') err(line, `${d.name} 的建構子是 private`, `'${d.name}::${d.name}()' is private within this context`);
        return E => { const c = mk(t, { cls: d, f: {} }), sp = R.sp; stk(c); invoke(fn, mkA(E), c); R.sp = sp; return c.v };
      }
      const fs = allF(d);
      if (as.length) {
        if (!brace || fs.some(f => f.acc !== 'public') || as.length > fs.length) err(line, `${d.name} 沒有符合這些參數的建構子`, `no matching function for call to '${d.name}::${d.name}(${as.map(a => ts(a.t)).join(', ')})'`);
      }
      const gs = as.map((a, i) => cv(a, fs[i].t, line, true));
      return E => { const vs = gs.map(g => g(E)), c = mk(t, { cls: d, f: {} }), im = implicit(d), sp = R.sp; stk(c); im.code({ s: [], vis: [], th: c }); vs.forEach((v, i) => { c.v.f[fs[i].name] = mk(fs[i].t, v) }); if (brace) fs.slice(vs.length).forEach(f => { const x = c.v.f[f.name]; if (x.un) { x.un = false; x.v = f.t.k === 'ptr' ? null : 0 } }); R.sp = sp; return c.v };
    }
    /* 綁定參數：回傳 E => cell */
    function bind(X, e, line, what = '參數') {
      if (X.ref) {
        if (e.lv && !X.rref && (same(e.t, X.t) || (e.t.k === 'cls' && X.t.k === 'cls' && derives(e.t.d, X.t.d)) || ['os', 'is'].includes(X.t.k) && e.t.k === X.t.k)) { if (e.c && !X.c) err(line, `不能把 const 的東西交給可修改的參考（&）`, `binding reference of type '${ts(X.t)}&' to 'const ${ts(e.t)}' discards qualifiers`); return e.ref }
        if (!X.c && !X.rref) err(line, `可修改的參考 & 必須綁到一個同型別（${ts(X.t)}）的變數，不能是暫時的值。可改成 const ${ts(X.t)}&`, `cannot bind non-const lvalue reference of type '${ts(X.t)}&' to an rvalue`);
      }
      const g = cv(e, X.t, line); return E => stk(mk(X.t, g(E)));
    }
    const arity = f => f.ps.filter(q => !q.def).length;
    function pick(cands, as, line, name, thisC) {
      let best = null, bs = Infinity, tie = false;
      for (let f of cands) {
        if (f.tpl) { f = instT(f, as, null, line); if (!f) continue }
        if (as.length > f.ps.length || as.length < arity(f) || (thisC && !f.cm)) continue; let s = f.fromT ? .5 : 0, ok = true;
        as.forEach((a, i) => { const X = f.ps[i].T, r = rank(a, X.t); if (r < 0 || (X.ref && !X.c && !X.rref && (!a.lv || a.c || r > 0 && a.t.k !== 'cls'))) ok = false; s += r * 2 });
        if (ok) { if (s < bs) { best = f; bs = s; tie = false } else if (s === bs) tie = true }
      }
      if (!best) {
        if (cands.length === 1 && !cands[0].tpl) {
          const f = cands[0]; if (as.length > f.ps.length || as.length < arity(f)) err(line, `${name} 需要 ${arity(f) === f.ps.length ? f.ps.length : arity(f) + '～' + f.ps.length} 個參數，你給了 ${as.length} 個`, `too ${as.length > f.ps.length ? 'many' : 'few'} arguments to function '${name}'`);
          if (thisC && !f.cm) err(line, `${name} 沒有標 const，不能用在 const 物件上。把它宣告成 ${name}(…) const`, `passing 'const …' as 'this' argument discards qualifiers`);
          as.forEach((a, i) => bind(f.ps[i].T, a, line));
        }
        err(line, `${name} 沒有符合這些參數型別的版本：(${as.map(a => ts(a.t)).join(', ')})`, `no matching function for call to '${name}(${as.map(a => ts(a.t)).join(', ')})'`);
      }
      if (tie) err(line, `${name} 有兩個版本都符合，編譯器無法決定`, `call of overloaded '${name}' is ambiguous`);
      if (best.del) err(line, `${name} 被標成 delete，不能使用`, `use of deleted function`);
      const ms = best.ps.map((q, i) => i < as.length ? bind(q.T, as[i], line) : bind(q.T, ex(q.def, newFx({ order: 1e9, tv: best.tv })), line));
      return { fn: best, mkA: E => ms.map(m => m(E)) };
    }
    function unify(te, t, m, tp) {
      if (tp.includes(te.base) && !te.args.length) { let u = t; for (let i = 0; i < te.ptr; i++) { if (u.k === 'arr') u = { k: 'ptr', e: u.e }; if (u.k !== 'ptr') return false; u = u.e } if (u.k === 'cstr') u = CSTR; if (m[te.base] && !same(m[te.base], u)) return false; m[te.base] = u; return true }
      if (te.args.length) { const sub = te.base === 'vector' && t.k === 'vec' || /set/.test(te.base) && t.k === 'set' || te.base === 'unique_ptr' && t.k === 'uptr' || te.base === 'shared_ptr' && t.k === 'sptr' ? [t.e] : /map/.test(te.base) && t.k === 'map' ? [t.K, t.V] : te.base === 'pair' && t.k === 'pair' ? [t.a, t.b] : t.k === 'cls' && t.d.tplOf === te.base ? Object.keys(t.d.tv).filter(k => k !== '$self').map(k => t.d.tv[k]) : null; return !sub || te.args.every((a, i) => unify(a, sub[i], m, tp)) }
      return true;
    }
    function instT(f, as, targs) {
      const a = f.ast, m = {}; if (targs) a.tp.forEach((n, i) => { if (targs[i]) m[n] = targs[i] });
      if (as.length !== a.params.length) return null;
      if (!targs) for (let i = 0; i < as.length; i++) if (!as[i].list && !unify(a.params[i].te, as[i].t, m, a.tp)) return null;
      if (a.tp.some(n => !m[n])) return null;
      const key = a.tp.map(n => m[n].k === 'lam' ? 'λ' + m[n].id : ts(m[n])).join('|'); if (f.inst[key]) return f.inst[key];
      const g = mkfn(a, null, m); g.fromT = true; g.label = `${a.name}<${a.tp.map(n => ts(m[n])).join(', ')}>`; f.inst[key] = g; compileFn(g); return g;
    }
    function compileFn(f) {
      if (f.code || f.compiling) return; f.compiling = true;
      if (!f.body && !f.dflt) { if (f.proto) return; f.code = () => 0; return }
      const fx = newFx({ cls: f.d, tv: f.tv, fn: f, order: f.order, cm: f.cm });
      f.ps.forEach(q => { if (q.T.t.k === 'auto') err(f.line, '函式參數請寫明型別，或用 template'); declare(fx, q.name, q.T.t, q.T.c, q.T.ref, f.line) });
      let pre = null;
      if (f.ctor) {
        const d = f.d, its = {}; let bi = null;
        for (const i of f.ast.inits || []) {
          if (d.base && (i.name === d.base.name || i.name === d.base.tplOf)) { bi = i; continue }
          if (i.name === d.name) err(i.line, '這個學習引擎還不支援委派建構子'); const fd = d.fields.find(x => x.name === i.name); if (!fd) err(i.line, `${d.name} 沒有成員 ${i.name}`, `class '${d.name}' does not have any field named '${i.name}'`); its[i.name] = i;
        }
        const b = d.base ? baseCtor(d, (bi?.args || []).map(a => ex(a, fx)), bi?.line || f.line, fx) : null;
        const fs = d.fields.map(fd => {
          const i = its[fd.name]; if (fd.ref) { if (!i) err(f.line, `參考成員 ${fd.name} 必須在初始化列表綁定`); const g = bind(fd, ex(i.args[0], fx), i.line); return E => { E.th.v.f[fd.name] = g(E) } }
          if (!i) { if (fd.c && !fd.init) err(f.line, `const 成員 ${fd.name} 必須在初始化列表給值`, `uninitialized const member`); return fieldInit(fd, fx) } const g = initArgs(fd.t, i.args.map(a => ex(a, fx)), i.line); return E => { E.th.v.f[fd.name] = mk(fd.t, g(E)) }
        });
        pre = E => { if (b) b(E); E.th.v.cls = d; fs.forEach(g => g(E)); place(E.th, E.th.a) };
      }
      const b = f.body ? stmts(f.body.l, fx) : () => 0, end = f.body?.end;
      f.code = pre ? E => { pre(E); return b(E) } : b;
      if (f.rt?.t.k === 'auto') f.rt = { t: VOID };
    }
    function initArgs(t, as, line) {
      if (t.k === 'cls') return construct(t, as, line);
      if (!as.length) return defv(t, line, true);
      if (t.k === 'vec' && !as[0].list && isNum(as[0].t)) { const n = cv(as[0], INT, line), g = as[1] ? cv(as[1], t.e, line) : defv(t.e, line, true); return E => { const k = n(E); if (k < 0 || k > 2e5) rte('vector 的大小不合理', 'std::length_error'); const v = g(E); return { items: items(t.e, Array.from({ length: k }, (_, i) => i ? (as[1] ? copy(t.e, v) : g(E)) : v)) } } }
      if (t.k === 'vec' && as.length === 2 && as[0].t.k === 'ptr') return E => { const a = as[0].f(E), b = as[1].f(E); return { items: items(t.e, a.a.slice(a.i, b.i).map(c => copy(t.e, c.v))) } };
      if (t.k === 'str' && as.length === 2) { const n = cv(as[0], INT, line), c = cv(as[1], CHAR, line); return E => String.fromCharCode(c(E)).repeat(Math.max(0, n(E))) }
      if ((t.k === 'uptr' || t.k === 'sptr') && as[0].t.k === 'ptr') return E => { const p = as[0].f(E); return t.k === 'uptr' ? { p: p?.c || null } : { c: p ? { p: p.c, n: 1 } : null } };
      if (as.length === 1) return cv(as[0], t, line);
      err(line, `${ts(t)} 不能用這些參數初始化`, 'no matching constructor');
    }

    /* ---------- 編譯：敘述 ---------- */
    const cond = (e, line) => { const x = ex(e, line.fx); return truth(x, line.line) };
    function truth(x, line) {
      const f = x.f; if (isNum(x.t)) return f; if (x.t.k === 'ptr') return E => f(E) != null; if (x.t.k === 'uptr') return E => !!f(E).p; if (x.t.k === 'sptr') return E => !!f(E).c; if (x.t.k === 'is') return E => { f(E); return R.isOK };
      if (x.t.k === 'str' || x.t.k === 'vec') err(line, `C++ 不能直接拿 ${ts(x.t)} 當條件（Python 可以）。請寫 !${x.t.k === 'str' ? 's' : 'v'}.empty()`, `could not convert '${ts(x.t)}' to 'bool'`);
      err(line, `${ts(x.t)} 不能當成 true / false`, `could not convert '${ts(x.t)}' to 'bool'`);
    }
    const scoped = (fx, g) => { fx.scopes.push(new Map()); try { return g() } finally { fx.scopes.pop() } };
    const stmts = (l, fx) => { const cs = l.map(s => st(s, fx)); return E => { let r; for (const c of cs) if (r = c(E)) return r } };
    function blk(l, fx) { const g = scoped(fx, () => stmts(l, fx)); return E => { const m = E.vis.length, r = g(E); unwind(E, m); return r } }
    const bodyOf = (s, fx) => blk(s.k === 'block' ? s.l : [s], fx);
    function varDecl(d, fx, glob) {
      const line = d.line, X = resT(d.te, fx.tv); let t = X.t;
      if (d.names) return bindNames(d, X, fx, line);
      if (d.dims.length) {
        const ds = [...d.dims]; let n = ds[0] ? dimN(ds[0], fx) : d.init?.k === 'list' ? d.init.items.length : d.init?.k === 'str' ? d.init.v.length + 1 : err(line, '陣列要指定大小');
        for (const q of ds.slice(1).reverse()) t = { k: 'arr', e: t, n: dimN(q, fx) }; t = { k: 'arr', e: t, n };
        if (d.init?.k === 'str') d = { ...d, init: { k: 'list', items: [...d.init.v].map(c => ({ k: 'chr', v: c.charCodeAt(0), line })).concat({ k: 'chr', v: 0, line }), line } };
        else if (d.init && d.init.k !== 'list') err(line, '陣列要用 { } 初始化', 'array must be initialized with a brace-enclosed initializer');
      }
      let mkc, un = false;
      const ie = d.init ? ex(d.init, fx) : d.args ? null : null;
      if (t.k === 'auto' || (t.k === 'ptr' && t.e.k === 'auto')) {
        if (!d.init && !d.args) err(line, 'auto 要靠初始值推斷型別，所以一定要給初始值', `declaration of 'auto ${d.name}' has no initializer`);
        const e = ie || ex(d.args[0], fx); if (e.list) { if (d.brace && e.list.length === 1) t = e.list[0].t; else err(line, 'auto 搭配 { } 推不出容器型別，請寫明 vector<int> 之類的型別') } else t = e.t;
        if (t.k === 'arr' && !X.ref) t = { k: 'ptr', e: t.e, c: e.c }; if (t.k === 'void') err(line, '這個函式沒有回傳值（void），不能存進變數', `variable has type 'void'`);
      }
      if (t.k === 'void') err(line, '變數不能是 void 型別', `variable '${d.name}' declared void`);
      if (X.ref) { if (!ie && !d.args) err(line, `參考 ${d.name} 宣告時就要綁定一個變數`, `'${d.name}' declared as reference but not initialized`); mkc = bind({ ...X, t }, ie || ex(d.args[0], fx), line) }
      else {
        let g; if (ie) g = t.k === 'cstr' ? ie.f : cv(ie, t, line, d.brace); else if (d.args) g = initArgs(t, d.args.map(a => ex(a, fx)), line);
        else { if (X.c && isNum(t)) err(line, `const 變數 ${d.name} 一定要給初始值`, `uninitialized 'const ${d.name}'`); g = defv(t, line, glob); un = !glob && isUn(t) }
        mkc = E => { const v = g(E), c = mk(t, v, un); return glob ? place(c, halloc(sizeOf(t)) - 0x4000) : stk(c) };
      }
      const cvv = X.c && d.init?.k === 'num' ? d.init.v : null;
      if (glob) { if (gscope.has(d.name)) err(line, `${d.name} 重複宣告`, `redefinition of '${d.name}'`); const v = { name: d.name, slot: R.G.length, t, c: X.c, g: true, cv: cvv, order: glob.order }; R.G.push(null); gscope.set(d.name, v); return E => { const c = R.G[v.slot] = mkc(E); R.gvis.push({ n: d.name, cell: c, ref: X.ref }) } }
      const v = declare(fx, d.name, t, X.c, X.ref, line); v.cv = cvv;
      return E => { const c = E.s[v.slot] = mkc(E); E.vis.push({ n: d.name, cell: c, ref: X.ref }) };
    }
    const dimN = (e, fx) => { if (e.k === 'id') { const v = lookup(fx, e.name); if (v?.cv != null) return v.cv } return constN(e) };
    function partsOf(t, line) { if (t.k === 'pair') return [['first', t.a], ['second', t.b]]; if (t.k === 'cls') return allF(t.d).map(f => [f.name, f.t]); err(line, `${ts(t)} 不能用 [a, b] 拆開`, 'cannot decompose') }
    function bindNames(d, X, fx, line) {
      const e = ex(d.init, fx), ps = partsOf(e.t, line); if (ps.length !== d.names.length) err(line, `這裡有 ${ps.length} 個部分，你寫了 ${d.names.length} 個名稱`);
      const g = X.ref && e.lv ? e.ref : (h => E => stk(mk(e.t, h(E))))(own(e, line)), vs = d.names.map((n, i) => declare(fx, n, ps[i][1], X.c || (X.ref && e.c), X.ref, line));
      return E => { const c = g(E); vs.forEach((v, i) => { E.s[v.slot] = c.v.f[ps[i][0]]; E.vis.push({ n: d.names[i], cell: E.s[v.slot], ref: X.ref }) }) };
    }
    function st(s, fx) {
      const line = s.line, L = { fx, line };
      switch (s.k) {
        case 'empty': return () => 0;
        case 'block': return blk(s.l, fx);
        case 'var': { const gs = s.ds.map(d => varDecl(d, fx)); return E => { tick(line); for (const g of gs) g(E) } }
        case 'expr': {
          if (s.e.k === 'bin' && s.e.op === '==') warn(line, '這行用 == 比較但沒有使用結果，是不是想寫 = 指定？');
          const e = ex(s.e, fx), f = e.f, d = !e.lv && ['cls', 'uptr', 'sptr', 'vec'].includes(e.t.k); if (e.t.k === 'fnset') err(line, `${s.e.name || '函式'} 後面少了 ( )，這樣不會呼叫函式`, 'statement cannot resolve address of overloaded function');
          return E => { tick(line); const v = e.lv && e.ref ? void e.ref(E) : f(E); if (d) fin(e.t, v) }
        }
        case 'if': {
          if (s.c.k === 'asg' && s.c.op === '=') warn(line, 'if 裡用了 = （指定），你是不是想用 == （比較）？');
          if (s.a.k === 'empty') warn(line, 'if ( ) 後面多了分號，條件等於沒有作用');
          const c = cond(s.c, L), a = bodyOf(s.a, fx), b = s.b ? s.b.k === 'if' ? st(s.b, fx) : bodyOf(s.b, fx) : null; return E => { tick(line); return c(E) ? a(E) : b ? b(E) : 0 }
        }
        case 'while': { const c = cond(s.c, L), b = bodyOf(s.b, fx); return E => { for (;;) { tick(line); if (!c(E)) return 0; const r = b(E); if (r === 1) return 0; if (r === 3) return 3 } } }
        case 'do': { const c = cond(s.c, L), b = bodyOf(s.b, fx); return E => { for (;;) { const r = b(E); if (r === 1) return 0; if (r === 3) return 3; tick(s.c.line); if (!c(E)) return 0 } } }
        case 'for': return scoped(fx, () => {
          if (s.b.k === 'empty') warn(line, 'for ( ) 後面直接接了分號，迴圈裡什麼都不會做');
          const i = s.init ? st(s.init, fx) : null, c = s.c ? cond(s.c, L) : null, u = s.u ? ex(s.u, fx) : null, uf = u && (u.lv ? u.ref : u.f), b = bodyOf(s.b, fx);
          return E => { const m = E.vis.length; let r = 0; if (i) i(E); for (;;) { tick(line); if (c && !c(E)) break; const q = b(E); if (q === 1) break; if (q === 3) { r = 3; break } if (uf) { R.line = line; uf(E) } } unwind(E, m); return r };
        });
        case 'rfor': return scoped(fx, () => {
          const X = resT(s.te, fx.tv); let e = ex(s.e, fx); if (e.list) { const t = { k: 'vec', e: e.list[0]?.t.k === 'cstr' ? STR : e.list[0]?.t || INT }; const g = cv(e, t, line); e = val(t, g) }
          const ct = e.t; let et = ct.k === 'map' ? { k: 'pair', a: ct.K, b: ct.V } : ct.k === 'str' ? CHAR : ['vec', 'arr', 'set'].includes(ct.k) ? ct.e : err(line, `${ts(ct)} 不能用 for (x : …) 走訪`, `'begin' was not declared in this scope`);
          const ec = e.c || ct.k === 'set', t = X.t.k === 'auto' ? et : X.t; let vs = null, v = null, cc = null, ps;
          if (s.names) { ps = partsOf(et, line); if (ps.length !== s.names.length) err(line, `要拆成 ${ps.length} 個名稱`); vs = s.names.map((n, i) => declare(fx, n, ps[i][1], X.c || (ct.k === 'map' && i === 0), X.ref, line)) }
          else { if (X.ref && !X.c && (ec || !e.lv)) err(line, '這個容器不能用可修改的參考走訪，請加 const'); if (!(X.ref && same(t, et))) cc = cv({ t: et, lv: true, f: () => cc.x }, t, line); v = declare(fx, s.name, t, X.c, X.ref, line) }
          const b = bodyOf(s.b, fx), get = e.lv ? e.ref : E => stk(mk(ct, e.f(E)));
          return E => {
            const m = E.vis.length, c = get(E); let n = 0, r = 0; const sp = R.sp;
            for (;;) {
              tick(line); if (!c.live) rte('正在走訪的容器已經不存在了'); let x;
              if (ct.k === 'str') { if (n >= c.v.length) break; x = X.ref ? chRef(c, n) : mk(CHAR, c.v.charCodeAt(n)) } else { if (n >= c.v.items.length) break; x = c.v.items[n] } n++;
              if (vs) { const y = X.ref ? x : mk(et, copy(et, x.v)); if (!X.ref) stk(y); vs.forEach((q, i) => { E.s[q.slot] = y.v.f[ps[i][0]]; E.vis.push({ n: s.names[i], cell: E.s[q.slot], ref: X.ref }) }) }
              else { if (cc) { cc.x = x.v; x = stk(mk(t, cc(E))) } E.s[v.slot] = x; E.vis.push({ n: s.name, cell: x, ref: X.ref }) }
              const q = b(E); unwind(E, m); R.sp = sp; if (q === 1) break; if (q === 3) { r = 3; break }
            } return r
          }
        });
        case 'switch': {
          const e = ex(s.e, fx); if (!isInt(e.t)) err(line, `switch 只能用整數或字元，不能用 ${ts(e.t)}`, 'switch quantity not an integer'); return scoped(fx, () => {
            const cs = s.cs.map(c => ({ v: c.v ? ex(c.v, fx).f : null, g: stmts(c.l, fx) }));
            return E => { tick(line); const x = e.f(E), m = E.vis.length; let i = cs.findIndex(c => c.v && c.v(E) === x); if (i < 0) i = cs.findIndex(c => !c.v); let r = 0; if (i >= 0) for (; i < cs.length; i++) { r = cs[i].g(E); if (r) break } unwind(E, m); return r === 1 ? 0 : r };
          });
        }
        case 'break': return E => { tick(line); return 1 }; case 'continue': return E => { tick(line); return 2 };
        case 'return': {
          const fn = fx.fn;
          if (!s.e) { if (fn.rt && fn.rt.t.k !== 'void' && fn.rt.t.k !== 'auto') err(line, `這個函式要回傳 ${ts(fn.rt.t)}`, "return-statement with no value"); if (fn.rt?.t.k === 'auto') fn.rt = { t: VOID }; return E => { tick(line); return 3 } }
          const e = ex(s.e, fx); if (!fn.rt || fn.rt.t.k === 'void') { if (fn.rt && e.t.k === 'void') return E => { tick(line); e.f(E); return 3 }; err(line, 'void 函式不能回傳值', "return-statement with a value, in function returning 'void'") }
          if (fn.rt.t.k === 'auto') fn.rt = { ...fn.rt, t: e.t.k === 'cstr' && !fn.lam ? CSTR : e.t };
          if (fn.rt.ref) { if (!e.lv) err(line, '回傳參考時，必須回傳一個變數，不能是暫時的值', 'cannot bind non-const lvalue reference to an rvalue'); if (e.vr && !e.vr.ref && !e.vr.g) warn(line, `回傳了區域變數 ${e.vr.name} 的參考，函式結束它就消失了`); const g = bind(fn.rt, e, line); return E => { tick(line); E.rv = g(E); return 3 } }
          const vr = e.vr; if (vr && !vr.ref && !vr.g && !vr.c && vr.slot < 1000 && same(e.t, fn.rt.t)) return E => { tick(line); const c = E.s[vr.slot]; E.rv = load(c); E.keep = c; return 3 };
          const g = cv(vr && !vr.ref && !vr.g ? { ...e, lv: false } : e, fn.rt.t, line); return E => { tick(line); E.rv = g(E); return 3 };
        }
      }
      err(line, '這種寫法還不支援');
    }

    /* ---------- 編譯：運算式 ---------- */
    const chRef = (c, i) => ({ t: CHAR, live: true, a: c.a + i, get v() { return c.v.charCodeAt(i) }, set v(x) { c.v = c.v.slice(0, i) + String.fromCharCode(x) + c.v.slice(i + 1) } });
    const cellOf = e => e.lv ? e.ref : E => stk(mk(e.t, e.f(E)));
    const lval = (t, ref, c) => ({ t, lv: true, c: !!c, ref, f: E => load(ref(E)) });
    const comm = (a, b) => isFl(a) || isFl(b) ? a.k === 'double' || b.k === 'double' || !isFl(a) || !isFl(b) ? (a.k === 'float' && isInt(b) || b.k === 'float' && isInt(a) ? T('float') : DBL) : a : a.k === 'size' || b.k === 'size' ? SIZE : a.k === 'll' || b.k === 'll' ? LL : INT;
    const w = (t, r, big) => t.k === 'int' ? (r > 2147483647 || r < -2147483648 ? (warn(R.line, 'int 溢位：結果超過約 ±21 億。大數字請用 long long'), big ? big() : r | 0) : r | 0) : t.k === 'll' ? Number.isSafeInteger(r) ? r : big && Number.isInteger(r) ? big() : r : t.k === 'size' ? (r < 0 ? (warn(R.line, 'size_t 沒有負數：減到 0 以下會變成超大的數字'), r + 18446744073709551616) : r >= 18446744073709551616 ? r - 18446744073709551616 : r) : t.k === 'float' ? Math.fround(r) : r;
    function math(op, a, b, t) {
      switch (op) {
        case '+': return w(t, a + b); case '-': return w(t, a - b);
        case '*': return w(t, a * b, t.k === 'int' ? () => Math.imul(a, b) : () => Number(BigInt.asIntN(64, BigInt(a) * BigInt(b))));
        case '/': if (isFl(t)) return a / b; if (b === 0) rte('整數除以 0，程式崩潰', 'Floating point exception'); return Math.trunc(a / b) + 0;
        case '%': if (b === 0) rte('對 0 取餘數，程式崩潰', 'Floating point exception'); return a % b + 0;
        case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case '<<': return t.k === 'int' ? a << b : a * 2 ** b; case '>>': return t.k === 'int' ? a >> b : Math.floor(a / 2 ** b);
      }
    }
    function opCall(op, a, b, line) {
      if (a.t.k !== 'cls' && b?.t.k !== 'cls') return null;
      const nm = 'operator' + op, ms = a.t.k === 'cls' && findMs(a.t.d, nm);
      if (ms) { const { fn, mkA } = pick(ms, b ? [b] : [], line, nm, a.c); return ret(fn, (o => E => { const c = o(E); return invoke(vdisp(fn, c), mkA(E), c) })(cellOf(a))) }
      const fs = fns[nm]; if (fs) { const { fn, mkA } = pick(fs, b ? [a, b] : [a], line, nm); return ret(fn, E => invoke(fn, mkA(E))) }
      return null;
    }
    const vdisp = (fn, c) => { if (!fn.virt) return fn; const r = findVirt(c.v.cls, fn.name, fn.sig, fn.cm) || fn; if (r.pure) rte('呼叫到純虛擬函式', 'pure virtual method called'); return r };
    const ret = (fn, g) => fn.rt?.ref ? lval(fn.rt.t, g, fn.rt.c) : { get t() { return fn.rt ? fn.rt.t : VOID }, f: g };
    function binop(op, a, b, line) {
      if (op === '<<' && a.t.k === 'os') {
        if (b.t.k === 'manip') return { t: OS, lv: true, ref: E => { const o = a.ref(E); b.f(E)(); return o }, f: E => { a.ref(E); b.f(E)() } };
        const u = opCall('<<', a, b, line); if (u) return u;
        const t = b.t, g = b.f; let pr;
        if (t.k === 'fnset') err(line, '函式後面少了 ( )，這樣不會呼叫它'); if (t.k === 'void') err(line, '這個函式沒有回傳值（void），沒東西可以印', "no match for 'operator<<' (operand types are 'std::ostream' and 'void')");
        if (t.k === 'str' || t.k === 'cstr') pr = v => v; else if (t.k === 'char') pr = v => String.fromCharCode(v); else if (t.k === 'bool') pr = v => R.fmt.ba ? v ? 'true' : 'false' : v ? '1' : '0'; else if (isFl(t)) pr = v => gfmt(v, R.fmt.prec, R.fmt.fixed); else if (isInt(t)) pr = v => istr(t, v); else if (t.k === 'ptr' || t.k === 'arr') pr = v => v == null ? '0' : hex(t.k === 'arr' ? v.items[0].a : paddr(v));
        else err(line, `cout 不知道怎麼印 ${ts(t)}。${t.k === 'vec' || t.k === 'map' ? '容器要用迴圈一個一個印' : t.k === 'cls' ? '要印成員，或自己寫 operator<<' : ''}`, `no match for 'operator<<' (operand types are 'std::ostream' and '${ts(t)}')`);
        const go = E => { const o = a.ref(E); let s = pr(g(E)); if (R.fmt.w > s.length) s = R.fmt.left ? s.padEnd(R.fmt.w) : s.padStart(R.fmt.w); R.fmt.w = 0; if (o !== CERR) R.out += s; if (R.out.length > 40000) rte('輸出太多了，可能是無窮迴圈', 'output limit exceeded'); return o };
        return { t: OS, lv: true, ref: go, f: go };
      }
      if (op === '>>' && a.t.k === 'os') err(line, 'cout 要用 <<（資料流向 cout），cin 才用 >>', "no match for 'operator>>'");
      if (op === '<<' && a.t.k === 'is') err(line, 'cin 要用 >>（資料從 cin 流出來），cout 才用 <<', "no match for 'operator<<'");
      if (op === '>>' && a.t.k === 'is') {
        if (!b.lv || b.c) err(line, 'cin >> 後面必須是可以修改的變數', "no match for 'operator>>'"); const t = b.t; if (!isNum(t) && t.k !== 'str') err(line, `cin 不能直接讀進 ${ts(t)}`, "no match for 'operator>>'");
        const go = E => {
          const o = a.ref(E), c = b.ref(E); if (!R.isOK) return o; while (/\s/.test(R.inp[R.ip] || '')) R.ip++;
          const rest = R.inp.slice(R.ip), m = t.k === 'str' ? rest.match(/^\S+/) : t.k === 'char' ? rest.match(/^\S/) : isFl(t) ? rest.match(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/) : rest.match(/^[+-]?\d+/);
          if (!m) { R.isOK = false; if (!rest) warn(R.line, 'cin 讀不到東西了：輸入框裡的資料已經用完'); else warn(R.line, `cin 想讀 ${ts(t)}，但輸入是「${dec(rest.split(/\s/)[0])}」，讀取失敗`); if (isNum(t)) store(c, 0); return o }
          R.ip += m[0].length; store(c, t.k === 'str' ? m[0] : t.k === 'char' ? m[0].charCodeAt(0) : num(t, +m[0])); return o
        }; return { t: IS, lv: true, ref: go, f: go };
      }
      if (op === '&&' || op === '||') { const x = truth(a, line), y = truth(b, line); return val(BOOL, op === '&&' ? E => x(E) && y(E) ? 1 : 0 : E => x(E) || y(E) ? 1 : 0) }
      const u = opCall(op, a, b, line); if (u) return u;
      const A = a.t, B = b.t, x = a.f, y = b.f, CMP = ['==', '!=', '<', '>', '<=', '>='].includes(op);
      if (CMP) {
        const c = { '==': (p, q) => p === q, '!=': (p, q) => p !== q, '<': (p, q) => p < q, '>': (p, q) => p > q, '<=': (p, q) => p <= q, '>=': (p, q) => p >= q }[op], S = t => t.k === 'str' || t.k === 'cstr';
        if (isNum(A) && isNum(B)) { const t = comm(A, B); if (t.k === 'size' && A.k !== B.k) return val(BOOL, E => c(num(SIZE, x(E)), num(SIZE, y(E))) ? 1 : 0); return val(BOOL, E => c(x(E), y(E)) ? 1 : 0) }
        if (S(A) && S(B) && (A.k === 'str' || B.k === 'str')) return val(BOOL, E => c(x(E), y(E)) ? 1 : 0);
        const P = e => e.t.k === 'ptr' ? E => paddr(e.f(E)) : e.t.k === 'null' ? () => 0 : e.t.k === 'arr' ? E => e.f(E).items[0].a : e.t.k === 'uptr' ? E => e.f(E).p?.a || 0 : e.t.k === 'sptr' ? E => e.f(E).c?.p.a || 0 : null, p = P(a), q = P(b);
        if (p && q) { if (A.k === 'ptr' && B.k === 'ptr') return val(BOOL, E => { const m = x(E), n = y(E); return (m?.a && n?.a && m.a === n.a ? c(m.i, n.i) : c(paddr(m), paddr(n))) ? 1 : 0 }); return val(BOOL, E => c(p(E), q(E)) ? 1 : 0) }
        if (same(A, B) && (A.k === 'vec' || A.k === 'pair')) return val(BOOL, E => c(cmpV(A, x(E), y(E)), 0) ? 1 : 0);
        if (S(A) && B.k === 'char' || S(B) && A.k === 'char') err(line, "string 不能跟 char 比較。單一字元用單引號，字串用雙引號", `no match for 'operator${op}'`);
        if (A.k === 'char' && B.k === 'cstr' || B.k === 'char' && A.k === 'cstr') err(line, '左右一邊是字元、一邊是字串。單一字元要用單引號', 'ISO C++ forbids comparison between pointer and integer');
        err(line, `${ts(A)} 和 ${ts(B)} 不能用 ${op} 比較`, `no match for 'operator${op}' (operand types are '${ts(A)}' and '${ts(B)}')`);
      }
      if (op === '+' && (A.k === 'str' || B.k === 'str')) {
        const S = e => e.t.k === 'str' || e.t.k === 'cstr' ? e.f : e.t.k === 'char' ? E => String.fromCharCode(e.f(E)) : isNum(e.t) ? err(line, '字串不能直接加數字，要先用 to_string(數字)', `no match for 'operator+' (operand types are '${ts(A)}' and '${ts(B)}')`) : err(line, `字串不能加 ${ts(e.t)}`), p = S(a), q = S(b); return val(STR, E => p(E) + q(E));
      }
      if (A.k === 'cstr' || B.k === 'cstr') err(line, op === '+' && A.k === B.k ? '兩個用雙引號直接寫的字串不能相加，至少一邊要先變成 string' : '字面字串不能這樣運算，先把它存成 string', `invalid operands of types '${ts(A)}' and '${ts(B)}' to binary 'operator${op}'`);
      const pa = A.k === 'arr' ? val({ k: 'ptr', e: A.e }, cv(a, { k: 'ptr', e: A.e, c: a.c }, line)) : a;
      if (pa.t.k === 'ptr' && isInt(B) && '+-'.includes(op)) return val(pa.t, E => { const p = pa.f(E), n = op === '+' ? y(E) : -y(E); return padd(p, n) });
      if (A.k === 'ptr' && B.k === 'ptr' && op === '-') return val(LL, E => { const p = x(E), q = y(E); return p.a ? p.i - q.i : 0 });
      if (isNum(A) && isNum(B)) {
        if ('%&|^<<>>'.includes(op) && (isFl(A) || isFl(B))) err(line, `${op} 只能用在整數`, `invalid operands of types '${ts(A)}' and '${ts(B)}' to binary 'operator${op}'`);
        const t = op === '<<' || op === '>>' ? comm(A, INT) : comm(A, B); return val(t, E => { const p = x(E); return math(op, p, y(E), t) });
      }
      err(line, `${ts(A)} 和 ${ts(B)} 不能用 ${op} 運算`, `no match for 'operator${op}' (operand types are '${ts(A)}' and '${ts(B)}')`);
    }
    const padd = (p, n) => { if (!p) rte('不能對 nullptr 做加減'); if (p.a) return { a: p.a, i: p.i + n }; if (n === 0) return p; return { a: [p.c], i: n } };
    const wr = (e, line, what) => { if (!e.lv) err(line, `等號左邊必須是變數，不能是一個算出來的值`, 'lvalue required as left operand of assignment'); if (e.c) err(line, e.vr ? `${e.vr.name} 是 const（唯讀），不能修改` : '這個東西是 const（唯讀），不能修改', `assignment of read-only ${e.vr ? `variable '${e.vr.name}'` : 'location'}`) };
    const CERR = mk(OS, 0), COUT = mk(OS, 0), CIN = mk(IS, 0);
    const ptrTo = c => c.own ? { a: c.own, i: c.own.indexOf(c) } : { c };
    let lamId = 0;
    const acc = (m, fx, line, what) => { if (m.acc === 'public' || !m.acc) return; const c = fx.cls || fx.outer?.cls; if (c === m.d || (m.acc === 'protected' && c && derives(c, m.d))) return; err(line, `${what} 是 ${m.acc}，從 ${m.d.name} 外面不能直接使用`, `'${m.d.name}::${what}' is ${m.acc} within this context`) };

    function ex(e, fx) {
      const line = e.line;
      switch (e.k) {
        case 'num': return val(T(e.t), () => e.v); case 'str': return val(CSTR, () => e.v); case 'chr': return val(CHAR, () => e.v); case 'bool': return val(BOOL, () => e.v); case 'null': return val(NUL, () => null); case 'npos': return val(SIZE, () => 18446744073709551616);
        case 'list': { const l = e.items.map(x => ex(x, fx)); return { t: T('list'), list: l, f: () => err(line, '這裡不能用 { }') } }
        case 'comma': { const a = ex(e.a, fx), b = ex(e.b, fx); return val(b.t, E => { a.lv ? a.ref(E) : a.f(E); return b.f(E) }) }
        case 'this': if (!fx.cls) err(line, 'this 只能在成員函式裡使用', "invalid use of 'this' in non-member function"); return val({ k: 'ptr', e: { k: 'cls', d: fx.cls }, c: fx.cm }, E => ({ c: E.th }));
        case 'id': return idE(e, fx);
        case 'sizeof': { const t = e.te ? resT(e.te, fx.tv).t : ex(e.e, fx).t; return val(SIZE, () => sizeOf(t)) }
        case 'bin': return binop(e.op, ex(e.a, fx), ex(e.b, fx), line);
        case 'cond': {
          const c = cond(e.c, { fx, line }), a = ex(e.a, fx), b = ex(e.b, fx); if (a.lv && b.lv && same(a.t, b.t)) return lval(a.t, E => c(E) ? a.ref(E) : b.ref(E), a.c || b.c);
          const t = same(a.t, b.t) ? a.t : isNum(a.t) && isNum(b.t) ? comm(a.t, b.t) : [a.t.k, b.t.k].sort().join() === 'cstr,str' ? STR : a.t.k === 'null' ? b.t : b.t.k === 'null' ? a.t : err(line, `? : 兩邊的型別不一樣：${ts(a.t)} 和 ${ts(b.t)}`, "operands to '?:' have different types"); const x = cv(a, t, line), y = cv(b, t, line); return val(t, E => c(E) ? x(E) : y(E));
        }
        case 'asg': {
          const a = ex(e.a, fx), b = ex(e.b, fx);
          if (e.op === '=') { if (a.t.k !== 'cls' || a.c || !a.lv) wr(a, line); const u = a.t.k === 'cls' && findMs(a.t.d, 'operator=') && opCall('=', a, b, line); if (u) return u; const g = cv(b, a.t, line), r = E => { const v = g(E), c = a.ref(E); if (c.t.k === 'cls' && c.v.f === v.f) return c; store(c, v); return c }; return lval(a.t, r) }
          const op = e.op.slice(0, -1), u = a.t.k === 'cls' && opCall(e.op, a, b, line); if (u) return u; wr(a, line);
          if (a.t.k === 'str' && op === '+') { const g = b.t.k === 'char' ? E => String.fromCharCode(b.f(E)) : b.t.k === 'str' || b.t.k === 'cstr' ? b.f : err(line, '字串 += 後面要接字串或字元；數字請先 to_string()', `no match for 'operator+='`); return lval(STR, E => { const v = g(E), c = a.ref(E); store(c, load(c) + v); return c }) }
          let H; const r = binop(op, { t: a.t, f: () => H }, b, line), g = cv(r, a.t, line); return lval(a.t, E => { const c = a.ref(E), h = H; H = load(c); const cur = H; const bv = b.f; H = cur; const v = g(E); H = h; store(c, v); return c });
        }
        case 'post': case 'un': return unE(e, fx, line);
        case 'idx': return idxE(ex(e.a, fx), ex(e.i, fx), line);
        case 'mem': return memE(e, fx, line);
        case 'call': return callE(e, fx, line);
        case 'cast': { const t = resT(e.te, fx.tv).t; const a = ex(e.e, fx); return val(t, isNum(t) && isNum(a.t) ? E => num(t, a.f(E)) : cv(a, t, line)) }
        case 'ctor': { const t = resT(e.te, fx.tv).t, as = e.args.map(x => ex(x, fx)); return val(t, e.brace ? listTo({ list: as }, t, line) : initArgs(t, as, line)) }
        case 'make_unique': case 'make_shared': { const t = resT(e.te, fx.tv).t, g = initArgs(t, e.args.map(x => ex(x, fx)), line), u = e.k === 'make_unique'; return val({ k: u ? 'uptr' : 'sptr', e: t }, E => { const c = hnew(t, g(E)); return u ? { p: c } : { c: { p: c, n: 1 } } }) }
        case 'new': {
          const t = resT(e.te, fx.tv).t;
          if (e.n) { const n = cv(ex(e.n, fx), INT, line), d = defv(t, line, !!e.init), l = e.init ? e.init.items.map(x => cv(ex(x, fx), t, line)) : [], un = !e.init && isUn(t); return val({ k: 'ptr', e: t }, E => { const k = n(E); if (k < 0 || k > 2e5) rte('new 的大小不合理', 'std::bad_array_new_length'); const vs = Array.from({ length: k }, (_, i) => l[i] ? l[i](E) : d(E)), its = items(t, vs); if (un) its.forEach(c => c.un = true); const c = mk({ k: 'arr', e: t, n: k }, { items: its }); place(c, halloc(k * sizeOf(t))); R.heap.push({ c, arr: true }); return { a: its, i: 0 } }) }
          const g = e.brace ? listTo({ list: e.args.map(x => ex(x, fx)) }, t, line) : e.args ? initArgs(t, e.args.map(x => ex(x, fx)), line) : defv(t, line), un = !e.args && isUn(t); return val({ k: 'ptr', e: t }, E => ({ c: hnew(t, g(E), un) }));
        }
        case 'del': {
          const a = ex(e.a, fx); if (a.t.k !== 'ptr') err(line, a.t.k === 'uptr' || a.t.k === 'sptr' ? '智慧指標會自己釋放，不需要 delete' : 'delete 後面要接指標', `type '${ts(a.t)}' argument given to 'delete', expected pointer`);
          return val(VOID, E => {
            const p = a.f(E); if (p == null) return; const h = p.a ? R.heap.find(h => h.arr && h.c.v.items === p.a) : R.heap.find(h => h.c === p.c);
            if (!h) rte('delete 只能用在 new 出來的東西，這個在堆疊上', 'free(): invalid pointer'); if (h.freed) rte('同一塊記憶體被 delete 兩次了', 'free(): double free detected');
            if (!!h.arr !== e.arr) rte(h.arr ? 'new[] 出來的陣列要用 delete[]' : '單一物件要用 delete，不是 delete[]', 'alloc-dealloc-mismatch'); if (h.arr) { destroy(h.c); h.freed = true } else release(h.c, a.t.e);
          });
        }
        case 'lam': {
          const f = { name: 'lambda', label: 'lambda', lam: true, ps: e.ps.map(q => ({ name: q.name, T: resT(q.te, fx.tv) })), rt: e.ret ? resT(e.ret, fx.tv) : { t: AUTO } }; if (f.ps.some(q => q.T.t.k === 'auto')) err(line, '這個學習引擎的 lambda 參數要寫明型別（真正的 C++ 可以用 auto）');
          const lx = newFx({ outer: fx, lam: e, tv: fx.tv, fn: f, order: fx.order }); f.ps.forEach(q => declare(lx, q.name, q.T.t, q.T.c, q.T.ref, line)); f.code = stmts(e.body.l, lx); if (f.rt.t.k === 'auto') f.rt = { t: VOID };
          const caps = lx.caps; return val({ k: 'lam', fn: f, id: ++lamId }, E => ({ caps: caps.map(c => ({ name: c.name, slot: c.slot, cell: c.by ? c.e.ref(E) : stk(mk(c.t, copy(c.t, c.e.f(E)))) })) }));
        }
      }
      err(line || 0, '這種寫法還不支援');
    }
    function idE(e, fx) {
      const n = e.name, line = e.line; let v;
      if (e.q) return { t: T('fnset'), q: e.q, name: n, f: () => 0 };
      if (!e.std && (v = lookup(fx, n))) return varE(v);
      const cl = fx.cls;
      if (cl && !e.std) { const f = findF(cl, n); if (f) { if (f.d !== cl && f.acc === 'private') err(line, `${n} 是父類別 ${f.d.name} 的 private 成員，子類別也不能碰。可改成 protected`, `'${f.d.name}::${n}' is private within this context`); return { ...lval(f.t, E => E.th.v.f[n] || rte(`${n} 還沒初始化`), f.c || (fx.cm && !f.ref)), vr: null, fld: true } } if (findMs(cl, n)) return { t: T('fnset'), ms: findMs(cl, n), name: n, self: true, f: () => 0 } }
      if (!e.std && fns[n]) { if (fns[n][0].order > (fx.order ?? 1e9)) err(line, `C++ 從上往下讀，這裡還沒看到 ${n}。把 ${n} 的定義（或宣告）移到前面`, `'${n}' was not declared in this scope`); return { t: T('fnset'), fs: fns[n], targs: e.targs, name: n, f: () => 0 } }
      if (STDF.has(n)) {
        prog.stdOK(e.tok || { v: n, std: e.std, line });
        switch (n) { case 'cout': return { t: OS, lv: true, ref: () => COUT, f: () => 0 }; case 'cerr': return { t: OS, lv: true, ref: () => CERR, f: () => 0 }; case 'cin': return { t: IS, lv: true, ref: () => CIN, f: () => 0 }; case 'endl': return val(MANIP, () => () => { R.out += '\n' }); case 'fixed': return val(MANIP, () => () => { R.fmt.fixed = true }); case 'boolalpha': return val(MANIP, () => () => { R.fmt.ba = true }); case 'left': return val(MANIP, () => () => { R.fmt.left = true }); case 'right': return val(MANIP, () => () => { R.fmt.left = false }) }
        return { t: T('fnset'), std: n, name: n, f: () => 0 };
      }
      const py = { len: '容器的長度用 .size()', print: '輸出用 cout <<', input: '輸入用 cin >>', range: '用 for (int i = 0; i < n; i++)', str: '用 to_string()', self: '用 this->，或直接寫成員名稱', append: '用 push_back', elif: '用 else if' }[n];
      if (NOSUP[n]) err(line, `這個學習引擎還不支援 ${NOSUP[n]}（真正的 C++ 有）`);
      err(line, `「${n}」還沒有宣告。${py ? 'Python 的 ' + n + ' 在 C++ 裡：' + py : '檢查有沒有拼錯，或先寫型別宣告它'}`, `'${n}' was not declared in this scope`);
    }
    function unE(e, fx, line) {
      const a = ex(e.a, fx), t = a.t;
      if (e.op === '++' || e.op === '--') {
        wr(a, line); const d = e.op === '++' ? 1 : -1; if (!isNum(t) && t.k !== 'ptr') err(line, `${ts(t)} 不能用 ${e.op}`);
        const nx = t.k === 'ptr' ? v => padd(v, d) : v => t.k === 'char' ? num(t, v + d) : w(t, v + d); if (e.k === 'post') return val(t, E => { const c = a.ref(E), v = load(c); store(c, nx(v)); return v }); return lval(t, E => { const c = a.ref(E); store(c, nx(load(c))); return c });
      }
      if (e.op === '!') { const g = truth(a, line); return val(BOOL, E => g(E) ? 0 : 1) }
      if (e.op === '*') { if (t.k === 'arr') return lval(t.e, E => a.ref(E).v.items[0], a.c); if (!['ptr', 'uptr', 'sptr'].includes(t.k)) err(line, `* 只能用在指標上，但這是 ${ts(t)}`, `invalid type argument of unary '*' (have '${ts(t)}')`); return lval(t.e, pt(a), t.c) }
      if (e.op === '&') { if (!a.lv) err(line, '& 只能取變數的位址，暫時的值沒有固定位址', "lvalue required as unary '&' operand"); return val({ k: 'ptr', e: t, c: !!a.c }, E => ptrTo(a.ref(E))) }
      const u = opCall(e.op, a, null, line); if (u) return u; if (!isNum(t)) err(line, `${ts(t)} 不能用 ${e.op}`, `wrong type argument to unary ${e.op}`);
      const rt = t.k === 'char' || t.k === 'bool' ? INT : t; return val(rt, e.op === '-' ? E => w(rt, -a.f(E)) + 0 : e.op === '~' ? E => ~a.f(E) : a.f);
    }
    const pt = a => a.t.k === 'ptr' ? E => deref(a.f(E)) : a.t.k === 'uptr' ? E => { const p = a.f(E).p; return deref(p ? { c: p } : null) } : E => { const c = a.f(E).c; return deref(c ? { c: c.p } : null) };
    function idxE(a, i, line) {
      const t = a.t, u = t.k === 'cls' && opCall('[]', a, i, line); if (u) return u;
      if (t.k === 'map') { if (a.c) err(line, 'const map 不能用 [ ]（它可能會新增元素），請用 at()', "passing 'const std::map' as 'this' argument discards qualifiers"); const k = cv(i, t.K, line), d = defv(t.V, line, true); return lval(t.V, E => { const c = a.ref(E); load(c); return mPut(t, c.v, k(E), null, d(E)).v.f.second.v === null && t.V.k !== 'ptr' ? (() => { const q = mPut(t, c.v, k(E)).v.f.second; q.v = d(E); return q })() : mPut(t, c.v, k(E)).v.f.second }) }
      if (!isInt(i.t)) err(line, `[ ] 裡要放整數，不是 ${ts(i.t)}`, `no match for 'operator[]'`);
      const g = i.f, bad = (k, n) => rte(k < 0 ? `索引 ${k} 是負的。C++ 沒有 Python 的 [-1]，最後一個用 back()` : `索引 ${k} 超出範圍，這裡只有 ${n} 個元素（0～${n - 1}）。真正的 C++ 不會擋你，會讀到垃圾或崩潰`, 'undefined behavior: index out of bounds');
      const fixI = k => k >= 9e18 ? k - 18446744073709551616 : k;
      if (t.k === 'vec' || t.k === 'arr') { const o = cellOf(a); return lval(t.e, E => { const c = o(E); load(c); const l = c.v.items, k = fixI(g(E)); return l[k] || bad(k, l.length) }, a.c) }
      if (t.k === 'str') { const o = cellOf(a); return lval(CHAR, E => { const c = o(E), k = fixI(g(E)); if (k < 0 || k >= load(c).length) bad(k, c.v.length); return chRef(c, k) }, a.c) }
      if (t.k === 'cstr') return val(CHAR, E => a.f(E).charCodeAt(g(E)) || 0);
      if (t.k === 'ptr') return lval(t.e, E => deref(padd(a.f(E), g(E))), t.c);
      err(line, `${ts(t)} 不能用 [ ]`, `no match for 'operator[]' (operand types are '${ts(t)}' and 'int')`);
    }
    function objOf(e, fx, line) {
      const o = ex(e.o, fx), P = ['ptr', 'uptr', 'sptr'].includes(o.t.k);
      if (e.arrow) { if (!P) err(line, `-> 要用在指標上；這是一般物件，請用 .`, `base operand of '->' has non-pointer type '${ts(o.t)}'`); return lval(o.t.e, pt(o), o.t.c) }
      if (o.t.k === 'ptr') err(line, `這是指標，要用 -> 而不是 .`, `request for member '${e.name}' in something, which is of pointer type '${ts(o.t)}' (maybe you meant to use '->' ?)`); return o;
    }
    function memE(e, fx, line) {
      const o = objOf(e, fx, line), t = o.t, n = e.name;
      if (t.k === 'cls') {
        const f = findF(t.d, n); if (f) { acc(f, fx, line, n); const c = cellOf(o); return lval(f.t, E => { const x = c(E); if (!x.live) rte('這個物件已經不存在了（懸空）', 'use after free'); return x.v.f[n] }, (o.c && !f.ref) || f.c) }
        const ms = findMs(t.d, n); if (ms) return { t: T('fnset'), ms, name: n, obj: o, f: () => 0 }; err(line, `${t.d.name} 沒有叫 ${n} 的成員`, `'class ${t.d.name}' has no member named '${n}'`);
      }
      if (t.k === 'pair') { if (n !== 'first' && n !== 'second') err(line, 'pair 只有 first 和 second'); const c = cellOf(o); return lval(n === 'first' ? t.a : t.b, E => c(E).v.f[n], o.c) }
      if (isNum(t)) err(line, `${ts(t)} 沒有任何成員可以用「.」取`, `request for member '${n}' in something, which is of non-class type '${ts(t)}'`);
      return { t: T('fnset'), bi: o, name: n, f: () => 0 };
    }
    /* 給演算法用：把可呼叫的東西變成 (E) => (cell...) => 值 */
    function callable(f, argTs, line) {
      const H = [], as = argTs.map((t, i) => ({ t, lv: true, c: false, ref: () => H[i], f: () => load(H[i]) })); let fn, mkA, caps = null;
      if (f.t.k === 'lam') { fn = f.t.fn; const p = pick([fn], as, line, 'lambda'); mkA = p.mkA; caps = f.f } else if (f.fs) { ({ fn, mkA } = pick(f.fs, as, line, f.name)) } else if (f.t.k === 'cls' && findMs(f.t.d, 'operator()')) { ({ fn, mkA } = pick(findMs(f.t.d, 'operator()'), as, line, 'operator()')); const o = cellOf(f); return { t: fn.rt.t, g: E => { const c = o(E); return (...x) => { x.forEach((q, i) => H[i] = q); return invoke(fn, mkA(E), c) } } } }
      else err(line, '這裡需要一個函式或 lambda');
      return { t: fn.rt.t, g: E => { const cp = caps ? caps(E).caps : null; return (...x) => { x.forEach((q, i) => H[i] = q); const r = invoke(fn, mkA(E), null, cp); return fn.rt.ref ? r.v : r } } };
    }
    function lessOf(t, line) { if (t.k === 'cls') { const H = []; const mkE = i => ({ t, lv: true, c: true, ref: () => H[i], f: () => H[i].v }), u = opCall('<', mkE(0), mkE(1), line); if (!u) err(line, `${t.d.name} 沒有定義 <，不能直接排序。請給 sort 一個比較用的 lambda`, `no match for 'operator<'`); return E => (a, b) => { H[0] = a; H[1] = b; return u.f(E) } } return () => (a, b) => cmpV(t, a.v, b.v) < 0 }

    function callE(e, fx, line) {
      const f = ex(e.f, fx), as = e.args.map(a => ex(a, fx)); as.forEach(a => { if (a.t.k === 'void') err(line, '參數裡的函式沒有回傳值（void）', 'invalid use of void expression') });
      if (f.t.k === 'lam') { const { fn, mkA } = pick([f.t.fn], as, line, 'lambda'); return ret(fn, E => { const cp = f.f(E).caps; return invoke(fn, mkA(E), null, cp) }) }
      if (f.t.k === 'cls') { const u = findMs(f.t.d, 'operator()'); if (u) { const { fn, mkA } = pick(u, as, line, 'operator()', f.c), o = cellOf(f); return ret(fn, E => { const c = o(E); return invoke(fn, mkA(E), c) }) } }
      if (f.t.k !== 'fnset') err(line, `這不是函式，不能用 ( ) 呼叫`, 'expression cannot be used as a function');
      if (f.q) { let d = fx.cls; while (d && d.name !== f.q && d.tplOf !== f.q) d = d.base; if (!d) err(line, `${f.q}::${f.name} 只能在它的子類別裡這樣呼叫`, 'cannot call member function without object'); const ms = findMs(d, f.name) || err(line, `${f.q} 沒有 ${f.name}`), { fn, mkA } = pick(ms, as, line, f.name); return ret(fn, E => invoke(fn, mkA(E), E.th)) }
      if (f.ms) {
        if (f.self) { const { fn, mkA } = pick(f.ms, as, line, f.name, fx.cm); return ret(fn, E => invoke(vdisp(fn, E.th), mkA(E), E.th)) }
        const { fn, mkA } = pick(f.ms, as, line, f.name, f.obj.c); acc(fn, fx, line, f.name); const o = cellOf(f.obj); return ret(fn, E => { const c = o(E); if (!c.live) rte('對已經不存在的物件呼叫函式', 'use after free'); return invoke(vdisp(fn, c), mkA(E), c) });
      }
      if (f.fs) {
        let cs = f.fs.filter(x => x.order <= (fx.order ?? 1e9)); if (f.targs) { const ta = f.targs.map(t => resT(t, fx.tv).t); cs = cs.filter(x => x.tpl).map(x => instT(x, as, ta)).filter(Boolean) }
        const { fn, mkA } = pick(cs, as, line, f.name); return ret(fn, E => invoke(fn, mkA(E)));
      }
      if (f.bi) return method(f.bi, f.name, as, line);
      return stdCall(f.name, as, line);
    }
    function method(o, n, as, line) {
      const t = o.t, K = t.k, g = o.f, c = cellOf(o), A = as.map(a => a.f), cnt = (lo, hi = lo) => { if (as.length < lo || as.length > hi) err(line, `${n}() 的參數數量不對`, `no matching function for call to '${n}'`) }, mut = () => { if (o.c) err(line, `這個 ${ts(t)} 是 const，不能用 ${n}() 修改`, `passing 'const ${ts(t)}' as 'this' argument discards qualifiers`) };
      const no = () => { const py = { append: K === 'vec' ? 'push_back(x)' : '+=', len: 'size()', pop: 'pop_back()', items: 'for (auto& [k, v] : m)', keys: 'for (auto& [k, v] : m)', upper: '逐字元 toupper()', split: '自己寫迴圈切開', add: 'insert(x)', get: 'count() 或 find()', remove: 'erase()' }[n]; err(line, `${ts(t)} 沒有 ${n}()。${py ? '可以用 ' + py : ''}`, `'class std::${ts(t)}' has no member named '${n}'`) };
      const I = i => cv(as[i], INT, line), it = K === 'map' ? { k: 'pair', a: t.K, b: t.V } : K === 'str' ? CHAR : t.e;
      if (K === 'uptr' || K === 'sptr') switch (n) { case 'get': return val({ k: 'ptr', e: t.e }, E => { const v = g(E), p = K === 'uptr' ? v.p : v.c?.p; return p ? { c: p } : null }); case 'reset': mut(); return val(VOID, E => { const x = c(E), old = x.v, nv = as[0] ? initArgs(t, as, line)(E) : { p: null, c: null }; x.v = nv; fin(t, old) }); case 'use_count': if (K === 'sptr') return val(LL, E => g(E).c?.n || 0); break; case 'release': if (K === 'uptr') return val({ k: 'ptr', e: t.e }, E => { const v = g(E), p = v.p; v.p = null; return p ? { c: p } : null }) }
      const seq = v => K === 'str' ? v : v.items;
      if (['vec', 'str', 'map', 'set'].includes(K)) switch (n) {
        case 'size': case 'length': if (n === 'length' && K !== 'str') no(); cnt(0); return val(SIZE, E => seq(g(E)).length); case 'empty': cnt(0); return val(BOOL, E => seq(g(E)).length ? 0 : 1);
        case 'clear': mut(); return val(VOID, E => { const x = c(E); load(x); if (K === 'str') x.v = ''; else { const l = x.v.items.splice(0); l.forEach(destroy) } });
        case 'begin': case 'end': if (K === 'str') { return val({ k: 'ptr', e: CHAR, str: true }, E => { const x = c(E), a = Array.from(x.v, (_, i) => chRef(x, i)); return { a, i: n === 'begin' ? 0 : a.length, str: x } }) } return val({ k: 'ptr', e: it, c: o.c || K === 'set' }, E => { const x = c(E); load(x); return { a: x.v.items, i: n === 'begin' ? 0 : x.v.items.length } });
      }
      if (K === 'vec') switch (n) {
        case 'push_back': case 'emplace_back': { mut(); if (n === 'push_back') cnt(1); const v = n === 'push_back' ? cv(as[0], t.e, line) : initArgs(t.e, as, line); return val(VOID, E => { const x = v(E), q = c(E); load(q); q.v.items.push(mk(t.e, x)); if (q.v.items.length > 2e5) rte('vector 長太大了，可能是無窮迴圈'); const s = q.v, k = s.items.length; if (k > (s.cap || 0)) grow(s, t); else { const y = s.items[k - 1]; y.own = s.items; place(y, s.base + (k - 1) * sizeOf(t.e)) } }) }
        case 'pop_back': mut(); cnt(0); return val(VOID, E => { const q = c(E); if (!load(q).items.length) rte('對空的 vector 做 pop_back()', 'undefined behavior'); destroy(q.v.items.pop()) });
        case 'back': case 'front': return lval(t.e, E => { const l = load(c(E)).items; if (!l.length) rte(`vector 是空的，沒有 ${n}()`, 'undefined behavior'); return l[n === 'back' ? l.length - 1 : 0] }, o.c);
        case 'at': { cnt(1); const i = I(0); return lval(t.e, E => { const l = load(c(E)).items, k = i(E); return l[k] || rte(`at(${k}) 超出範圍，vector 只有 ${l.length} 個元素`, "terminate called after throwing an instance of 'std::out_of_range'") }, o.c) }
        case 'capacity': return val(SIZE, E => { const q = c(E); return q.v.cap || 0 }); case 'reserve': { mut(); const i = I(0); return val(VOID, E => { const q = c(E), k = i(E); if (k > (q.v.cap || 0)) { q.v.cap = k; q.v.base = halloc(k * sizeOf(t.e)); grow(q.v, t) } }) }
        case 'resize': { mut(); const i = I(0), d = as[1] ? cv(as[1], t.e, line) : defv(t.e, line, true); return val(VOID, E => { const q = c(E), k = i(E); while (q.v.items.length > k) destroy(q.v.items.pop()); while (q.v.items.length < k) q.v.items.push(mk(t.e, d(E))); grow(q.v, t) }) }
        case 'insert': { mut(); cnt(2); if (as[0].t.k !== 'ptr') err(line, 'insert 的第一個參數要用迭代器，例如 v.begin() + 1', 'no matching function'); const v = cv(as[1], t.e, line); return val(as[0].t, E => { const p = A[0](E), q = c(E); q.v.items.splice(p.i, 0, mk(t.e, v(E))); grow(q.v, t); return { a: q.v.items, i: p.i } }) }
        case 'erase': { mut(); if (as[0].t.k !== 'ptr') err(line, 'erase 要用迭代器，例如 v.erase(v.begin() + 1)', 'no matching function'); return val(as[0].t, E => { const p = A[0](E), z = A[1] ? A[1](E).i : p.i + 1, q = c(E); if (p.i >= q.v.items.length && !A[1]) rte('erase 的位置超出範圍'); q.v.items.splice(p.i, z - p.i).forEach(destroy); grow(q.v, t); return { a: q.v.items, i: p.i } }) }
      }
      if (K === 'str') switch (n) {
        case 'push_back': { mut(); const v = cv(as[0], CHAR, line); return val(VOID, E => { const q = c(E); q.v += String.fromCharCode(v(E)) }) } case 'pop_back': mut(); return val(VOID, E => { const q = c(E); q.v = q.v.slice(0, -1) });
        case 'substr': { cnt(1, 2); const a = I(0), b = as[1] ? cv(as[1], LL, line) : null; return val(STR, E => { const s = g(E), i = a(E); if (i > s.length || i < 0) rte('substr 的起點超出字串', "terminate called after throwing an instance of 'std::out_of_range'"); return b ? s.substr(i, b(E)) : s.slice(i) }) }
        case 'find': { const p = as[0].t.k === 'char' ? E => String.fromCharCode(A[0](E)) : cv(as[0], STR, line), s = as[1] ? I(1) : () => 0; return val(SIZE, E => { const r = g(E).indexOf(p(E), s(E)); return r < 0 ? 18446744073709551616 : r }) }
        case 'back': case 'front': return lval(CHAR, E => { const q = c(E); if (!q.v.length) rte('字串是空的'); return chRef(q, n === 'back' ? q.v.length - 1 : 0) }, o.c); case 'at': { const i = I(0); return lval(CHAR, E => { const q = c(E), k = i(E); if (k < 0 || k >= q.v.length) rte(`at(${k}) 超出範圍`, "terminate called after throwing an instance of 'std::out_of_range'"); return chRef(q, k) }, o.c) }
        case 'append': { mut(); const v = cv(as[0], STR, line); return lval(STR, E => { const q = c(E); q.v += v(E); return q }) }
      }
      if (K === 'map' || K === 'set') {
        const kt = K === 'map' ? t.K : t.e, key = () => { cnt(1); return cv(as[0], kt, line) };
        switch (n) {
          case 'count': case 'contains': { const k = key(); return val(n === 'count' ? SIZE : BOOL, E => mPos(t, g(E), k(E))[1] ? 1 : 0) } case 'find': { const k = key(); return val({ k: 'ptr', e: it, c: o.c || K === 'set' }, E => { const v = g(E), [i, h] = mPos(t, v, k(E)); return { a: v.items, i: h ? i : v.items.length } }) }
          case 'erase': { mut(); if (as[0].t.k === 'ptr' && kt.k !== 'ptr') return val(VOID, E => { const p = A[0](E); c(E).v.items.splice(p.i, 1).forEach(destroy) }); const k = key(); return val(SIZE, E => { const v = c(E).v, [i, h] = mPos(t, v, k(E)); if (h) v.items.splice(i, 1).forEach(destroy); return h ? 1 : 0 }) }
          case 'insert': { mut(); if (K === 'set') { const k = key(); return val(VOID, E => { sAdd(t, c(E).v, k(E)) }) } const p = cv(as[0], it, line); return val(VOID, E => { const v = p(E); mPut(t, c(E).v, v.f.first.v, v.f.second.v) }) }
          case 'at': if (K === 'map') { const k = key(); return lval(t.V, E => { const v = c(E).v, x = k(E), [i, h] = mPos(t, v, x); if (!h) rte('map 裡沒有這個鍵', "terminate called after throwing an instance of 'std::out_of_range'"); return v.items[i].v.f.second }, o.c) }
        }
      }
      no();
    }
    function stdCall(n, as, line) {
      const A = as.map(a => a.f), cnt = (lo, hi = lo) => { if (as.length < lo || as.length > hi) err(line, `${n}() 的參數數量不對`, `no matching function for call to '${n}'`) };
      const rng = () => { if (as.length < 2 || as[0].t.k !== 'ptr' || as[1].t.k !== 'ptr') err(line, `${n} 要給一段範圍，例如 ${n}(v.begin(), v.end())`, `no matching function for call to '${n}'`); return as[0].t.e }, R2 = E => { const a = A[0](E), b = A[1](E); return [a, a.a ? a.a.slice(a.i, b.i) : []] };
      switch (n) {
        case 'max': case 'min': {
          if (as.length === 1 && as[0].list) { const l = as[0].list, fs = l.map(x => cv(x, l[0].t, line)); return val(l[0].t, E => fs.map(f => f(E)).reduce((p, q) => (cmpV(l[0].t, p, q) < 0) === (n === 'max') ? q : p)) }
          cnt(2, 3); if (!same(as[0].t, as[1].t)) err(line, `${n} 兩邊的型別要完全一樣，這裡是 ${ts(as[0].t)} 和 ${ts(as[1].t)}`, `no matching function for call to '${n}(${ts(as[0].t)}, ${ts(as[1].t)})'`); const t = as[0].t, l = as[2] ? callable(as[2], [t, t], line).g : lessOf(t, line); const a = own(as[0], line), b = own(as[1], line); return val(t, E => { const x = mk(t, a(E)), y = mk(t, b(E)), f = l(E); return n === 'max' ? f(x, y) ? y.v : x.v : f(y, x) ? y.v : x.v });
        }
        case 'swap': { cnt(2); as.forEach(a => wr(a, line)); if (!same(as[0].t, as[1].t)) err(line, 'swap 兩邊的型別要一樣'); return val(VOID, E => { const a = as[0].ref(E), b = as[1].ref(E), v = a.v; load(a); load(b); a.v = b.v; b.v = v; place(a, a.a); place(b, b.a) }) }
        case 'move': { cnt(1); const a = as[0]; if (!a.lv) return a; const t = a.t; if (a.c || isNum(t) || t.k === 'ptr' || t.k === 'cls' && !hasU(t)) return val(t, own(a, line)); const mv = (t, c) => { const v = c.v; if (t.k === 'cls') { const f = {}; for (const x of allF(t.d)) f[x.name] = mk(x.t, mv(x.t, v.f[x.name])); return { cls: v.cls, f } } if (isNum(t) || t.k === 'ptr' || t.k === 'pair') return copy(t, v); c.v = t.k === 'str' ? '' : t.k === 'uptr' || t.k === 'sptr' ? { p: null, c: null } : { items: [] }; if (t.k === 'arr') { c.v = v; return copy(t, v) } return v }; return val(t, E => { const c = a.ref(E); load(c); return mv(t, c) }) }
        case 'abs': { cnt(1); const t = as[0].t; if (!isNum(t)) err(line, 'abs 要給數字'); return val(isFl(t) ? t : t.k === 'll' ? LL : INT, E => Math.abs(A[0](E))) }
        case 'sqrt': case 'floor': case 'ceil': case 'round': { const a = cv(as[0], DBL, line); return val(DBL, n === 'round' ? E => { const v = a(E); return Math.sign(v) * Math.round(Math.abs(v)) } : E => Math[n](a(E))) }
        case 'pow': { cnt(2); const a = cv(as[0], DBL, line), b = cv(as[1], DBL, line); return val(DBL, E => a(E) ** b(E)) }
        case 'to_string': { cnt(1); const t = as[0].t; if (!isNum(t)) err(line, 'to_string 只能轉數字'); return val(STR, E => isFl(t) ? A[0](E).toFixed(6) : istr(t, A[0](E))) }
        case 'stoi': case 'stod': { const s = cv(as[0], STR, line); return val(n === 'stoi' ? INT : DBL, E => { const v = s(E), m = v.match(n === 'stoi' ? /^\s*[+-]?\d+/ : /^\s*[+-]?(\d+\.?\d*|\.\d+)/); if (!m) rte(`${n} 沒辦法把「${dec(v)}」變成數字`, "terminate called after throwing an instance of 'std::invalid_argument'"); return n === 'stoi' ? num(INT, +m[0]) : +m[0] }) }
        case 'toupper': case 'tolower': { const a = cv(as[0], INT, line); return val(INT, E => { const s = String.fromCharCode(a(E)); return s < '\x80' ? (n === 'toupper' ? s.toUpperCase() : s.toLowerCase()).charCodeAt(0) : s.charCodeAt(0) }) }
        case 'isdigit': case 'isalpha': case 'isupper': case 'islower': case 'isspace': { const a = cv(as[0], INT, line), r = { isdigit: /\d/, isalpha: /[A-Za-z]/, isupper: /[A-Z]/, islower: /[a-z]/, isspace: /\s/ }[n]; return val(INT, E => r.test(String.fromCharCode(a(E))) ? 1 : 0) }
        case 'getline': { cnt(2); if (as[0].t.k !== 'is' || as[1].t.k !== 'str' || !as[1].lv) err(line, '用法是 getline(cin, 字串變數)'); const go = E => { as[0].ref(E); const c = as[1].ref(E); if (R.ip >= R.inp.length) { R.isOK = false; return CIN } let e = R.inp.indexOf('\n', R.ip); if (e < 0) e = R.inp.length; store(c, R.inp.slice(R.ip, e)); R.ip = e + 1; return CIN }; return { t: IS, lv: true, ref: go, f: go } }
        case 'setprecision': case 'setw': { const a = cv(as[0], INT, line); return val(MANIP, E => { const v = a(E); return () => { R.fmt[n === 'setw' ? 'w' : 'prec'] = v } }) }
        case 'make_pair': { cnt(2); const t = { k: 'pair', a: as[0].t.k === 'cstr' ? STR : as[0].t, b: as[1].t.k === 'cstr' ? STR : as[1].t }; return val(t, listTo({ list: as }, t, line)) }
        case 'sort': { const t = rng(), l = as[2] ? callable(as[2], [t, t], line).g : lessOf(t, line); return val(VOID, E => { const [, cs] = R2(E), f = l(E), vs = cs.map(c => mk(t, c.v)); vs.sort((a, b) => f(a, b) ? -1 : f(b, a) ? 1 : 0); const out = vs.map(v => v.v); if (as[0].t.str) { cs.forEach((c, i) => c.v = out[i]) } else cs.forEach((c, i) => { c.v = out[i]; c.un = false; place(c, c.a) }) }) }
        case 'reverse': { rng(); return val(VOID, E => { const [, cs] = R2(E), v = cs.map(c => c.v).reverse(); cs.forEach((c, i) => { c.v = v[i]; if (!as[0].t.str) place(c, c.a) }) }) }
        case 'accumulate': { const t = rng(), u = as[2].t; cnt(3, 4); const z = own(as[2], line); if (as[3]) { const f = callable(as[3], [u, t], line); return val(u, E => { const [, cs] = R2(E), g = f.g(E); return cs.reduce((a, c) => conv1(f.t, u, g(mk(u, a), c)), z(E)) }) } if (u.k === 'cstr') err(line, '累加字串時，起始值要寫 string("")'); const H = [], b = cv(binop('+', { t: u, f: () => H[0] }, { t, f: () => H[1] }, line), u, line); return val(u, E => { const [, cs] = R2(E); let a = z(E); for (const c of cs) { H[0] = a; H[1] = c.v; a = b(E) } return a }) }
        case 'count': case 'find': { const t = rng(), k = cv(as[2], t, line); return val(n === 'count' ? LL : as[0].t, E => { const [a, cs] = R2(E), x = k(E); if (n === 'count') return cs.filter(c => cmpV(t, c.v, x) === 0).length; const i = cs.findIndex(c => cmpV(t, c.v, x) === 0); return { a: a.a, i: a.i + (i < 0 ? cs.length : i) } }) }
        case 'count_if': case 'find_if': { const t = rng(), f = callable(as[2], [t], line); return val(n === 'count_if' ? LL : as[0].t, E => { const [a, cs] = R2(E), g = f.g(E); if (n === 'count_if') return cs.filter(c => g(c)).length; const i = cs.findIndex(c => g(c)); return { a: a.a, i: a.i + (i < 0 ? cs.length : i) } }) }
        case 'max_element': case 'min_element': { const t = rng(), l = as[2] ? callable(as[2], [t, t], line).g : lessOf(t, line); return val(as[0].t, E => { const [a, cs] = R2(E), f = l(E); let b = 0; cs.forEach((c, i) => { if (n === 'max_element' ? f(cs[b], c) : f(c, cs[b])) b = i }); return { a: a.a, i: a.i + b } }) }
      }
      err(line, `這個學習引擎還不支援 ${n}`);
    }

    /* ---------- 主流程 ---------- */
    let error = null, stage = 'compile';
    try {
      prog = parse(src); const gv = [];
      for (const n of prog.top) {
        if (n.k === 'class') { if (cdefs[n.name] || ctpl[n.name]) err(n.line, `${n.name} 重複定義`, `redefinition of '${n.name}'`); if (n.tp) ctpl[n.name] = n; else regClass(n, null, n.name) }
        else if (n.k === 'var') for (const d of n.ds) gv.push(varDecl(d, newFx({ order: n.order }), n));
        else if (n.q) { const d = cdefs[n.q]; if (!d) err(n.line, `找不到類別 ${n.q}`); const m = (d.ms[n.name] || []).find(f => !f.body && f.ps.length === n.params.length); if (!m) err(n.line, `${n.q} 裡沒有宣告過 ${n.name}`, `no declaration matches '${n.q}::${n.name}'`); m.body = n.body; m.order = n.order; const pf = mkfn(n, d); m.ps = pf.ps.map((q, i) => ({ ...q, def: m.ps[i].def })) }
        else if (n.tp) (fns[n.name] ||= []).push({ tpl: true, ast: n, inst: {}, order: n.order, name: n.name });
        else {
          const f = mkfn(n, null), o = (fns[n.name] || []).find(x => !x.tpl && x.sig === f.sig);
          if (o) { if (o.body && f.body) err(n.line, `函式 ${n.name} 重複定義`, `redefinition of '${n.name}'`); if (f.body) { o.body = f.body; o.ps = f.ps.map((q, i) => ({ ...q, def: q.def || o.ps[i].def })); o.proto = false; o.bodyOrder = n.order } } else { f.proto = n.proto; (fns[n.name] ||= []).push(f); todo.push(f) }
        }
      }
      for (let i = 0; i < todo.length; i++) { const f = todo[i]; if (f.bodyOrder != null) { const o = f.order; f.order = f.bodyOrder; compileFn(f); f.order = o } else compileFn(f); if (f.d && !f.body && !f.pure && !f.dflt && !f.del) err(f.line, `${f.d.name}::${f.name} 只有宣告，沒有寫內容`, 'undefined reference') }
      for (const d of Object.values(cdefs)) if (!d.ctors.length) implicit(d);
      mainFn = fns.main?.[0]; if (!mainFn) err(1, '程式一定要有 int main()，它是起點', "undefined reference to 'main'"); if (mainFn.rt.t.k !== 'int') err(mainFn.line, 'main 要回傳 int：int main()', "'::main' must return 'int'");
      for (const n in fns) for (const f of fns[n]) if (f.proto && !f.body) f.code = () => rte(`${n} 只有宣告，沒有寫內容`, `undefined reference to '${n}'`);
      stage = 'run'; R.line = mainFn.line;
      if (!opt.check) { gv.forEach(g => g({ s: [], vis: [] })); invoke(mainFn, []); snap(mainFn.body.end) }
    } catch (e) {
      if (e instanceof CE) error = { line: e.line, zh: e.zh, gcc: e.gcc, stage };
      else if (e instanceof RangeError) error = { line: R.line, zh: '函式呼叫太多層，堆疊爆了（stack overflow）。遞迴有寫停止條件嗎？', gcc: 'stack overflow', stage: 'run' };
      else error = { line: R.line || 1, zh: '學習引擎遇到不支援的寫法，內部出錯：' + e.message, gcc: '', stage, bug: e.stack };
    }
    const leaks = error || opt.check ? 0 : R.heap.filter(h => !h.freed).length;
    if (leaks) warns.push({ line: 0, zh: `記憶體洩漏：有 ${leaks} 塊用 new 拿到的記憶體沒有被釋放` });
    return { ok: !error, out: dec(R.out), outAt: n => dec(R.out.slice(0, n)), error, warns, leaks, trace: R.trace, steps: R.steps };
  }
  return { run, lex };
})();
if (typeof module !== 'undefined') module.exports = CPP;
