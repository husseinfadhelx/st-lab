import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { makeVM, parse, STError, toSCL } from '../interpreter.js'

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
// ladder.js and sims.js are plain browser scripts, so they are loaded the way the page loads them
const load = (f) => {
  const m = { exports: {} }
  new Function('module', 'window', read(f))(m, undefined)
  return m.exports
}
const LD = load('ladder.js')
const SIMS = load('sims.js')
const examples = readdirSync(new URL('../examples/', import.meta.url))
  .filter((f) => f.endsWith('.st'))
  .map((f) => [f, read(`examples/${f}`)])

const run = (vm, ms) => {
  for (let t = 0; t < ms; t += 50) vm.scan(50)
}

test('every example runs, exports to SCL and survives the ladder round trip', () => {
  assert.ok(examples.length > 0)
  for (const [file, code] of examples) {
    const prog = parse(code)
    assert.ok(SIMS.pick(new Set(prog.decls.keys())).id, file)
    run(makeVM(prog), 2000)
    assert.match(toSCL(prog), /END_FUNCTION_BLOCK/, file)
    const st = LD.fromProgram(prog, code).map((r) => LD.toST(r)).join('\n')
    const head = code.slice(0, code.lastIndexOf('END_VAR') + 'END_VAR'.length)
    assert.doesNotThrow(() => parse(`${head}\n${st}\nEND_PROGRAM`), file)
  }
})

test('a seal-in holds until STOP', () => {
  const vm = makeVM(parse(`PROGRAM P
VAR_INPUT Start, Stop : BOOL; END_VAR
VAR_OUTPUT Pump : BOOL; END_VAR
Pump := (Start OR Pump) AND NOT Stop;
END_PROGRAM`))
  vm.mem.START = true
  vm.scan(50)
  vm.mem.START = false
  vm.scan(50)
  assert.equal(vm.mem.PUMP, true)
  vm.mem.STOP = true
  vm.scan(50)
  assert.equal(vm.mem.PUMP, false)
})

test('TON waits, TOF holds, CTU counts edges', () => {
  const vm = makeVM(parse(`PROGRAM P
VAR_INPUT X : BOOL; END_VAR
VAR A : TON; B : TOF; C : CTU; END_VAR
A(IN := X, PT := T#1s);
B(IN := X, PT := T#1s);
C(CU := X, R := FALSE, PV := 2);
END_PROGRAM`))
  vm.mem.X = true
  run(vm, 950)
  assert.equal(vm.mem.A.Q, false)
  run(vm, 50)
  assert.equal(vm.mem.A.Q, true)
  assert.equal(vm.mem.C.CV, 1)
  vm.mem.X = false
  run(vm, 950)
  assert.equal(vm.mem.B.Q, true)
  run(vm, 50)
  assert.equal(vm.mem.B.Q, false)
})

test('the SCL export keeps the declared integer type', () => {
  const scl = toSCL(parse(`PROGRAM P
VAR Total : DINT := 100000; Step : INT; END_VAR
Total := Total + 1;
END_PROGRAM`))
  assert.match(scl, /Total : DInt := 100000;/)
  assert.match(scl, /Step : Int;/)
})

test('errors carry the line, and an endless loop trips the watchdog', () => {
  assert.throws(() => parse('PROGRAM P\nX := 1;\nEND_PROGRAM'), (e) => e instanceof STError && e.line === 2)
  const vm = makeVM(parse('PROGRAM P\nVAR X : BOOL; END_VAR\nWHILE TRUE DO X := TRUE; END_WHILE;\nEND_PROGRAM'))
  assert.throws(() => vm.scan(50), /watchdog/)
})
