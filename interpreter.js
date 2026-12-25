/*
 * HFA ST Lab: an IEC 61131-3 Structured Text interpreter for the browser and Node.
 * Generated from https://husseinfadhel.com/en/workshop/st-lab by scripts/export-st-lab.mjs.
 * MIT licence, see LICENSE.
 */
/* Messages come in Arabic and English; set the language before parsing. */
let LANG = 'en'
export const setLanguage = (l) => { LANG = l === 'ar' ? 'ar' : 'en' }
const M = (ar, en) => (LANG === 'en' ? en : ar)

/* =================== LEXER =================== */
const KW = new Set('PROGRAM END_PROGRAM VAR VAR_INPUT VAR_OUTPUT END_VAR IF THEN ELSIF ELSE END_IF CASE OF END_CASE FOR TO BY DO END_FOR WHILE END_WHILE AND OR XOR NOT MOD TRUE FALSE'.split(' '));
const ELEM = {BOOL:'BOOL',INT:'INT',DINT:'INT',SINT:'INT',UINT:'INT',UDINT:'INT',WORD:'INT',DWORD:'INT',BYTE:'INT',REAL:'REAL',LREAL:'REAL',TIME:'TIME'};
/* a start value the declared type cannot hold is refused here, as a PLC compiler would */
const RANGE = {SINT:[-128,127], INT:[-32768,32767], DINT:[-2147483648,2147483647], UINT:[0,65535], UDINT:[0,4294967295], BYTE:[0,255], WORD:[0,65535], DWORD:[0,4294967295]};
const FBT = new Set(['TON','TOF','TP','R_TRIG','F_TRIG','CTU','CTD','SR','RS']);
const FUNCS = new Set(['ABS','MIN','MAX','LIMIT','SQRT']);
class STError extends Error { constructor(msg, line){ super(msg); this.line = line; } }

function parseTime(s, line){
  const body = s.replace(/^(T|TIME)#/i, '').replace(/_/g,'');
  const re = /(\d+(?:\.\d+)?)(ms|d|h|m|s)/gi; let ms = 0, m, used = 0;
  const mul = {ms:1, s:1000, m:60000, h:3600000, d:86400000};
  while ((m = re.exec(body))) { ms += parseFloat(m[1]) * mul[m[2].toLowerCase()]; used += m[0].length; }
  if (!used || used !== body.length) throw new STError(M(`صيغة وقت غير صحيحة: ${s}`, `not a valid time literal: ${s}`), line);
  return ms;
}
function lex(src){
  const toks = []; let i = 0, line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(' && src[i+1] === '*') {
      const end = src.indexOf('*)', i + 2);
      if (end < 0) throw new STError(M(`تعليق غير مغلق: ينقص *)`, `unterminated comment: *) is missing`), line);
      line += (src.slice(i, end).match(/\n/g) || []).length; i = end + 2; continue;
    }
    if (c === '/' && src[i+1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    let m;
    const rest = src.slice(i, i + 64);
    if ((m = rest.match(/^(?:T|TIME)#[0-9_.a-z]+/i))) { toks.push({t:'num', v: parseTime(m[0], line), time:true, line}); i += m[0].length; continue; }
    if ((m = rest.match(/^(2|8|16)#[0-9A-Fa-f_]+/))) {
      const [base, digits] = m[0].split('#');
      const v = parseInt(digits.replace(/_/g, ''), Number(base));
      if (!Number.isFinite(v)) throw new STError(M(`رقم غير صحيح: ${m[0]}`, `not a valid number: ${m[0]}`), line);
      toks.push({t:'num', v, line}); i += m[0].length; continue;
    }
    if ((m = rest.match(/^\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?/))) { const raw = m[0].replace(/_/g,''); toks.push({t:'num', v: parseFloat(raw), real: /[.eE]/.test(raw), line}); i += m[0].length; continue; }
    if ((m = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/))) { const u = m[0].toUpperCase(); toks.push(KW.has(u) ? {t:'kw', v:u, line} : {t:'id', v:u, raw:m[0], line}); i += m[0].length; continue; }
    const two = src.substr(i, 2);
    if ([':=','<=','>=','<>','..','=>'].includes(two)) { toks.push({t:'op', v:two, line}); i += 2; continue; }
    if ('+-*/();,.:=<>&'.includes(c)) { toks.push({t:'op', v:c, line}); i++; continue; }
    throw new STError(M(`رمز غير متوقع "${c}"`, `unexpected character "${c}"`), line);
  }
  toks.push({t:'eof', v:'EOF', line});
  return toks;
}

/* =================== PARSER =================== */
const LEVELS = [['OR'],['XOR'],['AND','&'],['=','<>'],['<','>','<=','>='],['+','-'],['*','/','MOD']];
function parse(src){
  const T = lex(src); let p = 0;
  const peek = (o=0) => T[p+o];
  const is = (t, v) => peek().t === t && (v === undefined || peek().v === v);
  const isKw = v => is('kw', v);
  const isOp = v => is('op', v);
  const next = () => T[p++];
  const want = (t, v, what) => { if (!is(t, v)) throw new STError(M(`متوقع ${what || v} لكن وُجد "${peek().raw || peek().v}"`, `expected ${what || v} but found "${peek().raw || peek().v}"`), peek().line); return next(); };
  const decls = new Map(); let name = 'Main';

  if (isKw('PROGRAM')) { next(); name = want('id', undefined, M(`اسم البرنامج`, `a program name`)).raw; }
  while (isKw('VAR') || isKw('VAR_INPUT') || isKw('VAR_OUTPUT')) {
    const cls = {VAR:'var', VAR_INPUT:'in', VAR_OUTPUT:'out'}[next().v];
    while (!isKw('END_VAR')) {
      if (is('eof')) throw new STError(M(`ينقص END_VAR`, `END_VAR is missing`), peek().line);
      const names = [want('id', undefined, M(`اسم متغير`, `a variable name`))];
      while (isOp(',')) { next(); names.push(want('id', undefined, M(`اسم متغير`, `a variable name`))); }
      want('op', ':', '":"');
      const tt = want('id', undefined, M(`نوع البيانات`, `a data type`));
      const type = ELEM[tt.v] || (FBT.has(tt.v) ? tt.v : null);
      if (!type) throw new STError(M(`نوع غير مدعوم: ${tt.raw}`, `unsupported type: ${tt.raw}`), tt.line);
      let init = null;
      if (isOp(':=')) { next(); init = expr(); }
      want('op', ';', '";"');
      const lit = init && (init.k === 'num' ? init.v : init.k === 'un' && init.op === '-' && init.e.k === 'num' ? -init.e.v : null);
      const range = RANGE[tt.v];
      if (range && typeof lit === 'number' && (lit < range[0] || lit > range[1])) throw new STError(M(`القيمة ${lit} خارج مدى ${tt.raw}: من ${range[0]} إلى ${range[1]}`, `${lit} does not fit ${tt.raw}: the range is ${range[0]} to ${range[1]}`), tt.line);
      for (const n of names) {
        if (decls.has(n.v)) throw new STError(M(`المتغير ${n.raw} معرّف مسبقاً`, `${n.raw} is already declared`), n.line);
        decls.set(n.v, {name:n.raw, type, iec: tt.v, cls, init, fb: FBT.has(type), line:n.line});
      }
    }
    next();
  }

  function stmts(stop){
    const out = [];
    while (!stop()) {
      if (is('eof')) throw new STError(M(`نهاية غير متوقعة للبرنامج، تحقق من END_IF / END_CASE`, `unexpected end of program: check END_IF / END_CASE`), peek().line);
      if (isOp(';')) { next(); continue; }
      out.push(stmt());
    }
    return out;
  }
  function stmt(){
    const tk = peek(), line = tk.line;
    if (isKw('IF')) {
      next(); const branches = []; let els = null;
      const c = expr(); want('kw','THEN');
      branches.push({cond:c, body: stmts(() => isKw('ELSIF') || isKw('ELSE') || isKw('END_IF'))});
      while (isKw('ELSIF')) { next(); const c2 = expr(); want('kw','THEN'); branches.push({cond:c2, body: stmts(() => isKw('ELSIF') || isKw('ELSE') || isKw('END_IF'))}); }
      if (isKw('ELSE')) { next(); els = stmts(() => isKw('END_IF')); }
      want('kw','END_IF'); if (isOp(';')) next();
      return {k:'if', branches, els, line};
    }
    if (isKw('CASE')) {
      next(); const e = expr(); want('kw','OF');
      const arms = []; let els = null;
      const atLabel = () => is('num') || (isOp('-') && peek(1).t === 'num');
      while (!isKw('END_CASE') && !isKw('ELSE')) {
        if (!atLabel()) throw new STError(M(`متوقع رقم حالة في CASE`, `expected a case label in CASE`), peek().line);
        const labels = [];
        do {
          if (isOp(',')) next();
          const neg = isOp('-') ? (next(), -1) : 1;
          const lo = neg * want('num').v; let hi = lo;
          if (isOp('..')) { next(); const n2 = isOp('-') ? (next(), -1) : 1; hi = n2 * want('num').v; }
          labels.push([lo, hi]);
        } while (isOp(','));
        want('op', ':', M('":" بعد رقم الحالة', '":" after the case label'));
        const body = stmts(() => isKw('END_CASE') || isKw('ELSE') || (atLabel() && (peek(1).v === ':' || peek(1).v === ',' || peek(1).v === '..' || peek(2).v === ':')));
        arms.push({labels, body});
      }
      if (isKw('ELSE')) { next(); els = stmts(() => isKw('END_CASE')); }
      want('kw','END_CASE'); if (isOp(';')) next();
      return {k:'case', e, arms, els, line};
    }
    if (isKw('FOR')) {
      next(); const v = want('id', undefined, M(`متغير العدّاد`, `the loop variable`)); want('op', ':=');
      const from = expr(); want('kw','TO'); const to = expr(); let by = null;
      if (isKw('BY')) { next(); by = expr(); }
      want('kw','DO'); const body = stmts(() => isKw('END_FOR')); want('kw','END_FOR'); if (isOp(';')) next();
      return {k:'for', v:v.v, from, to, by, body, line};
    }
    if (isKw('WHILE')) {
      next(); const c = expr(); want('kw','DO'); const body = stmts(() => isKw('END_WHILE')); want('kw','END_WHILE'); if (isOp(';')) next();
      return {k:'while', c, body, line};
    }
    if (is('id')) {
      const id = next();
      if (isOp('(')) {
        next(); const args = [];
        while (!isOp(')')) {
          const an = want('id', undefined, M(`اسم مدخل الكتلة`, `a block input name`)); want('op', ':=', '":="');
          args.push({n: an.v, e: expr(), line: an.line});
          if (isOp(',')) next(); else break;
        }
        want('op', ')'); want('op', ';', '";"');
        return {k:'call', n:id.v, args, line};
      }
      let mem = null;
      if (isOp('.')) { next(); mem = want('id', undefined, M(`اسم عضو`, `a member name`)).v; }
      want('op', ':=', M('":=" (الإسناد في ST يكون بـ := وليس =)', '":=" (assignment in ST is :=, not =)'));
      const e = expr(); want('op', ';', M('";" في نهاية السطر', '";" at the end of the statement'));
      return {k:'as', n:id.v, mem, e, line};
    }
    throw new STError(M(`تعليمة غير متوقعة "${tk.raw || tk.v}"`, `unexpected statement "${tk.raw || tk.v}"`), line);
  }

  function expr(){ return bin(0); }
  function bin(lv){
    if (lv >= LEVELS.length) return unary();
    let l = bin(lv + 1);
    while ((peek().t === 'op' || peek().t === 'kw') && LEVELS[lv].includes(peek().v)) {
      const op = next(); const r = bin(lv + 1);
      l = {k:'bin', op: op.v === '&' ? 'AND' : op.v, l, r, line: op.line};
    }
    return l;
  }
  function unary(){
    if (isKw('NOT')) { const t = next(); return {k:'un', op:'NOT', e: unary(), line:t.line}; }
    if (isOp('-')) { const t = next(); return {k:'un', op:'-', e: unary(), line:t.line}; }
    return primary();
  }
  function primary(){
    const t = peek();
    if (t.t === 'num') { next(); return {k:'num', v:t.v, time:!!t.time, real:!!t.real}; }
    if (isKw('TRUE') || isKw('FALSE')) { next(); return {k:'bool', v: t.v === 'TRUE'}; }
    if (isOp('(')) { next(); const e = expr(); want('op', ')'); return e; }
    if (t.t === 'id') {
      next();
      if (isOp('(')) {
        if (!FUNCS.has(t.v)) throw new STError(M(`دالة غير مدعومة: ${t.raw}`, `unsupported function: ${t.raw}`), t.line);
        next(); const args = [];
        while (!isOp(')')) { args.push(expr()); if (isOp(',')) next(); else break; }
        want('op', ')');
        return {k:'fn', n:t.v, args, line:t.line};
      }
      if (isOp('.')) { next(); const m = want('id', undefined, M(`اسم عضو`, `a member name`)); return {k:'mem', n:t.v, m:m.v, line:t.line}; }
      return {k:'id', n:t.v, line:t.line};
    }
    throw new STError(M(`متوقع تعبير لكن وُجد "${t.raw || t.v}"`, `expected an expression but found "${t.raw || t.v}"`), t.line);
  }

  const body = stmts(() => isKw('END_PROGRAM') || is('eof'));
  if (isKw('END_PROGRAM')) next();
  if (!is('eof')) throw new STError(M(`نص زائد بعد END_PROGRAM`, `extra text after END_PROGRAM`), peek().line);
  check(body, decls);
  return {name, decls, body};
}

/* semantic check: every name must be declared, members only on FBs */
const FB_MEMBERS = {TON:['IN','PT','Q','ET'],TOF:['IN','PT','Q','ET'],TP:['IN','PT','Q','ET'],R_TRIG:['CLK','Q'],F_TRIG:['CLK','Q'],CTU:['CU','R','PV','Q','CV'],CTD:['CD','LD','PV','Q','CV'],SR:['S1','R','Q1'],RS:['S','R1','Q1']};
const FB_OUT = {Q:1, ET:1, CV:1, Q1:1};
function check(body, decls){
  const need = (n, line) => { const d = decls.get(n); if (!d) throw new STError(M(`متغير غير معرّف: ${n}. أضفه في قسم VAR`, `undeclared variable: ${n}. Add it to a VAR section`), line); return d; };
  const ex = e => {
    if (!e) return;
    if (e.k === 'id') { const d = need(e.n, e.line); if (d.fb) throw new STError(M(`${d.name} كتلة وظيفية، استخدم ${d.name}.Q مثلاً`, `${d.name} is a function block: use ${d.name}.Q, for example`), e.line); }
    else if (e.k === 'mem') { const d = need(e.n, e.line); if (!d.fb || !FB_MEMBERS[d.type].includes(e.m)) throw new STError(M(`العضو ${e.m} غير موجود في ${d.name}`, `${d.name} has no member ${e.m}`), e.line); }
    else if (e.k === 'bin') { ex(e.l); ex(e.r); }
    else if (e.k === 'un') ex(e.e);
    else if (e.k === 'fn') e.args.forEach(ex);
  };
  const st = list => list.forEach(s => {
    if (s.k === 'as') { const d = need(s.n, s.line); if (d.fb && !s.mem) throw new STError(M(`لا يمكن الإسناد مباشرة إلى كتلة ${d.name}`, `cannot assign directly to the block ${d.name}`), s.line); if (s.mem && (!d.fb || !FB_MEMBERS[d.type].includes(s.mem))) throw new STError(M(`العضو ${s.mem} غير موجود في ${d.name}`, `${d.name} has no member ${s.mem}`), s.line); if (!s.mem && d.cls === 'in') throw new STError(M(`${d.name} مدخل (VAR_INPUT) ويُقرأ فقط`, `${d.name} is an input (VAR_INPUT) and is read-only`), s.line); ex(s.e); }
    else if (s.k === 'call') { const d = need(s.n, s.line); if (!d.fb) throw new STError(M(`${d.name} ليس كتلة وظيفية`, `${d.name} is not a function block`), s.line); s.args.forEach(a => { if (!FB_MEMBERS[d.type].includes(a.n) || FB_OUT[a.n]) throw new STError(M(`${a.n} ليس مدخلاً للكتلة ${d.type}`, `${a.n} is not an input of a ${d.type} block`), a.line); ex(a.e); }); }
    else if (s.k === 'if') { s.branches.forEach(b => { ex(b.cond); st(b.body); }); if (s.els) st(s.els); }
    else if (s.k === 'case') { ex(s.e); s.arms.forEach(a => st(a.body)); if (s.els) st(s.els); }
    else if (s.k === 'for') { need(s.v, s.line); ex(s.from); ex(s.to); ex(s.by); st(s.body); }
    else if (s.k === 'while') { ex(s.c); st(s.body); }
  });
  st(body);
}

/* =================== RUNTIME =================== */
function newFB(type){
  switch (type) {
    case 'TON': case 'TOF': case 'TP': return {IN:false, PT:0, Q:false, ET:0, _p:false, _b:false};
    case 'R_TRIG': case 'F_TRIG': return {CLK:false, Q:false, _m: type === 'F_TRIG'};
    case 'CTU': return {CU:false, R:false, PV:0, Q:false, CV:0, _p:false};
    case 'CTD': return {CD:false, LD:false, PV:0, Q:false, CV:0, _p:false};
    case 'SR': return {S1:false, R:false, Q1:false};
    case 'RS': return {S:false, R1:false, Q1:false};
  }
}
function execFB(type, f, dt){
  switch (type) {
    case 'TON': if (f.IN) { f.ET = Math.min(f.PT, (f._p ? f.ET : 0) + dt); f.Q = f.ET >= f.PT; } else { f.ET = 0; f.Q = false; } f._p = f.IN; break;
    case 'TOF': if (f.IN) { f.Q = true; f.ET = 0; } else if (f.Q) { f.ET = Math.min(f.PT, f.ET + dt); if (f.ET >= f.PT) f.Q = false; } f._p = f.IN; break;
    case 'TP':
      if (!f._b && f.IN && !f._p) { f._b = true; f.ET = 0; }
      if (f._b) { f.ET = Math.min(f.PT, f.ET + dt); f.Q = f.ET < f.PT; if (f.ET >= f.PT) f._b = false; }
      else { f.Q = false; if (!f.IN) f.ET = 0; }
      f._p = f.IN; break;
    case 'R_TRIG': f.Q = f.CLK && !f._m; f._m = f.CLK; break;
    case 'F_TRIG': f.Q = !f.CLK && !f._m; f._m = !f.CLK; break;
    case 'CTU': if (f.R) f.CV = 0; else if (f.CU && !f._p) f.CV++; f._p = f.CU; f.Q = f.CV >= f.PV; break;
    case 'CTD': if (f.LD) f.CV = f.PV; else if (f.CD && !f._p) f.CV--; f._p = f.CD; f.Q = f.CV <= 0; break;
    case 'SR': f.Q1 = f.S1 || (!f.R && f.Q1); break;
    case 'RS': f.Q1 = !f.R1 && (f.S || f.Q1); break;
  }
}
const coerce = (type, v) => type === 'BOOL' ? !!v : type === 'INT' ? Math.trunc(Number(v)) : Number(v);
const FB_TYPES_IN = {PT:'TIME', PV:'INT'};

function makeVM(prog){
  const mem = {};
  const vm = {prog, mem, dt:50};
  const ev = e => {
    switch (e.k) {
      case 'num': return e.v;
      case 'bool': return e.v;
      case 'id': return mem[e.n];
      case 'mem': return mem[e.n][e.m];
      case 'un': { const v = ev(e.e); return e.op === 'NOT' ? !v : -v; }
      case 'fn': { const a = e.args.map(ev);
        if (e.n === 'ABS') return Math.abs(a[0]);
        if (e.n === 'SQRT') return Math.sqrt(a[0]);
        if (e.n === 'MIN') return Math.min(...a);
        if (e.n === 'MAX') return Math.max(...a);
        if (e.n === 'LIMIT') return Math.min(Math.max(a[1], a[0]), a[2]);
        return 0; }
      case 'bin': {
        const op = e.op;
        if (op === 'AND') return !!ev(e.l) && !!ev(e.r);
        if (op === 'OR') return !!ev(e.l) || !!ev(e.r);
        if (op === 'XOR') return !!ev(e.l) !== !!ev(e.r);
        const l = ev(e.l), r = ev(e.r);
        switch (op) {
          case '+': return l + r; case '-': return l - r; case '*': return l * r;
          case '/': if (r === 0) throw new STError(M(`قسمة على صفر`, `division by zero`), e.line); return l / r;
          case 'MOD': if (r === 0) throw new STError(M(`MOD على صفر`, `MOD by zero`), e.line); return l % r;
          case '=': return l === r; case '<>': return l !== r;
          case '<': return l < r; case '>': return l > r; case '<=': return l <= r; case '>=': return l >= r;
        }
      }
    }
  };
  const run = list => {
    for (const s of list) {
      switch (s.k) {
        case 'as': { const d = prog.decls.get(s.n); const v = ev(s.e);
          if (s.mem) mem[s.n][s.mem] = coerce(FB_TYPES_IN[s.mem] || (typeof mem[s.n][s.mem] === 'boolean' ? 'BOOL' : 'REAL'), v);
          else mem[s.n] = coerce(d.type, v); break; }
        case 'call': { const d = prog.decls.get(s.n); const f = mem[s.n];
          for (const a of s.args) { const v = ev(a.e); f[a.n] = FB_TYPES_IN[a.n] ? Number(v) : !!v; }
          execFB(d.type, f, vm.dt); break; }
        case 'if': { let done = false;
          for (const b of s.branches) if (ev(b.cond)) { run(b.body); done = true; break; }
          if (!done && s.els) run(s.els); break; }
        case 'case': { const v = ev(s.e); let hit = false;
          for (const a of s.arms) if (a.labels.some(([lo, hi]) => v >= lo && v <= hi)) { run(a.body); hit = true; break; }
          if (!hit && s.els) run(s.els); break; }
        case 'for': { const d = prog.decls.get(s.v); const to = ev(s.to), by = s.by ? ev(s.by) : 1; let n = 0;
          if (by === 0) throw new STError(M(`خطوة FOR تساوي صفر`, `the FOR step is zero`), s.line);
          for (mem[s.v] = coerce(d.type, ev(s.from)); by > 0 ? mem[s.v] <= to : mem[s.v] >= to; mem[s.v] += by) {
            if (++n > 10000) throw new STError(M(`FOR تجاوز 10000 دورة في مسح واحد`, `FOR ran more than 10000 iterations in one scan`), s.line);
            run(s.body);
          } break; }
        case 'while': { let n = 0; while (ev(s.c)) { if (++n > 10000) throw new STError(M(`حلقة WHILE لا تنتهي: تجاوزت 10000 دورة في مسح واحد (Watchdog)`, `WHILE never ends: more than 10000 iterations in one scan (watchdog)`), s.line); run(s.body); } break; }
      }
    }
  };
  vm.reset = () => {
    for (const [k, d] of prog.decls) {
      if (d.fb) mem[k] = newFB(d.type);
      else mem[k] = coerce(d.type, d.init ? ev(d.init) : 0);
    }
  };
  vm.scan = dt => { vm.dt = dt; run(prog.body); };
  vm.reset();
  return vm;
}

/* =================== SCL EXPORT =================== */
const PREC = {OR:1, XOR:2, AND:3, '=':4, '<>':4, '<':5, '>':5, '<=':5, '>=':5, '+':6, '-':6, '*':7, '/':7, MOD:7};
const SCL_FB = {TON:'TON_TIME', TOF:'TOF_TIME', TP:'TP_TIME', CTU:'CTU_INT', CTD:'CTD_INT', R_TRIG:'R_TRIG', F_TRIG:'F_TRIG', SR:'SR', RS:'RS'};
/* the declared type, not the one the VM runs it as: a DINT must not reach TIA Portal as an Int */
const SCL_TYPE = {BOOL:'Bool', INT:'Int', DINT:'DInt', SINT:'SInt', UINT:'UInt', UDINT:'UDInt', WORD:'Word', DWORD:'DWord', BYTE:'Byte', REAL:'Real', LREAL:'LReal', TIME:'Time'};
const timeLit = ms => ms % 1000 === 0 ? `T#${ms/1000}s` : `T#${ms}ms`;
function toSCL(prog){
  const D = n => prog.decls.get(n).name;
  const pe = (e, parent = 0) => {
    switch (e.k) {
      case 'num': return e.time ? timeLit(e.v) : (e.real && Number.isInteger(e.v) ? e.v.toFixed(1) : String(e.v));
      case 'bool': return e.v ? 'TRUE' : 'FALSE';
      case 'id': return '#' + D(e.n);
      case 'mem': return `#${D(e.n)}.${e.m}`;
      case 'un': return e.op === 'NOT' ? `NOT ${pe(e.e, 8)}` : `-${pe(e.e, 8)}`;
      case 'fn': return `${e.n}(${e.args.map(a => pe(a)).join(', ')})`;
      case 'bin': { const p = PREC[e.op]; const s = `${pe(e.l, p)} ${e.op} ${pe(e.r, p + 1)}`; return p < parent ? `(${s})` : s; }
    }
  };
  const out = []; const ind = n => '   '.repeat(n);
  const ps = (list, n) => list.forEach(s => {
    switch (s.k) {
      case 'as': out.push(`${ind(n)}#${D(s.n)}${s.mem ? '.' + s.mem : ''} := ${pe(s.e)};`); break;
      case 'call': out.push(`${ind(n)}#${D(s.n)}(${s.args.map(a => `${a.n} := ${pe(a.e)}`).join(',\n' + ind(n) + ' '.repeat(D(s.n).length + 2))});`); break;
      case 'if': s.branches.forEach((b, i) => { out.push(`${ind(n)}${i ? 'ELSIF' : 'IF'} ${pe(b.cond)} THEN`); ps(b.body, n + 1); });
        if (s.els) { out.push(`${ind(n)}ELSE`); ps(s.els, n + 1); } out.push(`${ind(n)}END_IF;`); break;
      case 'case': out.push(`${ind(n)}CASE ${pe(s.e)} OF`);
        s.arms.forEach(a => { out.push(`${ind(n + 1)}${a.labels.map(([l, h]) => l === h ? l : `${l}..${h}`).join(', ')}:`); ps(a.body, n + 2); });
        if (s.els) { out.push(`${ind(n + 1)}ELSE`); ps(s.els, n + 2); } out.push(`${ind(n)}END_CASE;`); break;
      case 'for': out.push(`${ind(n)}FOR #${D(s.v)} := ${pe(s.from)} TO ${pe(s.to)}${s.by ? ' BY ' + pe(s.by) : ''} DO`); ps(s.body, n + 1); out.push(`${ind(n)}END_FOR;`); break;
      case 'while': out.push(`${ind(n)}WHILE ${pe(s.c)} DO`); ps(s.body, n + 1); out.push(`${ind(n)}END_WHILE;`); break;
    }
  });
  const sec = (cls, kw) => {
    const ds = [...prog.decls.values()].filter(d => d.cls === cls); if (!ds.length) return;
    out.push(`   ${kw}`);
    ds.forEach(d => out.push(`      ${d.name} : ${d.fb ? SCL_FB[d.type] : SCL_TYPE[d.iec]}${d.init ? ' := ' + pe(d.init) : ''};`));
    out.push('   END_VAR');
  };
  out.push(`FUNCTION_BLOCK "${prog.name}"`, `{ S7_Optimized_Access := 'TRUE' }`, 'VERSION : 0.1');
  sec('in', 'VAR_INPUT'); sec('out', 'VAR_OUTPUT'); sec('var', 'VAR');
  out.push('', 'BEGIN'); ps(prog.body, 1); out.push('END_FUNCTION_BLOCK');
  return out.join('\n');
}

export { parse, makeVM, toSCL, STError }
