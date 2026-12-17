#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { TSN_BIN } from "./tsn-toolchain.mjs";

const [source, output] = process.argv.slice(2);
if (!source || !output) {
  console.error("usage: tsn-build.mjs <source.ts> <output-binary>");
  process.exit(2);
}

// --release selects the C backend optimized with gcc/clang -O2, the mode
// comparable to the other AOT runners. --no-cache forces a real compile of
// the entry point instead of a cached copy. Telemetry stays off in builds.
const result = spawnSync(
  TSN_BIN,
  ["build", "--no-cache", "--release", path.resolve(source), "-o", path.resolve(output)],
  { stdio: "inherit", env: { ...process.env, TSN_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" } },
);
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
