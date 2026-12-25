/*
 * HFA ST Lab: the virtual processes a program can drive. Each one names its PLC inputs and
 * outputs; any variable with one of those names is wired to it. The lab picks the process
 * whose own names the program declares, so a lesson only has to declare its I/O.
 *   inputs(s)          → {NAME: value} read at the start of every scan
 *   physics(s, o, dt)  ← the outputs the scan wrote, advances the process by dt ms
 *   draw(s, o, now, $) paints the mimic; $('id') finds an element inside it
 */
(function (root) {
'use strict';

/* a repeatable random sequence, so a test run sees the same boxes every time */
const rng = seed => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const lamp = (el, on, color, glow = true) => { el.setAttribute('fill', on ? color : '#1A2027'); el.style.filter = on && glow ? `drop-shadow(0 0 7px ${color})` : 'none'; };

const SIMS = [
/* ---------------------------------------------------------------- tank */
{
  id: 'tank', tag: 'P&ID · TK-101',
  name: ['خزان بمضخة وصمام', 'Tank with pump and valve'],
  in: {Start:'BOOL', Stop:'BOOL', Level:'REAL', LSH:'BOOL', LSL:'BOOL'},
  out: ['Pump', 'Valve', 'Lamp', 'HiAlm'],
  unique: ['LEVEL', 'LSH', 'LSL', 'PUMP', 'VALVE', 'HIALM'],
  controls: [{key:'start', kind:'pb', cls:'start', label:'START · NO'}, {key:'stop', kind:'pb', cls:'stop', label:'STOP'}],
  aria: ['خزان بمضخة وصمام تفريغ', 'a tank with a pump and a drain valve'],
  svg: `<svg viewBox="0 0 420 220">
    <defs><clipPath id="tk"><rect x="150" y="30" width="110" height="160"/></clipPath></defs>
    <path d="M40 170h40M120 170h10V18h75v12" fill="none" stroke="#46515C" stroke-width="3"/>
    <path id="flowIn" d="M120 170h10V18h75v12" fill="none" stroke="#9FB3C8" stroke-width="3" stroke-dasharray="3 9" opacity="0"/>
    <circle id="pump" cx="100" cy="170" r="20" fill="none" stroke="#9FB3C8" stroke-width="2.5"/>
    <path d="M100 150l20 20-20 20" fill="none" stroke="#9FB3C8" stroke-width="2.5" opacity=".5"/>
    <text x="100" y="208" text-anchor="middle">P-101</text>
    <rect x="150" y="30" width="110" height="160" fill="#0A0C0F" stroke="#9FB3C8" stroke-width="2.5"/>
    <rect id="liq" x="150" y="190" width="110" height="0" fill="#3B5268" clip-path="url(#tk)"/>
    <path d="M150 46h8M150 174h8" stroke="#7F8B97"/>
    <text x="162" y="50">LSH 90</text><text x="162" y="178">LSL 10</text>
    <text id="lvTxt" x="205" y="115" text-anchor="middle" style="font-size:20px;fill:#E4E9EE">0.0%</text>
    <text x="205" y="134" text-anchor="middle">LT-101</text>
    <path d="M260 175h40M330 175h60" fill="none" stroke="#46515C" stroke-width="3"/>
    <path id="flowOut" d="M260 175h130" fill="none" stroke="#9FB3C8" stroke-width="3" stroke-dasharray="3 9" opacity="0"/>
    <path id="valve" d="M300 163v24l30-24v24z" fill="none" stroke="#9FB3C8" stroke-width="2.5"/>
    <text x="315" y="208" text-anchor="middle">XV-102</text>
    <circle id="lamp" cx="330" cy="50" r="14" fill="#1A2027" stroke="#46515C" stroke-width="2"/>
    <text x="330" y="82" text-anchor="middle">Lamp</text>
    <rect id="alm" x="370" y="36" width="28" height="28" fill="#1A2027" stroke="#46515C" stroke-width="2"/>
    <text x="384" y="82" text-anchor="middle">HiAlm</text></svg>`,
  make: () => ({level: 35, start: false, stop: false}),
  inputs: s => ({START: s.start, STOP: s.stop, LEVEL: +s.level.toFixed(2), LSH: s.level >= 90, LSL: s.level <= 10}),
  physics(s, o, dt) {
    const k = dt / 1000;
    s.level += ((o.PUMP ? 6 : 0) - (o.VALVE ? 5 : 0) - 0.6) * k;
    s.level = Math.max(0, Math.min(100, s.level));
  },
  draw(s, o, now, $) {
    const h = 160 * s.level / 100;
    $('liq').setAttribute('y', 190 - h); $('liq').setAttribute('height', h);
    $('lvTxt').textContent = s.level.toFixed(1) + '%';
    $('pump').setAttribute('fill', o.PUMP ? '#E4E9EE' : 'none');
    $('valve').setAttribute('fill', o.VALVE ? '#E4E9EE' : 'none');
    lamp($('lamp'), o.LAMP, '#FFB547');
    const blink = Math.floor(now / 400) % 2 === 0;
    $('alm').setAttribute('fill', o.HIALM && blink ? '#FF3D57' : o.HIALM ? '#5A1520' : '#1A2027');
    const off = -(now / 30) % 12;
    $('flowIn').style.opacity = o.PUMP ? 1 : 0; $('flowIn').style.strokeDashoffset = off;
    $('flowOut').style.opacity = o.VALVE ? 1 : 0; $('flowOut').style.strokeDashoffset = off;
  },
  trend: s => ({v: s.level, label: 'LT-101 %', band: [10, 90]}),
},

/* ---------------------------------------------------------------- star-delta motor */
{
  id: 'motor', tag: 'MCC · M-201 · Y/Δ',
  name: ['محرك بتشغيل نجمة/دلتا', 'Star-delta motor starter'],
  in: {Start:'BOOL', Stop:'BOOL', Trip:'BOOL'},
  out: ['KMain', 'KStar', 'KDelta', 'Fault'],
  unique: ['TRIP', 'KMAIN', 'KSTAR', 'KDELTA', 'FAULT'],
  controls: [{key:'start', kind:'pb', cls:'start', label:'START'}, {key:'stop', kind:'pb', cls:'stop', label:'STOP'}, {key:'trip', kind:'sw', label:'OVERLOAD TRIP'}],
  aria: ['محرك ثلاثي الطور بثلاثة كونتاكتورات', 'a three-phase motor with three contactors'],
  svg: `<svg viewBox="0 0 420 220">
    <path d="M30 30h360" stroke="#46515C" stroke-width="3"/><text x="30" y="22">L1 L2 L3 · 400 V</text>
    <g id="km"><rect x="60" y="56" width="70" height="44" rx="3" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="95" y="83" text-anchor="middle" style="fill:#E4E9EE">KM</text></g>
    <g id="ky"><rect x="60" y="130" width="70" height="44" rx="3" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="95" y="157" text-anchor="middle" style="fill:#E4E9EE">KY</text></g>
    <g id="kd"><rect x="160" y="130" width="70" height="44" rx="3" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="195" y="157" text-anchor="middle" style="fill:#E4E9EE">KΔ</text></g>
    <path d="M95 30v26M95 100v30M130 78h65v52M195 30v0" fill="none" stroke="#46515C" stroke-width="2"/>
    <path d="M130 78h150" fill="none" stroke="#46515C" stroke-width="2"/>
    <circle cx="320" cy="110" r="52" fill="#0A0C0F" stroke="#9FB3C8" stroke-width="2.5"/>
    <g id="fan" transform="rotate(0 320 110)"><path d="M320 110l0-40M320 110l35 20M320 110l-35 20" stroke="#9FB3C8" stroke-width="5" stroke-linecap="round"/></g>
    <circle cx="320" cy="110" r="7" fill="#9FB3C8"/>
    <text id="rpm" x="320" y="186" text-anchor="middle" style="font-size:16px;fill:#E4E9EE">0 rpm</text>
    <text id="amps" x="320" y="204" text-anchor="middle">0 A</text>
    <text x="160" y="196">M-201 · 11 kW</text>
    <rect id="fault" x="150" y="44" width="100" height="22" rx="2" fill="#1A2027" stroke="#46515C"/>
    <text id="faultTx" x="200" y="59" text-anchor="middle">FAULT</text>
    <circle id="trip" cx="380" cy="190" r="9" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="380" y="214" text-anchor="middle">OL</text></svg>`,
  make: () => ({speed: 0, amps: 0, angle: 0, start: false, stop: false, trip: false, short: 0, hot: 0}),
  inputs: s => ({START: s.start, STOP: s.stop, TRIP: s.trip}),
  physics(s, o, dt) {
    const k = dt / 1000, max = 1480;
    if (o.KSTAR && o.KDELTA && o.KMAIN) s.short = 1500;            // both windings at once: a dead short
    if (s.short > 0) { s.short -= dt; s.speed = Math.max(0, s.speed - 400 * k); s.amps = 0; s.angle += s.speed * k * 6; return; }
    const on = o.KMAIN && (o.KSTAR !== o.KDELTA);
    const slip = 1 - s.speed / max;
    if (on && o.KSTAR) { s.speed = Math.min(max * 0.95, s.speed + 260 * k); s.amps = 20 + 45 * slip; }
    else if (on) { s.speed = Math.min(max, s.speed + 620 * k); s.amps = 20 + 120 * slip; }
    else { s.speed = Math.max(0, s.speed - 320 * k); s.amps = 0; }
    s.hot = s.amps > 100 ? s.hot + dt : Math.max(0, s.hot - dt);   // a direct-on-line start overheats the relay
    if (s.hot > 2500) { s.trip = true; s.hot = 0; }
    s.angle += s.speed * k * 6;
  },
  draw(s, o, now, $) {
    const box = (id, on) => { const r = $(id).querySelector('rect'); r.setAttribute('fill', on ? '#1F7A4A' : '#1A2027'); r.setAttribute('stroke', on ? '#3FB878' : '#46515C'); };
    box('km', o.KMAIN); box('ky', o.KSTAR); box('kd', o.KDELTA);
    $('fan').setAttribute('transform', `rotate(${s.angle % 360} 320 110)`);
    $('rpm').textContent = Math.round(s.speed) + ' rpm';
    $('amps').textContent = Math.round(s.amps) + ' A' + (o.KSTAR && !o.KDELTA ? ' · Y' : o.KDELTA && !o.KSTAR && o.KMAIN ? ' · Δ' : '');
    const blink = Math.floor(now / 300) % 2 === 0;
    const bad = s.short > 0;
    $('fault').setAttribute('fill', bad && blink ? '#FF3D57' : o.FAULT ? '#5A1520' : '#1A2027');
    $('faultTx').textContent = bad ? 'SHORT Y+Δ' : 'FAULT';
    lamp($('trip'), s.trip, '#FFD43B');
  },
  trend: s => ({v: s.speed / 14.8, label: 'SPEED %', band: [0, 100]}),
},

/* ---------------------------------------------------------------- traffic light */
{
  id: 'traffic', tag: 'JUNCTION · TL-1',
  name: ['إشارة مرور مع عبور مشاة', 'Traffic light with a pedestrian crossing'],
  in: {PedBtn:'BOOL', Night:'BOOL'},
  out: ['Red', 'Amber', 'Green', 'Walk'],
  unique: ['PEDBTN', 'NIGHT', 'RED', 'AMBER', 'GREEN', 'WALK'],
  controls: [{key:'ped', kind:'pb', cls:'start', label:'PED BUTTON'}, {key:'night', kind:'sw', label:'NIGHT MODE'}],
  aria: ['تقاطع بإشارة مرور وإشارة مشاة', 'a junction with a traffic light and a pedestrian signal'],
  svg: `<svg viewBox="0 0 420 220">
    <rect x="0" y="150" width="420" height="50" fill="#141A20"/><path d="M0 175h420" stroke="#46515C" stroke-dasharray="14 12"/>
    <g fill="#E4E9EE" opacity=".9">${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${250 + i * 0}" y="${152 + i * 8}" width="40" height="4"/>`).join('')}</g>
    <g id="cars"><rect x="20" y="158" width="44" height="14" rx="3" fill="#7FB2FF"/><rect x="-60" y="178" width="44" height="14" rx="3" fill="#C9A3FF"/></g>
    <rect x="60" y="14" width="44" height="120" rx="6" fill="#0A0C0F" stroke="#46515C" stroke-width="2"/>
    <circle id="r" cx="82" cy="38" r="14"/><circle id="a" cx="82" cy="74" r="14"/><circle id="g" cx="82" cy="110" r="14"/>
    <path d="M82 134v16" stroke="#46515C" stroke-width="3"/>
    <rect x="320" y="30" width="56" height="86" rx="6" fill="#0A0C0F" stroke="#46515C" stroke-width="2"/>
    <g id="dw"><circle cx="348" cy="52" r="5"/><path d="M341 60h14l-2 14h-10zM339 64l-3 8M357 64l3 8"/></g>
    <g id="wk"><circle cx="348" cy="88" r="5"/><path d="M346 95l-6 16M348 95l7 15M342 100l-6 3M352 99l6 5"/></g>
    <path d="M348 116v34" stroke="#46515C" stroke-width="3"/>
    <circle id="ped" cx="300" cy="138" r="7" fill="#1A2027" stroke="#46515C"/><text x="300" y="128" text-anchor="middle">WAIT</text>
    <text x="82" y="214" text-anchor="middle">TL-1</text><text x="348" y="214" text-anchor="middle">PED-1</text>
    <rect id="conf" x="140" y="20" width="140" height="24" rx="2" fill="#1A2027" stroke="#46515C"/><text id="confTx" x="210" y="36" text-anchor="middle">SAFE</text></svg>`,
  make: () => ({ped: false, night: false, waiting: false, carX: 20, conflict: 0}),
  inputs: s => ({PEDBTN: s.ped, NIGHT: s.night}),
  physics(s, o, dt) {
    if (s.ped) s.waiting = true;
    if (o.WALK) s.waiting = false;
    if (o.GREEN && !o.RED) s.carX = (s.carX + 90 * dt / 1000) % 520;
    else if (s.carX < 30 || s.carX > 70) s.carX = (s.carX + 90 * dt / 1000) % 520; // cars already past the line keep going
    s.conflict = (o.GREEN && o.WALK) || (o.GREEN && o.RED) ? 1 : 0;
  },
  draw(s, o, now, $) {
    lamp($('r'), o.RED, '#FF3D57'); lamp($('a'), o.AMBER, '#FFB547'); lamp($('g'), o.GREEN, '#3FB878');
    $('wk').setAttribute('fill', o.WALK ? '#3FB878' : '#26303A'); $('wk').setAttribute('stroke', o.WALK ? '#3FB878' : '#26303A');
    $('dw').setAttribute('fill', o.WALK ? '#26303A' : '#FF3D57'); $('dw').setAttribute('stroke', o.WALK ? '#26303A' : '#FF3D57');
    lamp($('ped'), s.waiting, '#FFB547');
    $('cars').setAttribute('transform', `translate(${s.carX - 20} 0)`);
    const blink = Math.floor(now / 300) % 2 === 0;
    $('conf').setAttribute('fill', s.conflict && blink ? '#FF3D57' : '#1A2027');
    $('confTx').textContent = s.conflict ? 'CONFLICT' : 'SAFE';
  },
  trend: () => null,
},

/* ---------------------------------------------------------------- conveyor with reject */
{
  id: 'conveyor', tag: 'LINE · CV-301',
  name: ['سير ناقل بفرز الصناديق', 'Conveyor that sorts boxes'],
  in: {Start:'BOOL', Stop:'BOOL', PE:'BOOL', Tall:'BOOL'},
  out: ['Belt', 'Pusher', 'Lamp'],
  unique: ['PE', 'TALL', 'BELT', 'PUSHER'],
  controls: [{key:'start', kind:'pb', cls:'start', label:'START'}, {key:'stop', kind:'pb', cls:'stop', label:'STOP'}],
  aria: ['سير ناقل بحساس ضوئي ومكبس رفض', 'a conveyor with a photo-eye and a reject pusher'],
  svg: `<svg viewBox="0 0 420 220">
    <rect x="30" y="120" width="360" height="16" rx="8" fill="#1A2027" stroke="#9FB3C8" stroke-width="2"/>
    <path id="beltMv" d="M38 128h344" stroke="#46515C" stroke-width="2" stroke-dasharray="6 10"/>
    <circle cx="38" cy="128" r="8" fill="none" stroke="#9FB3C8" stroke-width="2"/><circle cx="382" cy="128" r="8" fill="none" stroke="#9FB3C8" stroke-width="2"/>
    <g id="boxes"></g>
    <path d="M214 40v40" stroke="#46515C" stroke-width="2"/><rect x="204" y="30" width="20" height="12" fill="#1A2027" stroke="#9FB3C8"/>
    <path id="beam" d="M214 82v36" stroke="#FF3D57" stroke-width="2" stroke-dasharray="3 4" opacity=".35"/>
    <text x="214" y="24" text-anchor="middle">PE · Tall</text>
    <rect x="186" y="170" width="56" height="22" fill="#1A2027" stroke="#46515C"/><text x="214" y="208" text-anchor="middle">REJECT</text>
    <rect id="push" x="196" y="64" width="36" height="12" fill="#9FB3C8"/>
    <circle id="lampC" cx="380" cy="40" r="12" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="380" y="68" text-anchor="middle">Lamp</text>
    <text id="cnt" x="30" y="40" style="fill:#E4E9EE">OK 0 · REJ 0 · ERR 0</text>
    <text x="30" y="58">CV-301 · M-301</text></svg>`,
  make: () => ({start: false, stop: false, boxes: [], spawn: 1200, push: 0, ok: 0, rej: 0, err: 0, rnd: rng(7)}),
  at: (s, lo, hi) => s.boxes.filter(b => b.x >= lo && b.x <= hi),
  inputs(s) { const here = this.at(s, 50, 58); return {START: s.start, STOP: s.stop, PE: here.length > 0, TALL: here.some(b => b.tall)}; },
  physics(s, o, dt) {
    const k = dt / 1000;
    s.push = o.PUSHER ? Math.min(1, s.push + 5 * k) : Math.max(0, s.push - 5 * k);
    if (o.BELT) {
      s.spawn -= dt;
      if (s.spawn <= 0 && !s.boxes.some(b => b.x < 12)) { s.boxes.push({x: 0, tall: s.rnd() < 0.4}); s.spawn = 1800 + s.rnd() * 1400; }
      for (const b of s.boxes) b.x += 11 * k;
    }
    if (s.push > 0.8) for (const b of this.at(s, 47, 61)) { b.gone = true; if (b.tall) s.rej++; else s.err++; }
    for (const b of s.boxes) if (b.x >= 100) { b.gone = true; if (b.tall) s.err++; else s.ok++; }
    s.boxes = s.boxes.filter(b => !b.gone);
  },
  draw(s, o, now, $) {
    $('boxes').innerHTML = s.boxes.map(b => { const h = b.tall ? 46 : 24, x = 38 + b.x * 3.3; return `<rect x="${x - 13}" y="${120 - h}" width="26" height="${h}" rx="2" fill="${b.tall ? '#C9A3FF' : '#E8A07A'}" stroke="#0A0C0F"/>`; }).join('');
    $('beltMv').style.strokeDashoffset = o.BELT ? -(now / 25) % 16 : 0;
    const pe = this.at(s, 50, 58).length > 0;
    $('beam').style.opacity = pe ? 1 : 0.35;
    $('push').setAttribute('y', 64 + s.push * 34);
    lamp($('lampC'), o.LAMP, '#FFB547');
    $('cnt').textContent = `OK ${s.ok} · REJ ${s.rej} · ERR ${s.err}`;
  },
  trend: () => null,
},

/* ---------------------------------------------------------------- roller door */
{
  id: 'door', tag: 'GATE · D-401',
  name: ['باب رافع بمفاتيح نهاية', 'Roller door with limit switches'],
  in: {BtnOpen:'BOOL', BtnClose:'BOOL', LsOpen:'BOOL', LsClosed:'BOOL', Beam:'BOOL'},
  out: ['MotUp', 'MotDown', 'Beacon'],
  unique: ['BTNOPEN', 'BTNCLOSE', 'LSOPEN', 'LSCLOSED', 'BEAM', 'MOTUP', 'MOTDOWN', 'BEACON'],
  controls: [{key:'open', kind:'pb', cls:'start', label:'OPEN'}, {key:'close', kind:'pb', cls:'stop', label:'CLOSE'}, {key:'beam', kind:'sw', label:'CAR IN DOORWAY'}],
  aria: ['باب رافع بمحرك باتجاهين ومفاتيح نهاية وحساس ضوئي', 'a roller door with a reversing motor, limit switches and a safety beam'],
  svg: `<svg viewBox="0 0 420 220">
    <rect x="110" y="20" width="200" height="170" fill="#0A0C0F" stroke="#9FB3C8" stroke-width="2.5"/>
    <rect id="panel" x="112" y="22" width="196" height="166" fill="#3B5268"/>
    <g id="slats"></g>
    <path d="M100 190h220" stroke="#9FB3C8" stroke-width="3"/>
    <path id="beamL" d="M114 176h192" stroke="#FF3D57" stroke-width="2" stroke-dasharray="4 4" opacity=".3"/>
    <rect id="car" x="170" y="150" width="80" height="30" rx="6" fill="#7FB2FF" opacity="0"/>
    <circle id="lsO" cx="330" cy="30" r="7" fill="#1A2027" stroke="#46515C"/><text x="342" y="34">LS OPEN</text>
    <circle id="lsC" cx="330" cy="182" r="7" fill="#1A2027" stroke="#46515C"/><text x="342" y="186">LS CLOSED</text>
    <circle id="bcn" cx="60" cy="40" r="14" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="60" y="72" text-anchor="middle">Beacon</text>
    <text id="dir" x="60" y="110" text-anchor="middle" style="font-size:22px;fill:#E4E9EE">■</text>
    <text id="pos" x="60" y="134" text-anchor="middle">0%</text>
    <rect id="warn" x="20" y="150" width="80" height="22" rx="2" fill="#1A2027" stroke="#46515C"/><text id="warnTx" x="60" y="165" text-anchor="middle">OK</text></svg>`,
  make: () => ({open: false, close: false, beam: false, pos: 0, hit: 0, jam: 0}),
  inputs: s => ({BTNOPEN: s.open, BTNCLOSE: s.close, LSOPEN: s.pos >= 99.5, LSCLOSED: s.pos <= 0.5, BEAM: s.beam}),
  physics(s, o, dt) {
    const k = dt / 1000;
    if (o.MOTUP && o.MOTDOWN) { s.jam = 1200; return; }       // both directions at once: the motor fights itself
    if (s.jam > 0) { s.jam -= dt; return; }
    if (o.MOTUP) s.pos = Math.min(100, s.pos + 14 * k);
    if (o.MOTDOWN) {
      if (s.beam && s.pos < 30) { s.hit = 1500; return; }      // the door has come down on the car
      s.pos = Math.max(0, s.pos - 14 * k);
    }
    if (s.hit > 0) s.hit -= dt;
  },
  draw(s, o, now, $) {
    const h = 166 * (1 - s.pos / 100);
    $('panel').setAttribute('height', Math.max(0, h));
    $('slats').innerHTML = Array.from({length: Math.floor(h / 14)}, (_, i) => `<path d="M112 ${22 + h - 6 - i * 14}h196" stroke="#2C3E50"/>`).join('');
    $('beamL').style.opacity = s.beam ? 1 : 0.3; $('car').style.opacity = s.beam ? 0.85 : 0;
    lamp($('lsO'), s.pos >= 99.5, '#3FB878'); lamp($('lsC'), s.pos <= 0.5, '#3FB878');
    const blink = Math.floor(now / 350) % 2 === 0;
    lamp($('bcn'), o.BEACON && blink, '#FFB547');
    $('dir').textContent = o.MOTUP && o.MOTDOWN ? '✕' : o.MOTUP ? '▲' : o.MOTDOWN ? '▼' : '■';
    $('pos').textContent = Math.round(s.pos) + '%';
    const bad = s.hit > 0 ? 'CRUSH' : s.jam > 0 ? 'UP+DOWN' : '';
    $('warn').setAttribute('fill', bad && blink ? '#FF3D57' : '#1A2027'); $('warnTx').textContent = bad || 'OK';
  },
  trend: s => ({v: s.pos, label: 'OPEN %', band: [0, 100]}),
},

/* ---------------------------------------------------------------- logic trainer */
{
  id: 'logic', tag: 'TRAINER · I/O',
  name: ['لوحة مفاتيح ومصابيح', 'Switches and lamps trainer'],
  in: {S1:'BOOL', S2:'BOOL', S3:'BOOL', S4:'BOOL', PB1:'BOOL', PB2:'BOOL'},
  out: ['L1', 'L2', 'L3', 'L4'],
  unique: ['S1', 'S2', 'S3', 'S4', 'PB1', 'PB2', 'L1', 'L2', 'L3', 'L4'],
  controls: [{key:'s1', kind:'sw', label:'S1'}, {key:'s2', kind:'sw', label:'S2'}, {key:'s3', kind:'sw', label:'S3'}, {key:'s4', kind:'sw', label:'S4'}, {key:'pb1', kind:'pb', cls:'start', label:'PB1'}, {key:'pb2', kind:'pb', cls:'stop', label:'PB2'}],
  aria: ['لوحة تدريب بأربعة مصابيح', 'a trainer panel with four lamps'],
  svg: `<svg viewBox="0 0 420 150">
    <rect x="10" y="10" width="400" height="130" rx="6" fill="#0A0C0F" stroke="#46515C" stroke-width="2"/>
    ${[1, 2, 3, 4].map(i => `<circle id="l${i}" cx="${20 + i * 76}" cy="64" r="24" fill="#1A2027" stroke="#46515C" stroke-width="2"/><text x="${20 + i * 76}" y="116" text-anchor="middle" style="font-size:14px">L${i}</text>`).join('')}</svg>`,
  make: () => ({s1: false, s2: false, s3: false, s4: false, pb1: false, pb2: false}),
  inputs: s => ({S1: s.s1, S2: s.s2, S3: s.s3, S4: s.s4, PB1: s.pb1, PB2: s.pb2}),
  physics() {},
  draw(s, o, now, $) { const c = ['#FF3D57', '#FFB547', '#3FB878', '#7FB2FF']; [1, 2, 3, 4].forEach(i => lamp($('l' + i), o['L' + i], c[i - 1])); },
  trend: () => null,
},
];

/* the process whose own names a program declares the most of; the tank when it names none */
function pick(names) {
  let best = SIMS[0], score = 0;
  for (const sim of SIMS) { const n = sim.unique.filter(u => names.has(u)).length; if (n > score) { best = sim; score = n; } }
  return best;
}

const api = {SIMS, pick, byId: id => SIMS.find(s => s.id === id)};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.HFASims = api;
})(typeof window !== 'undefined' ? window : globalThis);
