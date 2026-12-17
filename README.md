# js-compiled

Benchmarks JavaScript/TypeScript runtimes and ahead-of-time compilers across five
axes: **execution time**, **peak memory**, **artifact size**, **compile time**, and
**coverage** — how much real JS/TS each compiler actually accepts. Compilers may
target native executables or Wasm modules; measurements include the host needed
to execute each artifact.

Results are produced entirely by GitHub Actions and published to GitHub Pages.

## Candidates

| runner | kind | what it is |
|---|---|---|
| `node` | executes directly | Node.js (V8, JIT), runs `.ts` via type stripping |
| `bun` | executes directly | Bun (JavaScriptCore, JIT) |
| `scriptc` | **compiles** | [vercel-labs/scriptc](https://github.com/vercel-labs/scriptc), TS → IR → LLVM → native, no JS engine |
| `geatsc` | **compiles** | [geastack/compiler](https://github.com/geastack/compiler), TypeScript → C++ → native with a C++20 toolchain, no JS engine |
| `porffor` | **compiles** | [CanadaHonk/porffor](https://github.com/CanadaHonk/porffor) — AOT JS/TS → C → native |
| `perry` | **compiles** | [PerryTS/perry](https://github.com/PerryTS/perry) — TypeScript → native |

Extras, enabled with `--runners=all`:

| runner | what it is |
|---|---|
| `porffor-js` | Porffor fed the same program with type annotations stripped |
| `shermes` | [facebook/hermes](https://github.com/facebook/hermes) (`static_h` branch) — AOT JS/TS → Hermes IR → C → native |
| `quickjs-ng` | [quickjs-ng/quickjs](https://github.com/quickjs-ng/quickjs) — compiles JS to standalone executable bundling bytecode and engine |
| `bun-aot` | [oven-sh/bun](https://github.com/oven-sh/bun) [Ahead-of-time compilation](https://bun.com/docs/compiler/aot), `bun compile --trim`; machine code with a trimmed runtime |
| `bun-compile` | `bun build --compile` — bundles the code **with the engine** |
| `deno-compile` | `deno compile` (V8) — same idea |
| `deno-compile-quickjs` | `deno compile --engine quickjs` — smaller, experimental engine |
| `deno` | Deno executing directly |
| `jz-native` | [jz](https://jz.js.org/) → WebAssembly → WABT `wasm2c` → `clang -O3`, standalone native executable; source revisions pinned in `scripts/setup-jz-native.sh` |
| `js2wasm` | [loopdive/js2](https://github.com/loopdive/js2) → WasmGC/WASI, executed by pinned Wasmtime |
| `assemblyscript` | AssemblyScript → Wasm/WASI with its incremental runtime and WASI shim, executed by pinned Wasmtime |
| `js2wasm-clever` | Same js2wasm WasmGC/WASI modules, executed by pinned clever-wasm |
| `assemblyscript-clever` | Same AssemblyScript Wasm/WASI modules, executed by pinned clever-wasm |

`bun-compile` and `deno-compile` (including `deno-compile-quickjs`) produce "a binary", but they are not AOT
compilers: they embed the whole runtime. They are here to anchor the binary-size
column against the real AOT output.

Both Deno compile runners pass `--no-npm`: the canonical fixtures use built-ins,
including `node:fs`, and do not import npm packages. This prevents Deno from
embedding the harness's unrelated `node_modules` compiler toolchains in every
executable. With Deno 2.9.9 installed, run
`DENO_COMPILE_INTEGRATION=1 node --test harness/deno-compile.test.mjs` to check
dependency isolation and standalone `node:fs` output for both engines.

Porffor, Static Hermes, and QuickJS-ng are vendored from git. Local setup and the benchmark workflow
both use the Porffor commit pinned in [`scripts/setup.sh`](scripts/setup.sh).
Hermes uses an immutable commit from `static_h`, and QuickJS-ng uses an immutable
commit from `master`; local setup and CI share those pins. Exact toolchain commits
are recorded in every result file.

## Usage

```sh
npm ci
./scripts/setup.sh                 # vendors native tools, pinned jz/WABT, Wasmtime, and clever-wasm
./scripts/setup-clever-wasm.sh     # rebuilds the pinned clever-wasm host alone, Linux x86_64/arm64

./scripts/setup-bun-aot.sh         # optional experimental Bun AOT, Linux x86_64

node harness/run.mjs --list        # benches and runners
node harness/run.mjs               # the core candidates, 5 runs each
node harness/run.mjs --runners=all
node harness/run.mjs --benches=10-fib --runs=10
node harness/run.mjs --quick       # 1 run, no warmup
node harness/run.mjs --runners=node,perry --quick  # test the pinned Perry release

node harness/report.mjs            # results/latest.json -> REPORT.md + site/index.html + site/embed.html
```

The HTML report shows compact version and hash labels. Expand their disclosure
controls (click, or focus and press Enter) to read full provenance. Wide metric
tables scroll within their sections rather than widening the page. Full toolchain
commit metadata remains available in the result JSON and generated Markdown.

## Embedding in other websites

Hosted results live only at https://jlucaso1.github.io/js-compiled/ on GitHub Pages.
Other websites can reuse them in three ways.

Embed a compact copy of the report in an iframe. The embed page has smaller
padding and links back to the full report.

```html
<iframe src="https://jlucaso1.github.io/js-compiled/embed.html" title="JavaScript/TypeScript compiler benchmark results" width="100%" height="720" loading="lazy" style="border:0"></iframe>
```

Scope the embed with query parameters. Names are comma separated.

- `bench=10-fib` shows only the named benches. Use the file names in `benches/`
  without the `.ts` ending.
- `metric=time,memory` shows only those metric sections. Keys are `time`,
  `memory`, `binary`, `module`, `host` and `build`. The run info stays visible.
- `runner=node,perry` shows only those runner columns.

For example, `https://jlucaso1.github.io/js-compiled/embed.html?bench=10-fib&metric=time&runner=node,perry`
shows execution time for one bench with two runners.

Sections also have ids for deep links, such as `#coverage` and `#metric-time`,
on both pages.

Read the data files directly if a site renders its own tables.

- `https://jlucaso1.github.io/js-compiled/latest.json` holds the merged result JSON.
- `https://jlucaso1.github.io/js-compiled/REPORT.md` holds the same results as
  Markdown tables.

GitHub Pages sends `Access-Control-Allow-Origin: *` for these files, so browser
code on other origins can fetch the JSON. The publish workflow in
[`.github/workflows/benchmark.yml`](.github/workflows/benchmark.yml) regenerates
all files from the CI shards and replaces them on each run on `main`.

GitHub READMEs strip iframes. Link to the full report or the embed page instead,
and link to `latest.json` when a reader needs the raw numbers.

Keep a link to the full report next to reused numbers. Readers can check the
machine, dates and method there.

Requires Node 24+, `clang` (scriptc executable linking, Perry, Static Hermes, jz-native), a C++20 compiler (`c++` by default; set `CXX` to another compiler executable for geatsc), `cc` (Porffor, QuickJS-ng), `cmake`, `ninja`, ICU development headers and Python 3 (Static Hermes), and GNU `time` on Linux (peak RSS). jz-native also builds pinned WABT `wasm2c` sources. The Wasm compiler, WASI shim, TypeScript, and separate Binaryen versions and integrity hashes are pinned in [`package-lock.json`](package-lock.json). [`scripts/setup-wasm.sh`](scripts/setup-wasm.sh) pins the Wasmtime release and verifies its archive SHA-256 before installation. [`scripts/setup-clever-wasm.sh`](scripts/setup-clever-wasm.sh) pins clever-wasm v0.1.0-preview at commit `122b0c96aeae5a098e7aeca711dace00da6bfc17` and CleverLang 0.3.0 by archive SHA-256, builds the CLI from source with clang, and records the built binary SHA-256 in `vendor/clever-wasm/provenance.json`. The harness verifies that record before executing the host and never falls back to Wasmtime or a PATH binary. npm package version/integrity and the upstream git revision are distinct provenance; no upstream commit is inferred from the npm package. Wasmtime setup, clever-wasm setup from `setup.sh`, and Wasm runner execution currently require Linux x86_64. The clever-wasm setup script alone also builds on Linux arm64. The Node/Perry comparison also runs on macOS using BSD `time -l` and a `ps` process-tree watchdog. Run `npm test` to check watchdog behavior.

Perry, scriptc, and geatsc use exact releases in `package-lock.json`. Geatsc
bundles its Gea plugin and its node-compat dependency, so compiling plain
TypeScript needs no separately pinned GeaStack packages. scriptc
ships a native compiler and bundled LLVM/runtime; C emission is no longer available. Geatsc's generated C++ is linked with `c++ -std=c++20 -O2 -ffp-contract=off` to preserve JavaScript's separate floating-point operation rounding; result metadata records both the geatsc and C++ compiler versions. Set `CXX` to select a different GCC- or Clang-compatible C++ compiler executable.

The initial `jz-native` adapter supports the numeric `00-noop` and `10-fib` fixtures. Other benchmarks are explicitly reported as unsupported until their output bridge and host imports are validated; unsupported rows are not counted as passing. Its focused native smoke test builds standalone binaries and checks their `RESULT` values against Node in hosted CI.

`js2wasm` compiles the canonical fixture directly for WASI and runs the module in Wasmtime with WasmGC features enabled. AssemblyScript compiles `10-fib.ts` through a restricted AST-generated output adaptation, guarded by a numeric type check and a runtime safe-integer assertion. The adaptation accepts a leading U+FEFF BOM and preserves it, Unicode text, and LF/CRLF line endings outside the replaced final output statement. It attempts all other `.ts` fixtures directly. The canonical files in `benches/` are never rewritten. Successful Wasm builds record whether their input was `original` or `adapted`, with source hashes and, for adapted input, generated hashes and adapter rules. Unavailable runners record no input provenance; build failures retain the original source hash, and rejected adaptations are labeled separately. Unsupported adaptation is a distinct status, not a passing compile.

Wasm timing and RSS cover the actual host process for each runner, including cold module validation and host compilation. A `.wasm` file is not a self-contained ELF executable: reports show the module and pinned host sizes separately, and do not treat module size as the whole runtime distribution. Reports separate original and adapted passing coverage; adapted results do not count as direct TypeScript coverage.

The clever-wasm runners execute the same artifacts as the Wasmtime runners. Timing and RSS measure the `clever-wasm run` process. The clever-wasm CLI does not accept Wasmtime `-W` or `-C` flags and has no `--version` output, so the harness passes no feature or cache flags and verifies the pinned build through its provenance record and `--help` arch line. Verification on Linux arm64 showed AssemblyScript modules running under the clever-wasm JIT with the correct `RESULT` values. The js2wasm WasmGC modules also produced the correct results, but the JIT declined them and the CLI ran them in its interpreter. Their timings therefore measure interpreter execution, not JIT compilation. Hosted CI runs the same three smoke fixtures on Linux x86_64 for both clever-wasm runners.

Hosted CI runs [`harness/wasm-deployment-smoke.mjs`](harness/wasm-deployment-smoke.mjs) to compare copied modules' stdout and exit status with Node in an isolated filesystem. It also checks that build-tree module paths are inaccessible. Deployment requires the pinned Wasmtime executable and its OS libraries, but no JS/TS sources, compiler, `node_modules`, or build-tree loader.

When reusing `vendor/jz` or `vendor/wabt`, setup rejects staged or unstaged tracked changes before fetching or checking out that repository. Preserve any local edits elsewhere and restore the tracked files before retrying. Untracked build files are allowed.

For a local Perry compiler or an older installation, set `PERRY_BIN` to its absolute executable path; the harness records its reported version. For example:

```bash
PERRY_BIN=/absolute/path/to/perry node harness/run.mjs --runners=node,perry --quick
```

### Experimental Bun AOT

`bun-aot` is an extra candidate, separate from stable `bun` and `bun-compile`.
Setup uses `bunx bun-pr@1.0.42` with the exact merge commit of PR #45631 in
[`scripts/bun-aot.json`](scripts/bun-aot.json), then checks the downloaded binary's
SHA-256 before executing it. It requires stable Bun's `bunx` and Linux x86_64.
The harness rejects missing or changed provenance instead of falling back to
stable Bun. CI installs the same binary for every benchmark shard.

The pinned artifact is `8d5672c5529049f1a9a3453d07e6cd6a1564abc7`, the merge
commit of [Bun PR #45631](https://github.com/oven-sh/bun/pull/45631), from
[Bun's Buildkite build 134067](https://buildkite.com/bun/bun/builds/134067), reporting
`1.4.4-canary.1+8d5672c55`. The PR merged on October 27, 2026, but ahead-of-time
compilation is not yet in a stable Bun release (stable 1.4.5 has no `bun compile`
command), so this canary artifact stays pinned separately from stable Bun.
Reproduction fails closed if the pinned artifact expires.

The candidate compiles unchanged canonical TypeScript with `bun compile --trim`.
Type errors stop the build, a value that does not match its declared type falls
back to a slower path, built-in objects can be extended but their existing
members cannot be replaced, and dynamic code may still use the interpreter.
`--trim` removes the Bun APIs the program never calls; it does not make the
executable runtime-free. These semantics differ from the stable JIT candidates,
so output parity and failed builds remain part of the comparison. Results record
the compiler commit, binary checksum, source hash, and compile command. No
upstream performance numbers are used as suite results.

## Benchmarks

`benches/` holds programs in erasable TypeScript — annotations only, no `enum`,
`namespace` or parameter properties — deterministic (seeded PRNG, no `Date` or
`Math.random`), each ending in a `RESULT <value>` line the harness compares
against Node's output to verify correctness.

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

Workloads are sized to roughly 0.3–1.7 s under Node — high enough that startup
does not dominate, low enough for a JIT-less AOT binary to finish.

## Methodology

- **Time** is `hrtime` around `spawn`, with no wrapper: GNU `time` resolves to
  10 ms, useless for a binary that runs in 1 ms. The harness measures and reports
  its own spawn overhead (`/bin/true`) so it can be discounted on startup benches.
- **Memory** is peak RSS from separate runs under `/usr/bin/time -f %M` on Linux
  or `/usr/bin/time -l` on macOS, normalized to KiB in result JSON. The watchdog
  separately monitors the sum of RSS across the workload's process tree.
- **Correctness** compares each runner's `RESULT` line against Node's. A fast
  runner that answers wrong is reported as a mismatch, not as a win.
- **Warmup** warms the page cache, not the JIT — every run is a fresh process, so
  V8/JSC pay their warmup on each one. That is deliberate: it is exactly the gap
  an AOT binary exploits on short-lived workloads and CLIs.
- **CI sharding**: one job per bench, so all runners in a row are measured on the
  same machine under the same load. Across benches the hardware may differ, so
  compare runners within a row, not numbers between rows.
- **Anti-folding**: `fib`, `crc32`, `string-build`, `classes` and `closures` vary
  their input per iteration. Without that, an AOT compiler folds a pure repeated
  computation into a single call while V8 executes all of them, and the benchmark
  measures optimizer luck instead of the workload.
- Every bench is single-threaded. Runner commands are defined in
  [`harness/runners.mjs`](harness/runners.mjs), with geatsc's C++ build flags
  defined in [`harness/geatsc-build.mjs`](harness/geatsc-build.mjs).

### Not measured

HTTP throughput, startup under I/O load, container image size, energy use.

### Known toolchain issues

- A runner that exhausts memory used to take the whole CI agent down with it, so
  every run is capped by an RSS watchdog (`--mem-limit-mb`, 4096 by default) and
  reported as `out-of-memory`. The harness also raises its own `oom_score_adj`
  (children inherit it) and writes the result file after every pair, so a killed
  job still leaves a usable shard. Timeout and memory limits kill the entire
  process group, including children of compiler and memory-measurement wrappers.
  Limits apply to builds, correctness checks, warmups, timing, and RSS runs;
  failures retain their phase and reason in the result JSON.

## Layout

```
benches/              benchmark programs
harness/runners.mjs               how each runner compiles and executes
harness/exec.mjs                  timing and RSS measurement
harness/run.mjs                   orchestration, writes the result JSON
harness/assemblyscript-source.mjs restricted AST-based output adaptation
harness/merge.mjs                 merges compatible CI shards into one result file
harness/report.mjs                result JSON -> REPORT.md + site/index.html + site/embed.html
scripts/setup.sh                  toolchain setup, see Usage
scripts/setup-wasm.sh             checksum-verifies the pinned Wasmtime host
scripts/setup-clever-wasm.sh      builds and verifies the pinned clever-wasm host
```

## License

MIT
