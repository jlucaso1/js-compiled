#!/usr/bin/env bash
# Installs the pinned tsn release compiler into vendor/tsn, separate from any
# tsn found on PATH. The archive SHA-256 comes from scripts/tsn.json, which
# records the upstream SHA256SUMS.txt values for the release.
set -euo pipefail
cd "$(dirname "$0")/.."

OS="$(uname -s)"
ARCH="$(uname -m)"
case "$OS" in
  Linux) PLATFORM=linux ;;
  Darwin) PLATFORM=darwin ;;
  *) echo "error: pinned tsn release does not support $OS" >&2; exit 1 ;;
esac
case "$ARCH" in
  x86_64|amd64) CPU_ARCH=x64 ;;
  arm64|aarch64) CPU_ARCH=arm64 ;;
  *) echo "error: pinned tsn release does not support $ARCH" >&2; exit 1 ;;
esac
KEY="$PLATFORM/$CPU_ARCH"

PIN_TEXT="$(node -e 'const p=require("./scripts/tsn.json"); const a=p.archives[process.argv[1]]; if(!a) process.exit(1); console.log(p.version); console.log(p.commit); console.log(a.asset); console.log(a.sha256); console.log(a.binarySha256)' "$KEY")" || {
  echo "error: no pinned tsn archive for $KEY in scripts/tsn.json" >&2
  exit 1
}
readarray -t PIN <<< "$PIN_TEXT"
VERSION="${PIN[0]}"
COMMIT="${PIN[1]}"
ASSET="${PIN[2]}"
SHA256="${PIN[3]}"
BINARY_SHA256="${PIN[4]}"
URL="https://github.com/typenoon/tsn/releases/download/v${VERSION}/${ASSET}"
DEST="$PWD/vendor/tsn"
BINARY="$DEST/bin/tsn"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{ print $1 }'
  else
    shasum -a 256 "$1" | awk '{ print $1 }'
  fi
}

verify_archive() {
  if command -v sha256sum >/dev/null 2>&1; then
    echo "$SHA256  $1" | sha256sum --check --status
  else
    echo "$SHA256  $1" | shasum -a 256 --check --status
  fi
}

if [ -x "$BINARY" ] && [ "$(sha256_of "$BINARY")" = "$BINARY_SHA256" ]; then
  echo "Reusing verified tsn v${VERSION} (${COMMIT:0:7})"
else
  mkdir -p "$PWD/vendor"
  TMP="$(mktemp -d "$PWD/vendor/.tsn-download.XXXXXX")"
  trap 'rm -rf "$TMP"' EXIT
  curl -fL --retry 3 "$URL" -o "$TMP/$ASSET"
  verify_archive "$TMP/$ASSET" || {
    echo "error: tsn archive SHA-256 mismatch; refusing to execute" >&2
    exit 1
  }
  mkdir -p "$TMP/root"
  tar -xzf "$TMP/$ASSET" -C "$TMP/root" --strip-components=1
  [ -x "$TMP/root/bin/tsn" ] || { echo "error: tsn archive did not contain bin/tsn" >&2; exit 1; }
  [ "$(sha256_of "$TMP/root/bin/tsn")" = "$BINARY_SHA256" ] || {
    echo "error: tsn binary SHA-256 mismatch; refusing to execute" >&2
    exit 1
  }
  rm -rf "$DEST"
  mv "$TMP/root" "$DEST"
  trap - EXIT
  rm -rf "$TMP"
fi

node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const pin = JSON.parse(readFileSync('scripts/tsn.json', 'utf8'));
const key = `${process.platform}/${process.arch}`;
const archive = pin.archives[key];
if (!archive) throw new Error(`no pinned tsn archive for ${key}`);
const version = execFileSync('vendor/tsn/bin/tsn', ['--version'], { encoding: 'utf8' }).trim();
if (version !== `tsn ${pin.version}`) throw new Error(`Unexpected tsn version: ${version}`);
const provenance = {
  version: pin.version,
  commit: pin.commit,
  platform: process.platform,
  arch: process.arch,
  asset: archive.asset,
  sha256: archive.sha256,
  binarySha256: archive.binarySha256,
};
writeFileSync('vendor/tsn/provenance.json', JSON.stringify(provenance, null, 2) + '\n');
console.log(`tsn v${pin.version} (${pin.commit.slice(0, 7)}, sha256 ${archive.sha256})`);
NODE
