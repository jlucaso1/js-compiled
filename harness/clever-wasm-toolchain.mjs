import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
export const CLEVER_WASM_VERSION = "0.1.0-preview";
export const CLEVER_WASM_COMMIT = "122b0c96aeae5a098e7aeca711dace00da6bfc17";
export const CLEVERLANG_VERSION = "0.3.0";
export const CLEVERLANG_ARCHIVE_SHA256 = {
  x64: "6d893d63ff084882714215c791c977895a7525a8bdf8a16814d6be67a6e72fdf",
  arm64: "7c08d6361016fb3aacb4b63df365b3cc4985f299a29d5879ec6d82bd35332649",
};
// The cached vendor bundle must be identical on every CI runner, so the
// x64 build uses a portable baseline instead of upstream's -march=native.
export const CLEVER_WASM_CPU_FLAGS = {
  x64: "-march=x86-64-v3",
  arm64: "-mcpu=native",
};
export const CLEVER_WASM = path.join(ROOT, "vendor", "clever-wasm", "clever-wasm");
export const CLEVER_WASM_HOST_KIND = "clever-wasm-host";

const ARCH_NAMES = { x64: "x86_64", arm64: "arm64" };

export function cleverWasmToolchainMetadata() {
  return {
    version: CLEVER_WASM_VERSION,
    commit: CLEVER_WASM_COMMIT,
    cleverlangVersion: CLEVERLANG_VERSION,
    cleverlangArchiveSha256: CLEVERLANG_ARCHIVE_SHA256[process.arch] ?? null,
  };
}

export function verifyCleverWasmToolchain(root = ROOT) {
  const executable = path.join(root, "vendor", "clever-wasm", "clever-wasm");
  const archiveSha256 = CLEVERLANG_ARCHIVE_SHA256[process.arch];
  if (process.platform !== "linux" || !archiveSha256) {
    throw new Error(`pinned clever-wasm build supports Linux x86_64/arm64 only (got ${process.platform}/${process.arch})`);
  }
  const provenancePath = path.join(root, "vendor", "clever-wasm", "provenance.json");
  if (!existsSync(provenancePath)) {
    throw new Error(`pinned clever-wasm provenance is missing: ${provenancePath} (run scripts/setup-clever-wasm.sh)`);
  }
  let provenance;
  try {
    provenance = JSON.parse(readFileSync(provenancePath, "utf8"));
  } catch (error) {
    throw new Error(`cannot read pinned clever-wasm provenance ${provenancePath}: ${error.message}`);
  }
  const expected = {
    cleverWasmVersion: CLEVER_WASM_VERSION,
    cleverWasmCommit: CLEVER_WASM_COMMIT,
    cleverlangVersion: CLEVERLANG_VERSION,
    cleverlangArchiveSha256: archiveSha256,
    platform: "linux",
    arch: process.arch,
    cpuFlags: CLEVER_WASM_CPU_FLAGS[process.arch],
  };
  for (const [key, value] of Object.entries(expected)) {
    if (provenance[key] !== value) {
      throw new Error(`clever-wasm provenance ${key} differs from the pinned build: expected ${value}, got ${provenance[key] ?? "missing"}`);
    }
  }
  if (!/^[a-f0-9]{64}$/.test(provenance.binarySha256 ?? "")) {
    throw new Error("clever-wasm provenance binarySha256 is missing or malformed; refusing to execute");
  }
  if (!existsSync(executable) || !statSync(executable).isFile()) {
    throw new Error(`pinned clever-wasm executable is missing: ${executable} (run scripts/setup-clever-wasm.sh)`);
  }
  const binary = readFileSync(executable);
  const binarySha256 = createHash("sha256").update(binary).digest("hex");
  if (binarySha256 !== provenance.binarySha256) {
    throw new Error("clever-wasm executable SHA-256 differs from the setup provenance; refusing to execute");
  }
  const result = spawnSync(executable, ["--help"], { encoding: "utf8", timeout: 10000 });
  const output = result.stdout + result.stderr;
  if (result.error || result.status !== 0 || !output.includes(`clever-wasm (${ARCH_NAMES[process.arch]})`)) {
    throw new Error(`cannot verify pinned clever-wasm help output: ${result.error?.message ?? output.trim().split("\n")[0] ?? `exit ${result.status}`}`);
  }
  return {
    ...expected,
    binarySha256,
    binaryBytes: binary.length,
    executable: path.relative(root, executable),
  };
}

export function cleverWasmVersion(root = ROOT) {
  const verified = verifyCleverWasmToolchain(root);
  return `clever-wasm ${CLEVER_WASM_VERSION} (commit ${CLEVER_WASM_COMMIT}, cleverlang ${CLEVERLANG_VERSION}, compiler archive SHA-256 ${verified.cleverlangArchiveSha256}, binary SHA-256 ${verified.binarySha256})`;
}

export function cleverWasmBytes(root = ROOT) {
  return statSync(path.join(root, "vendor", "clever-wasm", "clever-wasm")).size;
}

export function makeCleverWasmCommand(artifactPath) {
  return [CLEVER_WASM, "run", path.resolve(artifactPath)];
}
