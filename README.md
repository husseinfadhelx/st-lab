# ST Lab: free online Structured Text (IEC 61131-3) PLC simulator

**Try it live: [husseinfadhel.com/en/workshop/st-lab](https://husseinfadhel.com/en/workshop/st-lab)** · [بالعربي](https://husseinfadhel.com/ar/workshop/st-lab)

Write Structured Text, run it on a 50 ms scan cycle against one of six virtual processes, see the same program as a live ladder diagram (or build ladder rungs and get the ST), watch every variable live, and export the program to Siemens SCL for TIA Portal. No install, no sign-up, nothing sent to a server.

![ST Lab running a tank program: code, live process, ladder and watch table](docs/st-lab.png)

## Why

Most people learning PLC programming have no PLC on their desk. Vendor simulators are heavy, licensed and Windows-only. ST Lab runs in the browser, on a phone too, and follows the PLC scan cycle: read inputs, execute top to bottom, write outputs, every scan.

## Features

- **IEC 61131-3 Structured Text**: `IF / ELSIF / CASE / FOR / WHILE`, `AND OR XOR NOT MOD`, types `BOOL INT REAL TIME`, plus `SINT DINT UINT UDINT BYTE WORD DWORD LREAL`, literals like `16#FF`, `2#1010`, `T#1s500ms`.
- **Function blocks with standard behaviour**: `TON TOF TP R_TRIG F_TRIG CTU CTD SR RS`. Functions `ABS MIN MAX LIMIT SQRT`.
- **Virtual processes** (`sims.js`): the lab picks the one whose I/O names your program declares.
  - Tank: `Start Stop Level LSH LSL` in, `Pump Valve Lamp HiAlm` out
  - Star-delta motor: `Start Stop Trip` in, `KMain KStar KDelta Fault` out
  - Traffic light: `PedBtn Night` in, `Red Amber Green Walk` out
  - Sorting conveyor: `Start Stop PE Tall` in, `Belt Pusher Lamp` out
  - Roller door: `BtnOpen BtnClose LsOpen LsClosed Beam` in, `MotUp MotDown Beacon` out
  - Trainer: `S1 S2 S3 S4 PB1 PB2` in, `L1 L2 L3 L4` out
- **Ladder** (`ladder.js`): every program is drawn as IEC ladder with live power flow. Boolean assignments, `IF … THEN X := TRUE/FALSE`, comparisons, timers, counters, edges and SR/RS become rungs; arithmetic becomes a CALC box; loops and blocks called inside `IF`/`CASE` stay as an ST box. The rung builder writes ladder back into the program as ST.
- **Watch table** with forcing of BOOL values, a level trend, and diagnostics with line numbers.
- **Watchdog**: a `WHILE` or `FOR` that never ends trips after 10 000 iterations in one scan.
- **Export to Siemens SCL**: `#` before locals, `TON_TIME` instances and an optimized-access function block. Integer types keep the width you declared, so a `DINT` stays a `DInt`.
- **Share code**: one button makes a link that carries your program (in the `#` fragment, so it never reaches a server). Paste it on Reddit or Stack Overflow and whoever opens it gets your code ready to run.
- **Arabic and English** interface (`?lang=en`).

## Use it

The simplest way is the hosted version: [husseinfadhel.com/en/workshop/st-lab](https://husseinfadhel.com/en/workshop/st-lab).

To run it locally, open `st-lab.html` in a browser. Keep `sims.js`, `ladder.js` and `fonts/` next to it.

Load a program from a link:

```
st-lab.html?lang=en#code=PROGRAM%20...   (URL-encoded source)
```

### The interpreter as a module

`interpreter.js` is the same lexer, parser, scan-cycle VM and SCL exporter as an ES module, for tests, CI checks of your own ST snippets, or another UI:

```js
import { parse, makeVM, toSCL } from './interpreter.js'

const prog = parse(`PROGRAM Blink
VAR_OUTPUT
  Lamp : BOOL;
END_VAR
VAR
  T1 : TON;
END_VAR
T1(IN := NOT T1.Q, PT := T#500ms);
Lamp := T1.Q;
END_PROGRAM`)

const vm = makeVM(prog)
for (let i = 0; i < 20; i++) vm.scan(50)   // 20 scans of 50 ms
console.log(vm.mem.LAMP)
console.log(toSCL(prog))                    // Siemens SCL
```

Errors are thrown as `STError` with a `line` property.

## Examples

The `examples/` folder holds programs from the free course, each ready to paste into the lab:

| File | What it shows |
|---|---|
| `portable-fill-drain.st` | Plain IEC code with no vendor extensions; compare it with the SCL export |
| `recipe-select.st` | Selecting a setpoint set with `CASE` instead of a pointer |
| `style-guide.st` | Naming prefixes, named limits and comments that explain why |
| `ton-vs-tof.st` | TON vs TOF and counting presses with `CTU`, the classic interview question |

## Learn Structured Text

ST Lab is built into every lesson of a free 34-lesson Structured Text course, from the scan cycle to PID control, state machines and ISA-18.2 alarms: [husseinfadhel.com/en/learn/structured-text](https://husseinfadhel.com/en/learn/structured-text). All 34 programs are in [structured-text-by-example](https://github.com/husseinfadhelx/structured-text-by-example).

## Limits

- This is a learning tool, not a PLC runtime. Do not use it to control equipment.
- It covers part of IEC 61131-3. The missing parts are listed below.
- Integers do not overflow here. On a real CPU an `INT` past 32767 wraps or faults.
- `BYTE`, `WORD` and `DWORD` behave as numbers, and `AND OR XOR NOT` work on `BOOL` only.
- Check exported SCL in TIA Portal before you use it.

## Not supported (yet)

`ARRAY`, `STRUCT`, `TYPE`, user `FUNCTION` / `FUNCTION_BLOCK`, `REPEAT`, `EXIT`, `RETURN`, `CTUD`, `SEL`, `MUX`, strings and pointers. Issues and pull requests are welcome.

## Tests

```
npm test
```

Node 20 or later, no dependencies. The tests run the interpreter, the SCL export and the ladder round trip on every example.

## Author

Hussein Fadhel Al-Ali, control, automation and IIoT engineer, Basra, Iraq. [husseinfadhel.com](https://husseinfadhel.com)

## Licence

MIT, see [LICENSE](LICENSE). The fonts in `fonts/` keep their own licence, see `fonts/LICENSE.txt`.

Not affiliated with or endorsed by Siemens or any other PLC vendor. Trademarks belong to their owners.
