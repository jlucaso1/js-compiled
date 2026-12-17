import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  CLEVER_WASM,
  CLEVER_WASM_COMMIT,
  CLEVER_WASM_CPU_FLAGS,
  CLEVER_WASM_HOST_KIND,
  CLEVER_WASM_VERSION,
  CLEVERLANG_ARCHIVE_SHA256,
  CLEVERLANG_VERSION,
  cleverWasmBytes,
  cleverWasmToolchainMetadata,
  makeCleverWasmCommand,
  verifyCleverWasmToolchain,
} from "./clever-wasm-toolchain.mjs";
import { CORE, ROOT, RUNNERS } from "./runners.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const supported = process.platform === "linux" && ["x64", "arm64"].includes(process.arch);
const archName = process.arch === "x64" ? "x86_64" : "arm64";

function fakeHost(dir) {
  mkdirSync(path.join(dir, "vendor/clever-wasm"), { recursive: true });
  const calls = path.join(dir, "calls.jsonl");
  const binary = path.join(dir, "vendor/clever-wasm/clever-wasm");
  writeFileSync(binary, `#!${process.execPath}
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + "\\n");
if (args[0] === "--help") { console.log("clever-wasm (${archName}) - run WebAssembly modules"); process.exit(0); }
if (args[0] === "run") { console.log("RESULT 7"); process.exit(0); }
process.exit(2);
`, { mode: 0o755 });
  const provenance = {
    cleverWasmVersion: CLEVER_WASM_VERSION,
    cleverWasmCommit: CLEVER_WASM_COMMIT,
    cleverlangVersion: CLEVERLANG_VERSION,
    cleverlangArchiveSha256: CLEVERLANG_ARCHIVE_SHA256[process.arch],
    platform: "linux",
    arch: process.arch,
    cpuFlags: CLEVER_WASM_CPU_FLAGS[process.arch],
    binarySha256: sha256(readFileSync(binary)),
  };
  const writeProvenance = () => writeFileSync(path.join(dir, "vendor/clever-wasm/provenance.json"), JSON.stringify(provenance, null, 2) + "\n");
  writeProvenance();
  return { binary, calls, provenance, writeProvenance };
}

test("clever-wasm runners reuse the Wasm compilers with the clever host", () => {
  for (const name of ["js2wasm-clever", "assemblyscript-clever"]) {
    const runner = RUNNERS[name];
    assert.equal(runner.tier, "extra");
    assert.equal(runner.mode, "compiled");
    assert.equal(runner.artifactKind, "wasm");
    assert.equal(runner.artifactExtension, ".wasm");
    assert.equal(runner.hostKind, CLEVER_WASM_HOST_KIND);
    assert.equal(runner.hostExecutable, CLEVER_WASM);
    assert.equal(runner.hostBytes, cleverWasmBytes);
    assert.equal(CORE.includes(name), false);
    assert.ok(runner.label.endsWith("+ clever-wasm"));
    assert.deepEqual(runner.version.slice(1), [path.join(ROOT, "harness", "wasm-version.mjs"), name]);
    assert.deepEqual(runner.compile("in.ts", "out.wasm").slice(2), ["in.ts", "out.wasm", "clever-wasm"]);
    assert.deepEqual(runner.runArtifact("out.wasm"), [CLEVER_WASM, "run", path.resolve("out.wasm")]);
  }
  assert.match(RUNNERS["js2wasm-clever"].compile("x", "y")[1], /js2wasm-build\.mjs$/);
  assert.match(RUNNERS["assemblyscript-clever"].compile("x", "y")[1], /assemblyscript-build\.mjs$/);
  assert.equal(RUNNERS["assemblyscript-clever"].supports("fixture.js"), "AssemblyScript runner accepts the canonical TypeScript fixtures only");
  assert.equal(RUNNERS["assemblyscript-clever"].supports("fixture.ts"), null);
  assert.deepEqual(RUNNERS.js2wasm.compile("in.ts", "out.wasm").length, 4, "existing Wasmtime runners keep the two-argument build form");
});

test("clever-wasm pins are well formed and match the setup script", () => {
  assert.match(CLEVER_WASM_VERSION, /^\d+\.\d+\.\d+-preview$/);
  assert.match(CLEVER_WASM_COMMIT, /^[a-f0-9]{40}$/);
  for (const sha of Object.values(CLEVERLANG_ARCHIVE_SHA256)) assert.match(sha, /^[a-f0-9]{64}$/);
  assert.deepEqual(cleverWasmToolchainMetadata().version, CLEVER_WASM_VERSION);
  assert.equal(cleverWasmToolchainMetadata().cleverlangArchiveSha256, CLEVERLANG_ARCHIVE_SHA256[process.arch] ?? null);
  const setup = readFileSync(path.join(ROOT, "scripts", "setup-clever-wasm.sh"), "utf8");
  assert.ok(setup.includes(`COMMIT=${CLEVER_WASM_COMMIT}`));
  assert.ok(setup.includes(`CLEVERLANG_VERSION=${CLEVERLANG_VERSION}`));
  for (const sha of Object.values(CLEVERLANG_ARCHIVE_SHA256)) assert.ok(setup.includes(sha), `setup script pins compiler SHA-256 ${sha}`);
  assert.ok(setup.includes("sha256sum --check"));
  assert.ok(setup.includes("tools/build_cli.sh --emit-x86"));
});

test("clever-wasm command uses run subcommand without Wasmtime flags", () => {
  const command = makeCleverWasmCommand("artifact.wasm");
  assert.equal(command[0], CLEVER_WASM);
  assert.equal(command[1], "run");
  assert.equal(command.some((arg) => arg === "-W" || arg === "-C" || arg.startsWith("--version")), false);
});

test("clever-wasm verification accepts matching provenance and binary", { skip: !supported }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "clever-wasm-test-"));
  try {
    const { binary, provenance } = fakeHost(dir);
    const verified = verifyCleverWasmToolchain(dir);
    assert.equal(verified.binarySha256, provenance.binarySha256);
    assert.equal(verified.binaryBytes, statSync(binary).size);
    assert.equal(verified.executable, "vendor/clever-wasm/clever-wasm");
    assert.equal(verified.cleverWasmCommit, CLEVER_WASM_COMMIT);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("clever-wasm verification refuses tampered bytes before executing --help", { skip: !supported }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "clever-wasm-test-"));
  try {
    const { binary, calls } = fakeHost(dir);
    writeFileSync(binary, readFileSync(binary, "utf8") + "\n// tampered\n");
    assert.throws(() => verifyCleverWasmToolchain(dir), /SHA-256 differs.*refusing to execute/);
    assert.equal(existsSync(calls), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("clever-wasm verification refuses mismatched provenance before executing", { skip: !supported }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "clever-wasm-test-"));
  try {
    const { calls, provenance, writeProvenance } = fakeHost(dir);
    writeFileSync(path.join(dir, "vendor/clever-wasm/provenance.json"), JSON.stringify({ ...provenance, cleverWasmCommit: "0".repeat(40) }, null, 2) + "\n");
    assert.throws(() => verifyCleverWasmToolchain(dir), /cleverWasmCommit differs/);
    assert.equal(existsSync(calls), false);
    rmSync(path.join(dir, "vendor/clever-wasm/provenance.json"));
    assert.throws(() => verifyCleverWasmToolchain(dir), /provenance is missing/);
    void writeProvenance;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("harness records a clever-wasm host manifest without invoking Wasmtime", { skip: !supported }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "clever-wasm-run-"));
  try {
    mkdirSync(path.join(dir, "harness"), { recursive: true });
    mkdirSync(path.join(dir, "benches"), { recursive: true });
    const { binary } = fakeHost(dir);
    for (const file of ["run.mjs", "exec.mjs", "clever-wasm-toolchain.mjs"]) {
      copyFileSync(path.join(ROOT, "harness", file), path.join(dir, "harness", file));
    }
    writeFileSync(path.join(dir, "harness", "wasm-toolchain.mjs"), `
export const wasmToolchainMetadata = () => ({ wasmtime: { version: "51.0.1", archiveSha256: "0".repeat(64) } });
export const wasmtimeVersion = () => { throw new Error("wasmtime must not be queried for clever-wasm runners"); };
`);
    writeFileSync(path.join(dir, "benches", "test.ts"), 'console.log("RESULT 7");\n');
    writeFileSync(path.join(dir, "compiler.mjs"), `
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
const ROOT = path.resolve(import.meta.dirname);
const [, , source, out] = process.argv;
writeFileSync(out, "fake wasm module");
const host = path.join(ROOT, "vendor/clever-wasm/clever-wasm");
writeFileSync(out + ".manifest.json", JSON.stringify({
  artifactPath: path.relative(ROOT, out),
  artifactBytes: statSync(out).size,
  artifactSha256: createHash("sha256").update(readFileSync(out)).digest("hex"),
  sourceMode: "original",
  runtimeDependencies: [{ kind: "clever-wasm-host", path: "vendor/clever-wasm/clever-wasm", bytes: statSync(host).size, version: "clever-wasm ${CLEVER_WASM_VERSION} (commit ${CLEVER_WASM_COMMIT})" }],
}, null, 2) + "\\n");
`);
    writeFileSync(path.join(dir, "harness", "runners.mjs"), `
import { statSync } from "node:fs";
import path from "node:path";
import { CLEVER_WASM, CLEVER_WASM_HOST_KIND, makeCleverWasmCommand } from "./clever-wasm-toolchain.mjs";
export const ROOT = path.resolve(import.meta.dirname, "..");
export const CORE = ["node"];
export const missingDependency = () => null;
export const RUNNERS = {
  node: { mode: "interpreted", version: [process.execPath, "--version"], cmd: (file) => [process.execPath, file] },
  "assemblyscript-clever": {
    mode: "compiled", artifactKind: "wasm", artifactExtension: ".wasm", sourcePolicy: "original",
    hostKind: CLEVER_WASM_HOST_KIND, hostExecutable: CLEVER_WASM, hostBytes: () => statSync(CLEVER_WASM).size,
    version: [process.execPath, "-e", "console.log(\\"fake clever toolchain\\")"],
    compile: (file, out) => [process.execPath, path.join(ROOT, "compiler.mjs"), file, out],
    runArtifact: (file) => makeCleverWasmCommand(file),
  },
};
`);
    const output = path.join(dir, "result.json");
    const result = spawnSync(process.execPath, [
      path.join(dir, "harness", "run.mjs"),
      "--runners=node,assemblyscript-clever", "--benches=test", "--quick", "--rss-runs=0",
      "--timeout=10", "--build-timeout=10", `--out=${output}`,
    ], { cwd: dir, encoding: "utf8", timeout: 60000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const data = JSON.parse(readFileSync(output, "utf8"));
    const record = data.benches["test.ts"].runners["assemblyscript-clever"];
    assert.equal(record.status, "ok", JSON.stringify(record));
    assert.equal(record.matchesReference, true);
    assert.equal(record.hostKind, "clever-wasm-host");
    assert.equal(record.hostBytes, statSync(binary).size);
    assert.equal(record.runtimeCommand[0], binary);
    assert.equal(record.runtimeCommand[1], "run");
    assert.equal(record.runtimeCommand[2], path.join(dir, "build", "assemblyscript-clever", "test.wasm"));
    assert.match(data.meta.cleverWasmHostVersion, new RegExp(CLEVER_WASM_VERSION.replaceAll(".", "\\.")));
    assert.equal(data.meta.wasmtimeHostVersion, null);
    assert.equal(data.meta.toolchains.cleverWasm.version, CLEVER_WASM_VERSION);
    assert.equal(data.meta.toolchains.cleverWasm.commit, CLEVER_WASM_COMMIT);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
