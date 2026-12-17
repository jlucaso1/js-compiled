import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { TSN_BIN, verifyTsnToolchain } from "./tsn-toolchain.mjs";
import { CORE, ROOT, RUNNERS } from "./runners.mjs";

const supported = process.platform !== "win32";
const commit = "0123456789abcdef0123456789abcdef01234567";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function fixture(run) {
  // Node resolves symlinks in module paths (e.g. /var -> /private/var on
  // macOS), so the copied harness reports realpathed absolute paths.
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "tsn-test-")));
  try {
    for (const subdir of ["harness", "benches", "scripts", "vendor/tsn/bin", "bin"]) mkdirSync(path.join(dir, subdir), { recursive: true });
    for (const file of ["run.mjs", "exec.mjs", "runners.mjs", "wasm-toolchain.mjs", "bun-aot-toolchain.mjs", "tsn-toolchain.mjs", "tsn-build.mjs", "clever-wasm-toolchain.mjs"]) {
      copyFileSync(path.join(ROOT, "harness", file), path.join(dir, "harness", file));
    }
    copyFileSync(path.join(ROOT, "package-lock.json"), path.join(dir, "package-lock.json"));
    const source = 'const value: number = 7; console.log("RESULT " + value);\n';
    writeFileSync(path.join(dir, "benches", "test.ts"), source);
    const binary = path.join(dir, "vendor", "tsn", "bin", "tsn");
    const calls = path.join(dir, "calls.jsonl");
    writeFileSync(binary, `#!${process.execPath}
import { appendFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, telemetry: process.env.TSN_NO_TELEMETRY ?? null }) + "\\n");
if (args.includes("--version")) { console.log(process.env.FIXTURE_VERSION ?? "tsn 0.5.3"); process.exit(0); }
if (process.env.FIXTURE_BUILD_FAIL) { console.error("fixture tsn build failed"); process.exit(2); }
if (process.env.FIXTURE_NO_ARTIFACT) process.exit(0);
const out = args[args.indexOf("-o") + 1];
writeFileSync(out, ${JSON.stringify(`#!${process.execPath}\nconsole.log("RESULT " + (process.env.FIXTURE_RESULT ?? "7"));\n`)}, { mode: 0o755 });
`, { mode: 0o755 });
    const archive = {
      asset: "tsn-linux-x86_64.tar.gz",
      sha256: "a".repeat(64),
      binarySha256: sha256(readFileSync(binary)),
    };
    const pin = {
      version: "0.5.3",
      commit,
      releaseUrl: "https://github.com/typenoon/tsn/releases/tag/v0.5.3",
      archives: { [`${process.platform}/${process.arch}`]: archive },
    };
    const installed = {
      version: pin.version, commit, platform: process.platform, arch: process.arch, ...archive,
    };
    const writePin = () => writeFileSync(path.join(dir, "scripts", "tsn.json"), JSON.stringify(pin));
    const writeInstalled = () => writeFileSync(path.join(dir, "vendor", "tsn", "provenance.json"), JSON.stringify(installed));
    writePin();
    writeInstalled();
    const pathCalls = path.join(dir, "path-tsn-called");
    writeFileSync(path.join(dir, "bin", "tsn"), `#!${process.execPath}\nrequire("node:fs").writeFileSync(${JSON.stringify(pathCalls)}, "called"); process.exit(99);\n`, { mode: 0o755 });
    const bench = (env = {}) => {
      const result = spawnSync(process.execPath, [path.join(dir, "harness", "run.mjs"), "--runners=tsn", "--quick", "--rss-runs=0", "--timeout=5", "--build-timeout=5"], {
        cwd: dir, encoding: "utf8", timeout: 30000,
        env: { ...process.env, PATH: `${path.join(dir, "bin")}${path.delimiter}${process.env.PATH}`, ...env },
      });
      assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
      return JSON.parse(readFileSync(path.join(dir, "results", "latest.json"), "utf8"));
    };
    run({ dir, binary, pin, archive, installed, writeInstalled, calls, pathCalls, bench, source });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("tsn is an extra compiled runner over the original source through the build wrapper", () => {
  const runner = RUNNERS.tsn;
  assert.equal(runner.mode, "compiled");
  assert.equal(runner.tier, "extra");
  assert.equal(runner.sourcePolicy, "original");
  assert.equal(runner.source, undefined);
  assert.equal(CORE.includes("tsn"), false);
  assert.deepEqual(runner.compile("input.ts", "out"), [process.execPath, path.join(ROOT, "harness", "tsn-build.mjs"), "input.ts", "out"]);
  assert.deepEqual(runner.version, [TSN_BIN, "--version"]);
});

test("tsn verifies pinned release provenance and actual version output", { skip: !supported }, () => {
  fixture(({ dir, binary, pin, archive }) => {
    assert.deepEqual(verifyTsnToolchain(dir), {
      tag: "v0.5.3",
      version: "tsn 0.5.3",
      revision: "tsn 0.5.3",
      commit,
      releaseUrl: pin.releaseUrl,
      platform: process.platform,
      arch: process.arch,
      ...archive,
      executable: "vendor/tsn/bin/tsn",
      binaryBytes: readFileSync(binary).length,
    });
  });
});

test("tsn refuses changed bytes before executing the binary", { skip: !supported }, () => {
  fixture(({ dir, binary, calls }) => {
    writeFileSync(binary, readFileSync(binary, "utf8") + "\n// tampered\n");
    assert.throws(() => verifyTsnToolchain(dir), /SHA-256 differs.*refusing to execute/);
    assert.equal(existsSync(calls), false);
  });
});

test("tsn refuses mismatched installed provenance before executing the binary", { skip: !supported }, () => {
  fixture(({ dir, installed, writeInstalled, calls }) => {
    installed.binarySha256 = "tampered";
    writeInstalled();
    assert.throws(() => verifyTsnToolchain(dir), /provenance binarySha256 differs/);
    assert.equal(existsSync(calls), false);
  });
});

test("tsn refuses an unexpected --version before building", { skip: !supported }, () => {
  fixture(({ dir, calls }) => {
    process.env.FIXTURE_VERSION = "tsn 9.9.9";
    try {
      assert.throws(() => verifyTsnToolchain(dir), /does not match pinned release 0\.5\.3/);
    } finally {
      delete process.env.FIXTURE_VERSION;
    }
    assert.equal(readFileSync(calls, "utf8").includes('"build"'), false);
  });
});

test("tsn records exact input, wrapper compile command and full provenance", { skip: !supported }, () => {
  fixture(({ dir, bench, source, calls, pathCalls }) => {
    const data = bench();
    const record = data.benches["test.ts"].runners.tsn;
    assert.equal(record.status, "ok");
    assert.equal(record.matchesReference, true);
    assert.equal(record.version, "tsn 0.5.3");
    assert.equal(record.sourceMode, "original");
    assert.equal(record.sourcePath, "benches/test.ts");
    assert.equal(record.sourceSha256, sha256(source));
    assert.deepEqual(record.compilerProvenance, data.meta.tsn);
    assert.deepEqual(record.compileCommand, [process.execPath, path.join(dir, "harness", "tsn-build.mjs"), path.join(dir, "benches", "test.ts"), path.join(dir, "build", "tsn", "test")]);
    assert.equal(record.artifactSha256, sha256(readFileSync(path.join(dir, record.artifactPath))));
    assert.ok(record.time.median > 0);
    assert.ok(record.binBytes > 0);
    assert.ok(record.buildMs > 0);
    const entries = readFileSync(calls, "utf8").trim().split("\n").map(JSON.parse);
    const build = entries.find((entry) => entry.args[0] === "build");
    assert.deepEqual(build.args.slice(0, 4), ["build", "--no-cache", "--release", path.join(dir, "benches", "test.ts")]);
    assert.equal(build.telemetry, "1");
    assert.equal(existsSync(pathCalls), false);
  });
});

test("tsn records unavailable instead of falling back to a tsn on PATH", { skip: !supported }, () => {
  fixture(({ binary, bench, pathCalls, calls }) => {
    rmSync(binary);
    const data = bench();
    const record = data.benches["test.ts"].runners.tsn;
    assert.equal(record.status, "unavailable");
    assert.equal(record.phase, "setup");
    assert.equal(record.version, null);
    assert.equal(data.meta.tsn, null);
    assert.equal(existsSync(pathCalls), false);
    assert.equal(existsSync(calls), false);
  });
});

test("tsn build failures retain provenance and cannot run a partial executable", { skip: !supported }, () => {
  fixture(({ bench }) => {
    const record = bench({ FIXTURE_BUILD_FAIL: "1" }).benches["test.ts"].runners.tsn;
    assert.equal(record.status, "build-failed");
    assert.equal(record.phase, "build");
    assert.equal(record.exitCode, 2);
    assert.match(record.error, /fixture tsn build failed/);
    assert.equal(record.sourceMode, "original");
    assert.equal(record.compilerProvenance.commit, commit);
    assert.equal(record.output, undefined);
    assert.equal(record.time, undefined);
  });
});

test("benchmark workflow installs the pinned tsn only when tsn is selected", () => {
  const workflow = readFileSync(path.join(ROOT, ".github", "workflows", "benchmark.yml"), "utf8").replaceAll("\r\n", "\n");
  const condition = "inputs.runners == '' || inputs.runners == 'all' || contains(format(',{0},', inputs.runners), ',tsn,')";
  assert.ok(workflow.includes(`- name: Install checksum-pinned tsn compiler\n        if: ${condition}\n`), "tsn install must only run when tsn is selected");
  assert.ok(workflow.includes(`-tsn-\${{ ${condition} }}-`), "cache key must separate tsn installs");
  assert.ok(workflow.includes("'scripts/setup-tsn.sh', 'scripts/tsn.json'"), "cache key must include the tsn pin");
  assert.match(workflow, /verifyTsnToolchain\(\)/);
});
