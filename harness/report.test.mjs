import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

test("report distinguishes adapted Wasm input and excludes mismatches from every ranking", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "report-wasm-"));
  try {
    const input = path.join(dir, "input.json");
    const md = path.join(dir, "REPORT.md");
    const html = path.join(dir, "index.html");
    const wasm = (fields = {}) => ({
      mode: "compiled", artifactKind: "wasm", status: "ok", matchesReference: true,
      sourceMode: "original", sourcePath: "benches/test.ts", sourceSha256: "a".repeat(64),
      moduleBytes: 1000, hostBytes: 20000000, maxRssKb: 1000,
      time: { min: 2, max: 2, mean: 2, median: 2, stddev: 0, runs: 2 }, buildMs: 10,
      ...fields,
    });
    const data = {
      meta: {
        startedAt: "2026-01-01T00:00:00.000Z", finishedAt: "2026-01-01T00:01:00.000Z",
        cpuModel: "test cpu", cpus: 2, totalMemGb: 2, platform: "linux", arch: "x64",
        opts: { runs: 2, warmup: 1, rssRuns: 2 }, spawnOverheadMs: { median: 0.1 },
        porfforCommit: "c".repeat(40), hermesCommit: "d".repeat(40),
        quickjsCommit: "e".repeat(40), jzCommit: "f".repeat(40), wabtCommit: "1".repeat(40),
        wasmtimeHostVersion: "wasmtime 49.0.1",
        toolchains: { wasmtime: { version: "49.0.1" } },
      },
      benches: {
        "test.ts": {
          file: "test.ts", reference: { version: "node test", output: "7" },
          runners: {
            node: { mode: "interpreted", status: "ok", matchesReference: true, time: { min: 10, max: 10, mean: 10, median: 10, stddev: 0, runs: 2 }, maxRssKb: 1000, output: "7" },
            js2wasm: wasm({ matchesReference: false, output: "8", sourceSha256: undefined }),
            assemblyscript: wasm({ sourceMode: "adapted", sourcePath: "benches/test.ts", generatedPath: "build/assemblyscript/generated/test.ts", generatedSha256: "b".repeat(64), adaptation: { version: "assemblyscript-result-v1" } }),
          },
        },
      },
    };
    writeFileSync(input, JSON.stringify(data));
    const run = spawnSync(process.execPath, [path.join(ROOT, "harness", "report.mjs"), input, `--md=${md}`, `--html=${html}`], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const markdown = readFileSync(md, "utf8");
    const page = readFileSync(html, "utf8");
    for (const key of ["porfforCommit", "hermesCommit", "quickjsCommit", "jzCommit", "wabtCommit"]) {
      assert.ok(markdown.includes(data.meta[key]), `${key} retained in Markdown`);
    }
    assert.deepEqual(JSON.parse(readFileSync(input, "utf8")).meta, data.meta);
    const versions = page.split('<table class="versions">')[1].split("</table>")[0];
    assert.match(versions, /<th scope="row">porffor commit<\/th>/);
    assert.ok(versions.includes(`<summary>${"c".repeat(12)}…</summary><pre>${data.meta.porfforCommit}</pre>`));
    for (const label of ["Static Hermes", "QuickJS-ng", "jz", "WABT"]) {
      assert.ok(!versions.includes(`${label} commit`), `${label} has no extra commit row`);
    }
    assert.match(markdown, /Wasm input provenance/);
    assert.match(markdown, /adapted/);
    assert.match(markdown, /assemblyscript-result-v1/);
    assert.match(markdown, /original-input passing \(Wasm\)/);
    assert.match(markdown, /adapted-input passing \(Wasm\)/);
    assert.match(markdown, /bbbbbbbbbbbbbbbb/);
    const timing = markdown.split("## Execution time")[1].split("## Peak memory")[0];
    assert.match(timing, /\| test\s+\|[^\n]*\s-\s+\|[^\n]*2\.00/);
    const moduleSize = markdown.split("## Wasm module size")[1].split("## Wasm host executable size")[0];
    assert.match(moduleSize, /\| test\s+\|\s+-\s+\|\s+\*\*0\.001\*\*/);
    const compileTime = markdown.split("## Compile time")[1].split("## Speedup")[0];
    assert.match(compileTime, /\| bench\s+\| js2wasm\s+\| assemblyscript\s+\|/);
    assert.match(compileTime, /\| test\s+\|\s+-\s+\|\s+\*\*0\.01\*\*/);
    const compilePage = page.split("<h2>Compile time")[1].split("</section>")[0];
    assert.match(compilePage, /<th scope="col" data-runner="js2wasm">js2wasm<\/th><th scope="col" data-runner="assemblyscript">assemblyscript<\/th>/);
    assert.match(compilePage, /<td class="empty"[^>]*>&mdash;<\/td>/);
    assert.match(compilePage, /<span class="v">0\.01<\/span>/);
    const nativeSize = markdown.split("## Native executable size")[1].split("## Wasm module size")[0];
    assert.doesNotMatch(nativeSize, /js2wasm|assemblyscript/);
    assert.match(markdown, /output differs/);
    assert.match(page, /Wasm\/WASI input provenance/);
    assert.match(page, /Metric rankings include successful runs not flagged as differing from Node's RESULT, regardless of input mode/);
    assert.doesNotMatch(page, /Only Wasm runs with the matching source are eligible/);
    assert.match(page, /not a self-contained Wasm executable/);
    const embed = readFileSync(path.join(dir, "embed.html"), "utf8");
    assert.match(embed, /<body class="embed">/);
    assert.match(embed, /href="index\.html"/);
    assert.match(page, /href="REPORT\.md"/);
    for (const pageText of [page, embed]) {
      assert.match(pageText, /href="latest\.json"/);
      assert.match(pageText, /href="REPORT\.md"/);
      assert.doesNotMatch(pageText, /(?:href|src)="\//);
      assert.doesNotMatch(pageText, /jlucaso1\.github\.io/);
      assert.match(pageText, /<section id="run">/);
      assert.match(pageText, /<section id="coverage">/);
      assert.match(pageText, /<section id="metric-time" data-metric="time">/);
      assert.match(pageText, /<tr data-bench="test">/);
      assert.match(pageText, /data-runner="node"/);
      assert.match(pageText, /URLSearchParams/);
      assert.match(pageText, /body\.embed\{/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
