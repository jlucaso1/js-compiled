# js-compiled

Benchmarks JavaScript/TypeScript runtimes and ahead-of-time compilers on
**execution time**, **peak memory**, **artifact size**, **compile time**, and
**coverage** (how much real JS/TS each compiler accepts). Measurements include
the host needed to run each artifact.

Results are produced by GitHub Actions and published to GitHub Pages at
https://jlucaso1.github.io/js-compiled/

## Candidates

Core runners:

| runner | kind | what it is |
|---|---|---|
| `node` | executes directly | Node.js (V8, JIT), runs `.ts` via type stripping |
| `bun` | executes directly | Bun (JavaScriptCore, JIT) |
| `scriptc` | **compiles** | [vercel-labs/scriptc](https://github.com/vercel-labs/scriptc), TS → IR → LLVM → native, no JS engine |
| `geatsc` | **compiles** | [geastack/compiler](https://github.com/geastack/compiler), TypeScript → C++ → native with a C++20 toolchain, no JS engine |
| `porffor` | **compiles** | [CanadaHonk/porffor](https://github.com/CanadaHonk/porffor) — AOT JS/TS → C → native |
| `perry` | **compiles** | [PerryTS/perry](https://github.com/PerryTS/perry) — TypeScript → native |

Extras, with `--runners=all`:

| runner | what it is |
|---|---|
| `porffor-js` | Porffor fed the same program with type annotations stripped |
| `shermes` | [facebook/hermes](https://github.com/facebook/hermes) (`static_h` branch) — AOT JS/TS → Hermes IR → C → native |
| `quickjs-ng` | [quickjs-ng/quickjs](https://github.com/quickjs-ng/quickjs) — compiles JS to standalone executable bundling bytecode and engine |
| `bun-aot` | [oven-sh/bun](https://github.com/oven-sh/bun) [Ahead-of-time compilation](https://bun.com/docs/compiler/aot), `bun compile --trim`; machine code with a trimmed runtime |
| `tsn` | [typenoon/tsn](https://github.com/typenoon/tsn) — a TypeScript subset compiled ahead of time to native executables through C (`gcc`/`clang -O2`); release archives pinned in [`scripts/tsn.json`](scripts/tsn.json) |
| `bun-compile` | `bun build --compile` — bundles the code **with the engine** |
| `deno-compile` | `deno compile` (V8) — same idea |
| `deno-compile-quickjs` | `deno compile --engine quickjs` — smaller, experimental engine |
| `deno` | Deno executing directly |
| `jz-native` | [jz](https://jz.js.org/) → WebAssembly → WABT `wasm2c` → `clang -O3`, standalone native executable; source revisions pinned in `scripts/setup-jz-native.sh` |
| `js2wasm` | [loopdive/js2](https://github.com/loopdive/js2) → WasmGC/WASI, executed by pinned Wasmtime |
| `assemblyscript` | AssemblyScript → Wasm/WASI with its incremental runtime and WASI shim, executed by pinned Wasmtime |
| `js2wasm-clever` | Same js2wasm WasmGC/WASI modules, executed by pinned clever-wasm |
| `assemblyscript-clever` | Same AssemblyScript Wasm/WASI modules, executed by pinned clever-wasm |

`bun-compile` and the `deno-compile` runners embed the whole runtime. They are
not AOT compilers; they anchor the binary-size column against real AOT output.

## Usage

```sh
npm ci
./scripts/setup.sh                 # vendors native tools, pinned jz/WABT, Wasmtime, and clever-wasm
./scripts/setup-clever-wasm.sh     # rebuilds the pinned clever-wasm host alone, Linux x86_64/arm64
./scripts/setup-bun-aot.sh         # optional experimental Bun AOT, Linux x86_64
./scripts/setup-tsn.sh             # optional tsn, Linux x86_64/arm64 or macOS arm64

node harness/run.mjs --list        # benches and runners
node harness/run.mjs               # core candidates, 5 runs each
node harness/run.mjs --runners=all
node harness/run.mjs --benches=10-fib --runs=10
node harness/run.mjs --quick       # 1 run, no warmup

node harness/report.mjs            # results/latest.json -> REPORT.md + site/
```

Requires Node 24+, `clang`, a C++20 compiler (`c++` by default; set `CXX` for
geatsc), `cc`, `cmake`, `ninja`, ICU headers and Python 3 (Static Hermes), and
GNU `time` on Linux. Exact versions and checksums for npm packages, Wasmtime,
jz/WABT, Porffor, Hermes, QuickJS-ng, Bun AOT, and tsn are pinned in
`package-lock.json` and `scripts/`; the harness records the exact toolchain
version and commit in every result file.

## Embedding the report

Results live only on GitHub Pages. Other sites can embed the compact report:

```html
<iframe src="https://jlucaso1.github.io/js-compiled/embed.html" title="JavaScript/TypeScript compiler benchmark results" width="100%" height="720" loading="lazy" style="border:0"></iframe>
```

Scope it with `?bench=10-fib&metric=time,memory&runner=node,perry` (metric keys:
`time`, `memory`, `binary`, `module`, `host`, `build`), or fetch
`latest.json` / `REPORT.md` from the same origin and render your own tables.
GitHub READMEs strip iframes, so link instead of embedding there.

## Notes on specific runners

- **Deno compile** runners pass `--no-npm` so the harness's own `node_modules`
  toolchains are not embedded. Check with
  `DENO_COMPILE_INTEGRATION=1 node --test harness/deno-compile.test.mjs`.
- **Bun AOT** is the pinned canary artifact from
  [Bun PR #45631](https://github.com/oven-sh/bun/pull/45631) (see
  [`scripts/bun-aot.json`](scripts/bun-aot.json)); AOT is not in stable Bun yet.
  It compiles unchanged TypeScript with `bun compile --trim`. Type errors stop
  the build, and type mismatches fall back to a slow path.
- **tsn** compiles the canonical source unchanged with
  `tsn build --no-cache --release` (telemetry off). The first build on a fresh
  machine also populates tsn's runtime cache, which is included in its build
  time on CI shards.
- **geatsc** bundles its Gea plugin and node-compat dependency, so plain
  TypeScript needs no separately pinned GeaStack packages. Its C++ is linked
  with `-std=c++20 -O2 -ffp-contract=off`.
- **jz-native** supports only the numeric `00-noop` and `10-fib` fixtures for
  now; other benches report as unsupported, not as passing.
- **Wasm runners** time the whole host process, host included, and report
  module and host sizes separately. AssemblyScript uses a restricted
  adaptation for `10-fib.ts` only, recorded as `adapted` in the results;
  adapted passes do not count as direct TypeScript coverage.
- **clever-wasm hosts** (`js2wasm-clever`, `assemblyscript-clever`) run the
  same artifacts as the Wasmtime runners, measured as the `clever-wasm run`
  process. The pinned build comes from `scripts/setup-clever-wasm.sh` and is
  verified by provenance record, never by falling back to Wasmtime or PATH.
  AssemblyScript modules run under its JIT; js2wasm WasmGC modules run in
  its interpreter, so those timings measure interpreter execution.
- Set `PERRY_BIN=/path/to/perry` to benchmark a local Perry build.

## Benchmarks

Programs in erasable TypeScript, deterministic, each ending in a `RESULT
<value>` line checked against Node. Sized for roughly 0.3–1.7 s under Node.

| # | bench | what it stresses |
|---|---|---|
| 00 | `noop` | runtime startup only |
| 01 | `hello` | startup plus string interpolation |
| 10 | `fib` | recursion, function call cost |
| 11 | `loop-sum` | tight arithmetic loop |
| 12 | `mandelbrot` | dense floating point, no allocation |
| 13 | `nbody` | float math over `Float64Array` |
| 14 | `spectral-norm` | float math, dense array access |
| 15 | `crc32` | integer bitwise ops, 8 MB `Uint8Array` |
| 20 | `sieve` | linear memory, 100 MB `Uint8Array` |
| 21 | `matmul` | 1024³, cache bound |
| 22 | `array-sort` | `sort` with a comparator, 6M elements |
| 23 | `binary-trees` | heavy object allocation, GC pressure |
| 24 | `map-set` | `Map`/`Set` with string and numeric keys |
| 30 | `string-build` | concat, `join`, `split`, `toUpperCase` |
| 31 | `json` | `JSON.parse` and `JSON.stringify` round trips |
| 32 | `regex` | regex engine with capture groups |
| 40 | `classes` | inheritance, virtual dispatch |
| 41 | `closures` | higher-order functions, `map`/`filter`/`reduce` |
| 42 | `async` | `async`/`await`, `Promise.all`, microtasks |
| 43 | `generators` | generators, `for..of`, iterator chaining |
| 50 | `fs-io` | `node:fs` |
| 51 | `pipeline` | application shaped: objects, `Map`, aggregation, sort |

## Methodology

- **Time** is `hrtime` around `spawn`, with measured spawn overhead reported.
- **Memory** is peak RSS (GNU `time` on Linux, BSD `time -l` on macOS),
  normalized to KiB, plus a watchdog over the whole process tree.
- **Correctness** compares each runner's `RESULT` line against Node's.
- **Warmup** warms the page cache only; every run is a fresh process.
- **CI sharding** runs one job per bench, so runners in a row share a machine.
  Compare within a row, not between rows.
- **Anti-folding**: `fib`, `crc32`, `string-build`, `classes`, and `closures`
  vary their input per iteration so AOT compilers cannot fold the loop away.
- Every run is capped by timeout and an RSS watchdog (default 4096 MB); a
  killed job still leaves a usable result shard.

Not measured: HTTP throughput, I/O-load startup, container image size, energy.

## Layout

```
benches/                benchmark programs
harness/runners.mjs     how each runner compiles and executes
harness/exec.mjs        timing and RSS measurement
harness/run.mjs         orchestration, writes the result JSON
harness/merge.mjs       merges CI shards into one result file
harness/report.mjs      result JSON -> REPORT.md + site/
scripts/setup.sh        toolchain setup, see Usage
scripts/setup-clever-wasm.sh  builds and verifies the pinned clever-wasm host
```

## License

MIT
