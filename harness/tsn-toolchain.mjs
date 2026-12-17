import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
export const TSN_BIN = path.join(ROOT_DIR, "vendor", "tsn", "bin", "tsn");
const PIN_KEYS = ["version", "commit", "platform", "arch", "asset", "sha256", "binarySha256"];

function readJson(file, label) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`cannot read ${label} ${file}: ${error.message}`);
  }
}

// Verify the pinned release bytes before executing even --version. Never
// resolve this compiler from PATH when the pinned artifact is unavailable.
export function verifyTsnToolchain(root = ROOT_DIR) {
  const pin = readJson(path.join(root, "scripts", "tsn.json"), "tsn pin");
  const key = `${process.platform}/${process.arch}`;
  const archive = pin.archives?.[key];
  if (!/^\d+\.\d+\.\d+$/.test(pin.version ?? "") ||
      !/^[0-9a-f]{40}$/.test(pin.commit ?? "") ||
      pin.releaseUrl !== `https://github.com/typenoon/tsn/releases/tag/v${pin.version}` ||
      !archive || !/^tsn-[a-z0-9_-]+\.tar\.gz$/.test(archive.asset ?? "") ||
      !/^[0-9a-f]{64}$/.test(archive.sha256 ?? "") ||
      !/^[0-9a-f]{64}$/.test(archive.binarySha256 ?? "")) {
    throw new Error(`tsn requires a vetted release pin with a ${key} archive in scripts/tsn.json`);
  }
  const expected = {
    version: pin.version,
    commit: pin.commit,
    platform: process.platform,
    arch: process.arch,
    asset: archive.asset,
    sha256: archive.sha256,
    binarySha256: archive.binarySha256,
  };
  const installed = readJson(path.join(root, "vendor", "tsn", "provenance.json"), "tsn installed provenance");
  for (const name of PIN_KEYS) {
    if (installed[name] !== expected[name]) throw new Error(`tsn installed provenance ${name} differs from the pinned release`);
  }
  const executable = path.join(root, "vendor", "tsn", "bin", "tsn");
  let binary;
  try {
    if (!statSync(executable).isFile()) throw new Error("not a regular file");
    binary = readFileSync(executable);
  } catch (error) {
    throw new Error(`pinned tsn executable is unavailable: ${error.message}`);
  }
  const binarySha256 = createHash("sha256").update(binary).digest("hex");
  if (binarySha256 !== archive.binarySha256) throw new Error("tsn executable SHA-256 differs from the pinned release; refusing to execute");

  const result = spawnSync(executable, ["--version"], { encoding: "utf8", timeout: 10000 });
  if (result.error || result.status !== 0) {
    throw new Error(`cannot verify tsn --version: ${result.error?.message || result.stderr?.trim() || result.stdout?.trim() || `exit ${result.status}`}`);
  }
  const version = result.stdout.trim();
  if (version !== `tsn ${pin.version}`) {
    throw new Error(`tsn --version does not match pinned release ${pin.version}: ${version}`);
  }
  return {
    tag: `v${pin.version}`,
    version,
    revision: version,
    commit: pin.commit,
    releaseUrl: pin.releaseUrl,
    platform: process.platform,
    arch: process.arch,
    asset: archive.asset,
    sha256: archive.sha256,
    binarySha256: archive.binarySha256,
    executable: path.relative(root, executable),
    binaryBytes: binary.length,
  };
}
