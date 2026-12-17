import { existsSync } from "node:fs";
import path from "node:path";
import { WASMTIME, makeWasmtimeCommand, wasmtimeBytes, wasmtimeVersion } from "./wasm-toolchain.mjs";
import { CLEVER_WASM, CLEVER_WASM_HOST_KIND, cleverWasmBytes, cleverWasmVersion, makeCleverWasmCommand } from "./clever-wasm-toolchain.mjs";
import { BUN_AOT, verifyBunAotToolchain } from "./bun-aot-toolchain.mjs";
import { TSN_BIN, verifyTsnToolchain } from "./tsn-toolchain.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..");
const BIN = (n) => path.join(ROOT, "node_modules", ".bin", n);
const PORFFOR = path.join(ROOT, "vendor", "porffor", "runtime", "index.js");
// Upstream's runtime entry uses text import attributes, which Node only
// accepts behind --experimental-import-text (see its shebang).
const PORFFOR_NODE = ["node", "--experimental-import-text", "--disable-warning=ExperimentalWarning"];
const SHERMES = path.join(ROOT, "vendor", "hermes", "build", "bin", "shermes");
const PERRY = process.env.PERRY_BIN || BIN("perry");
const CXX = process.env.CXX || "c++";
const VENDOR_QJS = path.join(ROOT, "vendor", "quickjs", "build", "qjs");

function resolveQjs() {
  if (existsSync(VENDOR_QJS)) return VENDOR_QJS;
  for (const p of (process.env.PATH || "").split(path.delimiter)) {
    const candidate = path.join(p, "qjs");
    if (existsSync(candidate)) return candidate;
  }
  return VENDOR_QJS;
}

const QJS = resolveQjs();

// mode "interpreted": cmd(file) -> argv
// mode "compiled":    compile(file, out) -> argv
// source "stripped-js": feed the runner the same program with type annotations removed
export const RUNNERS = {
  node: {
    label: "Node.js",
    tier: "core",
    mode: "interpreted",
    version: ["node", "--version"],
    cmd: (file) => ["node", file],
  },

  bun: {
    label: "Bun",
    tier: "core",
    mode: "interpreted",
    version: ["bun", "--version"],
    cmd: (file) => ["bun", "run", file],
  },

  scriptc: {
    label: "scriptc",
    tier: "core",
    mode: "compiled",
    version: [BIN("scriptc"), "--version"],
    compile: (file, out) => [BIN("scriptc"), "build", file, "-o", out, "--no-keep-llvm"],
  },

  geatsc: {
    label: "geatsc + C++20",
    tier: "core",
    mode: "compiled",
    requires: path.join(ROOT, "node_modules", "@geastack", "compiler", "dist", "cli.js"),
    version: [process.execPath, path.join(ROOT, "harness", "geatsc-version.mjs")],
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "geatsc-build.mjs"), file, out],
  },

  porffor: {
    label: "Porffor",
    tier: "core",
    mode: "compiled",
    requires: PORFFOR,
    version: [...PORFFOR_NODE, PORFFOR, "--version"],
    compile: (file, out) => [...PORFFOR_NODE, PORFFOR, "native", "--module", "-t", file, "-o", out],
  },

  perry: {
    label: "Perry",
    tier: "core",
    mode: "compiled",
    version: [PERRY, "--version"],
    compile: (file, out) => [PERRY, "compile", file, "-o", out],
  },

  js2wasm: {
    label: "js2wasm → WasmGC/WASI + Wasmtime",
    tier: "extra",
    mode: "compiled",
    artifactKind: "wasm",
    artifactExtension: ".wasm",
    unsupportedBuildMarker: "UNSUPPORTED:",
    requires: BIN("js2wasm"),
    sourcePolicy: "original",
    version: [process.execPath, path.join(ROOT, "harness", "wasm-version.mjs"), "js2wasm"],
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "js2wasm-build.mjs"), file, out],
    runArtifact: (file) => makeWasmtimeCommand(file, "js2wasm"),
    hostBytes: wasmtimeBytes,
    hostExecutable: WASMTIME,
  },

  assemblyscript: {
    label: "AssemblyScript → WASI + Wasmtime",
    tier: "extra",
    mode: "compiled",
    artifactKind: "wasm",
    artifactExtension: ".wasm",
    unsupportedBuildMarker: "UNSUPPORTED:",
    requires: path.join(ROOT, "node_modules", "assemblyscript", "package.json"),
    sourcePolicy: "original-or-restricted-adaptation",
    version: [process.execPath, path.join(ROOT, "harness", "wasm-version.mjs"), "assemblyscript"],
    supports: (bench) => bench.endsWith(".ts") ? null : "AssemblyScript runner accepts the canonical TypeScript fixtures only",
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "assemblyscript-build.mjs"), file, out],
    runArtifact: (file) => makeWasmtimeCommand(file, "assemblyscript"),
    hostBytes: wasmtimeBytes,
    hostExecutable: WASMTIME,
  },

  "js2wasm-clever": {
    label: "js2wasm → WasmGC/WASI + clever-wasm",
    tier: "extra",
    mode: "compiled",
    artifactKind: "wasm",
    artifactExtension: ".wasm",
    unsupportedBuildMarker: "UNSUPPORTED:",
    requires: BIN("js2wasm"),
    sourcePolicy: "original",
    version: [process.execPath, path.join(ROOT, "harness", "wasm-version.mjs"), "js2wasm-clever"],
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "js2wasm-build.mjs"), file, out, "clever-wasm"],
    runArtifact: (file) => makeCleverWasmCommand(file),
    hostBytes: cleverWasmBytes,
    hostExecutable: CLEVER_WASM,
    hostKind: CLEVER_WASM_HOST_KIND,
  },

  "assemblyscript-clever": {
    label: "AssemblyScript → WASI + clever-wasm",
    tier: "extra",
    mode: "compiled",
    artifactKind: "wasm",
    artifactExtension: ".wasm",
    unsupportedBuildMarker: "UNSUPPORTED:",
    requires: path.join(ROOT, "node_modules", "assemblyscript", "package.json"),
    sourcePolicy: "original-or-restricted-adaptation",
    version: [process.execPath, path.join(ROOT, "harness", "wasm-version.mjs"), "assemblyscript-clever"],
    supports: (bench) => bench.endsWith(".ts") ? null : "AssemblyScript runner accepts the canonical TypeScript fixtures only",
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "assemblyscript-build.mjs"), file, out, "clever-wasm"],
    runArtifact: (file) => makeCleverWasmCommand(file),
    hostBytes: cleverWasmBytes,
    hostExecutable: CLEVER_WASM,
    hostKind: CLEVER_WASM_HOST_KIND,
  },

  "jz-native": {
    label: "jz → wasm2c → clang -O3",
    tier: "extra",
    mode: "compiled",
    requires: path.join(ROOT, "vendor", "jz", "index.js"),
    version: [process.execPath, path.join(ROOT, "harness", "jz-native-version.mjs")],
    supports: (bench) => ["00-noop.ts", "10-fib.ts"].includes(bench)
      ? null
      : "requires a validated single numeric RESULT output and no JS-host imports; this fixture is not yet supported",
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "jz-native-build.mjs"), file, out],
  },

  // Same program with the (runtime-irrelevant) type annotations removed, to show
  // what Porffor's TypeScript front end is worth.
  "porffor-js": {
    label: "Porffor, types stripped",
    tier: "extra",
    mode: "compiled",
    source: "stripped-js",
    requires: PORFFOR,
    version: [...PORFFOR_NODE, PORFFOR, "--version"],
    compile: (file, out) => [...PORFFOR_NODE, PORFFOR, "native", "--module", file, "-o", out],
  },

  shermes: {
    label: "Static Hermes",
    tier: "extra",
    mode: "compiled",
    source: "stripped-js",
    requires: SHERMES,
    version: [SHERMES, "-version"],
    compile: (file, out) => [SHERMES, "-O", file, "-o", out],
  },

  "quickjs-ng": {
    label: "QuickJS-ng",
    tier: "extra",
    mode: "compiled",
    source: "stripped-js",
    requires: QJS,
    version: [QJS, "-v"],
    compile: (file, out) => [QJS, "-c", file, "-o", out],
  },

  "bun-compile": {
    label: "bun build --compile",
    tier: "extra",
    mode: "compiled",
    version: ["bun", "--version"],
    compile: (file, out) => ["bun", "build", "--compile", "--outfile", out, file],
  },

  "bun-aot": {
    label: "Bun AOT (experimental PR #45631)",
    tier: "extra",
    mode: "compiled",
    experimental: true,
    sourcePolicy: "original",
    semanticNotes: [
      "Type errors stop the build",
      "Values that do not match their declared type fall back to a slow path",
      "Built-in objects can be extended, but existing members cannot be replaced",
    ],
    requires: BUN_AOT,
    version: [BUN_AOT, "--version"],
    compilerProvenance: verifyBunAotToolchain,
    compile: (file, out) => [BUN_AOT, "compile", "--trim", "--outfile", out, file],
  },

  tsn: {
    label: "tsn",
    tier: "extra",
    mode: "compiled",
    sourcePolicy: "original",
    requires: TSN_BIN,
    version: [TSN_BIN, "--version"],
    compilerProvenance: verifyTsnToolchain,
    compile: (file, out) => [process.execPath, path.join(ROOT, "harness", "tsn-build.mjs"), file, out],
  },

  "deno-compile": {
    label: "deno compile",
    tier: "extra",
    mode: "compiled",
    version: ["deno", "--version"],
    // Fixtures use built-ins only. Do not embed the harness's npm toolchains.
    compile: (file, out) => ["deno", "compile", "-A", "--no-check", "--no-npm", "-o", out, file],
  },

  "deno-compile-quickjs": {
    label: "deno compile --engine quickjs",
    tier: "extra",
    mode: "compiled",
    version: ["deno", "--version"],
    compile: (file, out) => ["deno", "compile", "-A", "--no-check", "--no-npm", "--engine", "quickjs", "-o", out, file],
  },

  deno: {
    label: "Deno",
    tier: "extra",
    mode: "interpreted",
    version: ["deno", "--version"],
    cmd: (file) => ["deno", "run", "-A", "--no-check", file],
  },
};

export const CORE = Object.keys(RUNNERS).filter((k) => RUNNERS[k].tier === "core");

function commandExists(command) {
  const names = process.platform === "win32" && !path.extname(command)
    ? [command, ...(process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";").map((ext) => `${command}${ext}`)]
    : [command];
  if (command.includes(path.sep)) return names.some(existsSync);
  return (process.env.PATH || "").split(path.delimiter).some((dir) => names.some((name) => existsSync(path.join(dir, name))));
}

export function missingDependency(name) {
  const r = RUNNERS[name];
  if (name === "bun-aot") {
    try { verifyBunAotToolchain(); } catch (error) { return `unverified experimental Bun AOT: ${error.message} (run scripts/setup-bun-aot.sh)`; }
  }
  if (name === "tsn") {
    try { verifyTsnToolchain(); } catch (error) { return `unverified tsn toolchain: ${error.message} (run scripts/setup-tsn.sh)`; }
  }
  if (r.requires && !existsSync(r.requires)) return r.requires;
  if (name === "geatsc" && !commandExists(CXX)) return `${CXX} (C++20 compiler; set CXX)`;
  if (["js2wasm", "assemblyscript", "js2wasm-clever", "assemblyscript-clever"].includes(name)) {
    const base = name.replace(/-clever$/, "");
    if (process.platform !== "linux" || process.arch !== "x64") return "pinned Wasm host bundles are available only for Linux x86_64";
    if (name.endsWith("-clever")) {
      if (!existsSync(CLEVER_WASM)) return `${CLEVER_WASM} (run scripts/setup-clever-wasm.sh)`;
      try { cleverWasmVersion(); } catch (error) { return `unverified pinned clever-wasm: ${error.message}`; }
    } else {
      if (!existsSync(WASMTIME)) return `${WASMTIME} (run scripts/setup-wasm.sh)`;
      try { wasmtimeVersion(); } catch (error) { return `unverified pinned Wasmtime: ${error.message}`; }
    }
    if (base === "js2wasm" && !existsSync(BIN("wasm-opt"))) return `${BIN("wasm-opt")} (pinned Binaryen required for -O3)`;
    if (base === "assemblyscript" && !existsSync(path.join(ROOT, "node_modules", "@assemblyscript", "wasi-shim", "assembly"))) {
      return "@assemblyscript/wasi-shim (run npm ci)";
    }
  }
  if (name === "jz-native") {
    const wasm2c = path.join(ROOT, "vendor", "wabt", "build", "wasm2c");
    if (!existsSync(wasm2c)) return `${wasm2c} (run scripts/setup-jz-native.sh)`;
    if (!commandExists("clang")) return "clang (required by jz-native)";
  }
  return null;
}
