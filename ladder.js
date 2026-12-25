/*
 * HFA ST Lab: Ladder (LD) for Structured Text programs.
 *   fromProgram(prog, src)  ST syntax tree → ladder rungs (one model both directions share)
 *   toST(rung, decls)       one ladder rung → the ST statement it stands for
 *   render(rungs, opts)     rungs → an SVG diagram that shows live power flow from PLC memory
 * A rung is { cond, out, comment, src }: cond is a tree of contacts in series (ser) and in
 * parallel (par); out is a coil, a set/reset coil, a timer/counter/edge box, a calculation box,
 * or, for ST that has no ladder form (loops, a CASE that calls a block…), the ST itself in a box.
 * Works in the browser (window.HFALadder) and in Node (module.exports).
 */
(function (root) {
'use strict';

const PREC = {OR:1, XOR:2, AND:3, '=':4, '<>':4, '<':5, '>':5, '<=':5, '>=':5, '+':6, '-':6, '*':7, '/':7, MOD:7};
const FLIP = {'=':'<>', '<>':'=', '<':'>=', '>=':'<', '>':'<=', '<=':'>'};
const CMP = new Set(Object.keys(FLIP));
const timeLit = ms => ms % 1000 === 0 ? `T#${ms / 1000}s` : `T#${ms}ms`;
/* the input that powers each block in a rung; its other inputs become parameters on the box */
const MAIN_PIN = {TON:'IN', TOF:'IN', TP:'IN', R_TRIG:'CLK', F_TRIG:'CLK', CTU:'CU', CTD:'CD', SR:'S1', RS:'S'};
const NON_BOOL_MEMBERS = new Set(['ET', 'CV', 'PT', 'PV']);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));

/* =================== ST PRINTER =================== */
function printer(decls) {
  const D = n => (decls.get(n) || {name: n}).name;
  const ex = (e, parent = 0) => {
    switch (e.k) {
      case 'num': return e.time ? timeLit(e.v) : (e.real && Number.isInteger(e.v) ? e.v.toFixed(1) : String(e.v));
      case 'bool': return e.v ? 'TRUE' : 'FALSE';
      case 'id': return D(e.n);
      case 'mem': return `${D(e.n)}.${e.m}`;
      case 'un': return e.op === 'NOT' ? `NOT ${ex(e.e, 8)}` : `-${ex(e.e, 8)}`;
      case 'fn': return `${e.n}(${e.args.map(a => ex(a)).join(', ')})`;
      case 'bin': { const p = PREC[e.op]; const s = `${ex(e.l, p)} ${e.op} ${ex(e.r, p + 1)}`; return p < parent ? `(${s})` : s; }
    }
    return '?';
  };
  const st = (list, n = 0) => {
    const ind = '  '.repeat(n), out = [];
    for (const s of list) switch (s.k) {
      case 'as': out.push(`${ind}${D(s.n)}${s.mem ? '.' + s.mem : ''} := ${ex(s.e)};`); break;
      case 'call': out.push(`${ind}${D(s.n)}(${s.args.map(a => `${a.n} := ${ex(a.e)}`).join(', ')});`); break;
      case 'if':
        s.branches.forEach((b, i) => { out.push(`${ind}${i ? 'ELSIF' : 'IF'} ${ex(b.cond)} THEN`); out.push(...st(b.body, n + 1)); });
        if (s.els) { out.push(`${ind}ELSE`); out.push(...st(s.els, n + 1)); }
        out.push(`${ind}END_IF;`); break;
      case 'case':
        out.push(`${ind}CASE ${ex(s.e)} OF`);
        s.arms.forEach(a => { out.push(`${ind}  ${a.labels.map(([l, h]) => l === h ? l : `${l}..${h}`).join(', ')}:`); out.push(...st(a.body, n + 2)); });
        if (s.els) { out.push(`${ind}  ELSE`); out.push(...st(s.els, n + 2)); }
        out.push(`${ind}END_CASE;`); break;
      case 'for':
        out.push(`${ind}FOR ${D(s.v)} := ${ex(s.from)} TO ${ex(s.to)}${s.by ? ' BY ' + ex(s.by) : ''} DO`);
        out.push(...st(s.body, n + 1)); out.push(`${ind}END_FOR;`); break;
      case 'while':
        out.push(`${ind}WHILE ${ex(s.c)} DO`); out.push(...st(s.body, n + 1)); out.push(`${ind}END_WHILE;`); break;
    }
    return out;
  };
  return {ex, st, D};
}

/* =================== CONTACT TREES =================== */
const TRUE_NODE = () => ({t:'true'});
function ser(items) {
  const flat = [];
  for (const i of items) if (i && i.t !== 'true') { if (i.t === 'ser') flat.push(...i.items); else flat.push(i); }
  return !flat.length ? TRUE_NODE() : flat.length === 1 ? flat[0] : {t:'ser', items: flat};
}
function par(items) {
  const flat = [];
  for (const i of items) { if (i.t === 'true') return TRUE_NODE(); if (i.t === 'par') flat.push(...i.items); else flat.push(i); }
  return flat.length === 1 ? flat[0] : {t:'par', items: flat};
}
const and = (a, b) => !a ? b : !b ? a : ser([a, b]);
function neg(n) {
  switch (n.t) {
    case 'no': return {...n, t:'nc'};
    case 'nc': return {...n, t:'no'};
    case 'true': return {t:'cmp', text:'FALSE', ast:{k:'bool', v:false}};
    case 'ser': return par(n.items.map(neg));
    case 'par': return ser(n.items.map(neg));
    case 'cmp': {
      const a = n.ast;
      if (a.k === 'bin' && FLIP[a.op]) { const b = {...a, op: FLIP[a.op]}; return {t:'cmp', text: n.P(b), ast: b, P: n.P}; }
      const b = {k:'un', op:'NOT', e:a};
      return {t:'cmp', text: n.P ? n.P(b) : 'NOT (' + n.text + ')', ast: b, P: n.P};
    }
  }
  return n;
}

class NoLadder extends Error {}

/* =================== ST → LADDER =================== */
function fromProgram(prog, src) {
  const P = printer(prog.decls);
  const decl = n => prog.decls.get(n) || {};
  const leaf = (t, e) => ({t, tag: P.ex(e), ast: e});
  const cmp = e => ({t:'cmp', text: P.ex(e), ast: e, P: P.ex});
  const isBool = e => {
    switch (e.k) {
      case 'bool': return true;
      case 'id': return decl(e.n).type === 'BOOL';
      case 'mem': return !NON_BOOL_MEMBERS.has(e.m);
      case 'un': return e.op === 'NOT';
      case 'bin': return ['AND', 'OR', 'XOR'].includes(e.op) || CMP.has(e.op);
    }
    return false;
  };
  const node = e => {
    switch (e.k) {
      case 'bool': return e.v ? TRUE_NODE() : cmp(e);
      case 'id': case 'mem': return isBool(e) ? leaf('no', e) : cmp(e);
      case 'un': if (e.op === 'NOT') return neg(node(e.e)); break;
      case 'bin':
        if (e.op === 'AND') return ser([node(e.l), node(e.r)]);
        if (e.op === 'OR') return par([node(e.l), node(e.r)]);
        if (e.op === 'XOR') { const a = node(e.l), b = node(e.r); return par([ser([a, neg(b)]), ser([neg(a), b])]); }
    }
    return cmp(e);
  };
  const rungs = [];
  const stmt = (s, C, out) => {
    switch (s.k) {
      case 'as': {
        const d = decl(s.n), tag = P.D(s.n);
        if (!s.mem && d.type === 'BOOL') {
          if (s.e.k === 'bool') { out.push({cond: C || TRUE_NODE(), out: {t: s.e.v ? (C ? 'set' : 'coil') : 'reset', tag}}); return; }
          if (!C) { out.push({cond: node(s.e), out: {t:'coil', tag}}); return; }
          const c = node(s.e);
          out.push({cond: and(C, c), out: {t:'set', tag}}, {cond: and(C, neg(c)), out: {t:'reset', tag}});
          return;
        }
        out.push({cond: C || TRUE_NODE(), out: {t:'move', text: P.st([s])[0]}});
        return;
      }
      case 'call': {
        if (C) throw new NoLadder();
        const type = decl(s.n).type, pin = MAIN_PIN[type];
        const main = s.args.find(a => a.n === pin);
        out.push({cond: main ? node(main.e) : TRUE_NODE(), out: {t:'fb', type, inst: P.D(s.n), pin,
          params: s.args.filter(a => a !== main).map(a => `${a.n} := ${P.ex(a.e)}`)}});
        return;
      }
      case 'if': {
        let prev = null;
        for (const b of s.branches) {
          const c = node(b.cond);
          for (const x of b.body) stmt(x, and(C, and(prev, c)), out);
          prev = and(prev, neg(c));
        }
        if (s.els) for (const x of s.els) stmt(x, and(C, prev), out);
        return;
      }
      case 'case': {
        let prev = null;
        for (const a of s.arms) {
          const c = par(a.labels.map(([lo, hi]) => lo === hi
            ? cmp({k:'bin', op:'=', l:s.e, r:{k:'num', v:lo}})
            : ser([cmp({k:'bin', op:'>=', l:s.e, r:{k:'num', v:lo}}), cmp({k:'bin', op:'<=', l:s.e, r:{k:'num', v:hi}})])));
          for (const x of a.body) stmt(x, and(C, c), out);
          prev = and(prev, neg(c));
        }
        if (s.els) for (const x of s.els) stmt(x, and(C, prev), out);
        return;
      }
    }
    throw new NoLadder();
  };
  const lines = (src || '').split('\n');
  const commentAbove = line => {
    const got = [];
    for (let i = line - 2; i >= 0; i--) {
      const t = lines[i].trim();
      if (!t) { if (got.length) break; continue; }
      const m = /^\(\*(.*)\*\)$/.exec(t) || /^\/\/(.*)$/.exec(t);
      if (!m) break;
      got.unshift(m[1].trim());
    }
    return got.join(' ');
  };
  prog.body.forEach((s, i) => {
    const out = [];
    try { stmt(s, null, out); }
    catch (e) { if (!(e instanceof NoLadder)) throw e; out.length = 0; out.push({cond: TRUE_NODE(), out: {t:'st', text: P.st([s]).join('\n')}}); }
    const comment = commentAbove(s.line);
    out.forEach((r, j) => { r.src = i; r.line = s.line; r.only = out.length === 1; if (!j && comment) r.comment = comment; });
    rungs.push(...out);
  });
  return rungs;
}

/* =================== LADDER → ST =================== */
function condST(n, parent = 0) {
  switch (n.t) {
    case 'true': return 'TRUE';
    case 'no': return n.tag;
    case 'nc': return `NOT ${n.tag}`;
    case 'cmp': return parent ? `(${n.text})` : n.text;
    case 'ser': { const s = n.items.map(i => condST(i, 3)).join(' AND '); return parent > 3 ? `(${s})` : s; }
    case 'par': { const s = n.items.map(i => condST(i, 1)).join(' OR '); return parent > 1 ? `(${s})` : s; }
  }
  return 'FALSE';
}
function toST(r) {
  const always = r.cond.t === 'true', c = condST(r.cond);
  const o = r.out;
  switch (o.t) {
    case 'coil': return `${o.tag} := ${c};`;
    case 'ncoil': return `${o.tag} := NOT (${c});`;
    case 'set': return always ? `${o.tag} := TRUE;` : `IF ${c} THEN\n  ${o.tag} := TRUE;\nEND_IF;`;
    case 'reset': return always ? `${o.tag} := FALSE;` : `IF ${c} THEN\n  ${o.tag} := FALSE;\nEND_IF;`;
    case 'fb': return `${o.inst}(${[`${o.pin} := ${c}`, ...o.params].join(', ')});`;
    case 'move': return always ? o.text : `IF ${c} THEN\n  ${o.text}\nEND_IF;`;
    case 'st': return o.text;
  }
  return '';
}
/* Sum of products: the rows (parallel branches) of series contacts the rung editor shows.
   null when the tree would grow past `max` rows. */
function dnf(n, max = 8) {
  switch (n.t) {
    case 'true': return [[]];
    case 'no': case 'nc': case 'cmp': return [[n]];
    case 'par': { const rows = []; for (const i of n.items) { const d = dnf(i, max); if (!d) return null; rows.push(...d); } return rows.length > max ? null : rows; }
    case 'ser': {
      let rows = [[]];
      for (const i of n.items) {
        const d = dnf(i, max); if (!d) return null;
        const next = []; for (const a of rows) for (const b of d) next.push([...a, ...b]);
        if (next.length > max) return null; rows = next;
      }
      return rows;
    }
  }
  return null;
}
const fromRows = rows => par(rows.map(r => ser(r)));

/* =================== EVALUATION (for live power flow) =================== */
function evalAst(e, mem) {
  switch (e.k) {
    case 'num': case 'bool': return e.v;
    case 'id': return mem[e.n];
    case 'mem': return mem[e.n] ? mem[e.n][e.m] : 0;
    case 'un': { const v = evalAst(e.e, mem); return e.op === 'NOT' ? !v : -v; }
    case 'fn': { const a = e.args.map(x => evalAst(x, mem));
      return e.n === 'ABS' ? Math.abs(a[0]) : e.n === 'SQRT' ? Math.sqrt(a[0]) : e.n === 'MIN' ? Math.min(...a) : e.n === 'MAX' ? Math.max(...a) : e.n === 'LIMIT' ? Math.min(Math.max(a[1], a[0]), a[2]) : 0; }
    case 'bin': {
      if (e.op === 'AND') return !!evalAst(e.l, mem) && !!evalAst(e.r, mem);
      if (e.op === 'OR') return !!evalAst(e.l, mem) || !!evalAst(e.r, mem);
      if (e.op === 'XOR') return !!evalAst(e.l, mem) !== !!evalAst(e.r, mem);
      const l = evalAst(e.l, mem), r = evalAst(e.r, mem);
      switch (e.op) {
        case '+': return l + r; case '-': return l - r; case '*': return l * r;
        case '/': return r ? l / r : 0; case 'MOD': return r ? l % r : 0;
        case '=': return l === r; case '<>': return l !== r; case '<': return l < r; case '>': return l > r; case '<=': return l <= r; case '>=': return l >= r;
      }
    }
  }
  return 0;
}
const closed = (n, mem) => n.t === 'true' ? true : !n.ast ? false : n.t === 'nc' ? !evalAst(n.ast, mem) : !!evalAst(n.ast, mem);
function flow(n, pin, mem) {
  n._in = pin;
  if (n.t === 'ser') { let p = pin; for (const i of n.items) p = flow(i, p, mem); n._out = p; }
  else if (n.t === 'par') { let p = false; for (const i of n.items) p = flow(i, pin, mem) || p; n._out = p; }
  else { n._c = closed(n, mem); n._out = pin && n._c; }
  return n._out;
}

/* =================== SVG =================== */
const U = 80, RH = 58, RAIL = 24, CW = 7.2;
const leafW = n => n.t === 'true' ? 0.4 : n.t === 'cmp' ? Math.max(1.5, (n.text.length * CW + 30) / U) : Math.max(1, (n.tag.length * CW + 14) / U);
function size(n) {
  if (n.t === 'ser') { let w = 0, h = 1; for (const i of n.items) { const s = size(i); w += s.w; h = Math.max(h, s.h); } return n._s = {w, h}; }
  if (n.t === 'par') { let w = 0, h = 0; for (const i of n.items) { const s = size(i); w = Math.max(w, s.w); h += s.h; } return n._s = {w: w + 0.4, h}; }
  return n._s = {w: leafW(n), h: 1};
}
const outW = o => o.t === 'fb' ? 2.1 : o.t === 'move' ? Math.max(2, (o.text.length * CW + 24) / U) : Math.max(1.2, (o.tag || '').length * CW / U + 0.4);

function render(rungs, opts = {}) {
  const L = opts.labels || {};
  const segs = [];   // [{id, get}] wires that light up with power
  const parts = [];  // [{id, get, kind}] contacts / coils / live text
  let uid = 0;
  const seg = (x1, y1, x2, y2, get) => { const id = 'w' + (uid++); segs.push({id, get}); return `<path class="w" data-id="${id}" d="M${x1} ${y1}H${x2}${y2 !== y1 ? 'V' + y2 : ''}"/>`; };
  const vseg = (x, y1, y2, get) => { const id = 'w' + (uid++); segs.push({id, get}); return `<path class="w" data-id="${id}" d="M${x} ${y1}V${y2}"/>`; };
  const logic = rungs.filter(r => r.out.t !== 'st');
  let condMax = 2;
  for (const r of logic) condMax = Math.max(condMax, size(r.cond).w + 0.6);
  let outMax = 1.2;
  for (const r of logic) outMax = Math.max(outMax, outW(r.out));
  const W = RAIL + (condMax + outMax) * U + RAIL + 8;
  let y = 8, body = '';

  const draw = (n, x, top, w) => {
    const cy = top + RH * 0.6;
    if (n.t === 'ser') {
      let cx = x, s = '';
      n.items.forEach((i, k) => { const iw = k === n.items.length - 1 ? x + w - cx : i._s.w * U; s += draw(i, cx, top, iw); cx += iw; });
      return s;
    }
    if (n.t === 'par') {
      let s = '', t = top; const pad = 0.2 * U, ys = [];
      for (const i of n.items) {
        const icy = t + RH * 0.6; ys.push(icy);
        s += seg(x, icy, x + pad, icy, () => n._in);
        s += draw(i, x + pad, t, w - 2 * pad);
        s += seg(x + w - pad, icy, x + w, icy, () => i._out);
        t += i._s.h * RH;
      }
      s += vseg(x, ys[0], ys[ys.length - 1], () => n._in);
      s += vseg(x + w, ys[0], ys[ys.length - 1], () => n._out);
      return s;
    }
    const lw = leafW(n) * U;
    if (n.t === 'true') return seg(x, cy, x + w, cy, () => n._in);
    const id = 'p' + (uid++); parts.push({id, get: () => n._c, kind: 'contact'});
    const mid = x + lw / 2;
    let s = '';
    if (n.t === 'cmp') {
      const bw = lw - 16;
      s += seg(x, cy, x + 8, cy, () => n._in);
      s += `<g class="ct cmp" data-id="${id}"><rect x="${x + 8}" y="${cy - 12}" width="${bw}" height="24" rx="2"/><text x="${mid}" y="${cy + 4}" text-anchor="middle">${esc(n.text)}</text></g>`;
      s += seg(x + 8 + bw, cy, x + w, cy, () => n._out);
      return s;
    }
    s += seg(x, cy, mid - 7, cy, () => n._in);
    s += `<g class="ct" data-id="${id}"><path d="M${mid - 7} ${cy - 12}v24M${mid + 7} ${cy - 12}v24"/>${n.t === 'nc' ? `<path d="M${mid - 11} ${cy + 12}L${mid + 11} ${cy - 12}"/>` : ''}<text x="${mid}" y="${cy - 18}" text-anchor="middle">${esc(n.tag)}</text></g>`;
    s += seg(mid + 7, cy, x + w, cy, () => n._out);
    return s;
  };

  const drawOut = (r, x, top, w, val) => {
    const o = r.out, cy = top + RH * 0.6, pin = () => r.cond._out;
    if (o.t === 'coil' || o.t === 'set' || o.t === 'reset' || o.t === 'ncoil') {
      const id = 'p' + (uid++); parts.push({id, get: () => !!val(o.tag), kind: 'coil'});
      const cx = x + w - 30;
      const letter = o.t === 'set' ? 'S' : o.t === 'reset' ? 'R' : o.t === 'ncoil' ? '/' : '';
      return seg(x, cy, cx - 12, cy, pin) +
        `<g class="cl" data-id="${id}"><path d="M${cx - 6} ${cy - 13}a14 14 0 0 0 0 26M${cx + 6} ${cy - 13}a14 14 0 0 1 0 26"/><text class="lt" x="${cx}" y="${cy + 4}" text-anchor="middle">${letter}</text><text x="${cx}" y="${cy - 19}" text-anchor="middle">${esc(o.tag)}</text></g>` +
        seg(cx + 12, cy, x + w, cy, pin);
    }
    const bx = x + 14, bw = w - 22;
    if (o.t === 'fb') {
      const lines = o.params, bh = Math.max(RH * 0.9, 34 + lines.length * 14 + 14);
      const id = 'p' + (uid++);
      const inst = o.inst.toUpperCase();
      const live = () => {
        const f = opts.mem ? opts.mem()[inst] : null;
        if (!f) return '';
        if ('ET' in f) return `ET ${(f.ET / 1000).toFixed(1)}s · Q ${f.Q ? 1 : 0}`;
        if ('CV' in f) return `CV ${f.CV} · Q ${f.Q ? 1 : 0}`;
        if ('Q1' in f) return `Q1 ${f.Q1 ? 1 : 0}`;
        return `Q ${f.Q ? 1 : 0}`;
      };
      parts.push({id, get: live, kind: 'text'});
      parts.push({id: id + 'b', get: () => { const f = opts.mem ? opts.mem()[inst] : null; return !!(f && (f.Q || f.Q1)); }, kind: 'box'});
      return seg(x, cy, bx, cy, pin) +
        `<g class="fb" data-id="${id}b"><rect x="${bx}" y="${cy - 16}" width="${bw}" height="${bh}" rx="2"/>` +
        `<text class="fbt" x="${bx + bw / 2}" y="${cy - 3}" text-anchor="middle">${esc(o.type)}</text>` +
        `<text x="${bx + bw / 2}" y="${cy - 22}" text-anchor="middle">${esc(o.inst)}</text>` +
        `<text class="pin" x="${bx + 5}" y="${cy + 13}">${esc(o.pin)}</text>` +
        lines.map((l, i) => `<text class="pin" x="${bx + 5}" y="${cy + 28 + i * 14}">${esc(l)}</text>`).join('') +
        `<text class="live" data-id="${id}" x="${bx + bw - 5}" y="${cy + bh - 22}" text-anchor="end"></text></g>`;
    }
    // calculation box: an assignment that is not a single BOOL
    return seg(x, cy, bx, cy, pin) +
      `<g class="fb mv"><rect x="${bx}" y="${cy - 16}" width="${bw}" height="34" rx="2"/><text class="fbt" x="${bx + 6}" y="${cy - 4}">${esc(L.calc || 'CALC')}</text><text class="pin" x="${bx + 6}" y="${cy + 11}">${esc(o.text)}</text></g>`;
  };

  rungs.forEach((r, i) => {
    const top0 = y;
    const head = `${L.network || 'Network'} ${i + 1}`;
    body += `<g class="rung" data-r="${i}"><text class="nw" x="${RAIL + 2}" y="${y + 13}">${esc(head)}${r.comment ? ' · ' : ''}<tspan class="cm">${esc(r.comment || '')}</tspan></text>`;
    y += 20;
    if (r.out.t === 'st') {
      const ls = r.out.text.split('\n'), h = ls.length * 16 + 34;
      body += `<rect class="stb" x="${RAIL + 10}" y="${y}" width="${W - 2 * RAIL - 20}" height="${h}" rx="2"/><text class="fbt" x="${RAIL + 18}" y="${y + 16}">${esc(L.stBlock || 'ST block · no ladder equivalent')}</text>` +
        ls.map((l, k) => `<text class="code" x="${RAIL + 18}" y="${y + 34 + k * 16}" xml:space="preserve">${esc(l)}</text>`).join('');
      y += h + 14;
    } else {
      const cs = r.cond._s || size(r.cond);
      const ob = r.out.t === 'fb' ? Math.max(RH, 34 + r.out.params.length * 14 + 30) : RH;
      const h = Math.max(cs.h * RH, ob);
      const condEnd = RAIL + condMax * U;
      body += draw(r.cond, RAIL, y, condMax * U);
      body += drawOut(r, condEnd, y, outMax * U, opts.val || (() => false));
      y += h + 10;
    }
    body += `<path class="rail" d="M${RAIL} ${top0}V${y}M${W - RAIL} ${top0}V${y}"/></g>`;
  });
  const H = y + 6;
  const svg = `<svg class="ld" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(L.aria || 'Ladder diagram')}">${body}</svg>`;

  /* call with PLC memory to light the powered wires, closed contacts and energised coils */
  let els = null, last = new Map();
  const update = (host, mem) => {
    if (!els) { els = new Map(); host.querySelectorAll('[data-id]').forEach(e => els.set(e.dataset.id, e)); }
    for (const r of logic) flow(r.cond, true, mem);
    const set = (id, v) => { if (last.get(id) === v) return; last.set(id, v); const e = els.get(id); if (!e) return; if (typeof v === 'string') e.textContent = v; else e.classList.toggle('on', !!v); };
    for (const s of segs) set(s.id, !!s.get());
    for (const p of parts) set(p.id, p.get());
  };
  return {svg, update, width: W, height: H};
}

const api = {fromProgram, toST, condST, dnf, fromRows, render, evalAst, flow, ser, par, neg, printer, MAIN_PIN};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.HFALadder = api;
})(typeof window !== 'undefined' ? window : globalThis);
