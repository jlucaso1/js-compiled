#!/usr/bin/env bash
# Builds the pinned clever-wasm CLI from source with the pinned CleverLang
# compiler. Upstream v0.1.0-preview ships no release assets, and the C for the
# JIT units is not committed. The compiler emits that C, then clang builds
# tools/build_cli.sh. The resulting binary is recorded with its SHA-256 in
# vendor/clever-wasm/provenance.json and verified before the harness runs it.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=0.1.0-preview
COMMIT=122b0c96aeae5a098e7aeca711dace00da6bfc17
CLEVERLANG_VERSION=0.3.0
SOURCE_URL="https://github.com/cleverlang/clever-wasm.git"
DEST="vendor/clever-wasm/clever-wasm"
PROVENANCE="vendor/clever-wasm/provenance.json"

case "$(uname -s)/$(uname -m)" in
  Linux/x86_64)
    ARCH=x64
    ARCH_NAME=x86_64
    CLEVER_SHA256=6d893d63ff084882714215c791c977895a7525a8bdf8a16814d6be67a6e72fdf
    ASSET="clever-${CLEVERLANG_VERSION}-linux-x86_64.tar.gz"
    # The vendor bundle is built once and reused on heterogeneous CI
    # runners. Upstream defaults to -march=native, which SIGILLs when a
    # shard CPU is older than the build CPU. A portable baseline keeps the
    # measured binary identical on every runner.
    CPU_FLAGS="-march=x86-64-v3"
    ;;
  Linux/aarch64|Linux/arm64)
    ARCH=arm64
    ARCH_NAME=arm64
    CLEVER_SHA256=7c08d6361016fb3aacb4b63df365b3cc4985f299a29d5879ec6d82bd35332649
    ASSET="clever-${CLEVERLANG_VERSION}-linux-arm64.tar.gz"
    CPU_FLAGS="-mcpu=native"
    ;;
  *)
    echo "error: pinned clever-wasm ${VERSION} setup supports Linux x86_64/arm64 only" >&2
    exit 1
    ;;
esac

export CPU_FLAGS
if [ -x "$DEST" ] && [ -f "$PROVENANCE" ] && \
   grep -Fq "\"cleverWasmCommit\": \"$COMMIT\"" "$PROVENANCE" && \
   grep -Fq "\"cleverlangArchiveSha256\": \"$CLEVER_SHA256\"" "$PROVENANCE" && \
   grep -Fq "\"arch\": \"$ARCH\"" "$PROVENANCE" && \
   grep -Fq "\"cpuFlags\": \"$CPU_FLAGS\"" "$PROVENANCE"; then
  RECORDED_SHA256="$(sed -n 's/.*"binarySha256": "\([a-f0-9]*\)".*/\1/p' "$PROVENANCE")"
  if [ -n "$RECORDED_SHA256" ] && echo "${RECORDED_SHA256}  $DEST" | sha256sum --check --status && \
     "$DEST" --help 2>/dev/null | grep -Fq "clever-wasm (${ARCH_NAME})"; then
    echo "clever-wasm ${VERSION} (commit ${COMMIT}, sha256 ${RECORDED_SHA256})"
    exit 0
  fi
fi

command -v clang >/dev/null || { echo "error: clang not found (upstream tools/build_cli.sh builds with clang)" >&2; exit 1; }
command -v git >/dev/null || { echo "error: git not found (needed to fetch the pinned clever-wasm commit)" >&2; exit 1; }

mkdir -p build/.cache vendor/clever-wasm
TMP="$(mktemp -d "$PWD/build/.cache/clever-wasm.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

CLEVER_URL="https://github.com/cleverlang/cleverlang/releases/download/v${CLEVERLANG_VERSION}/${ASSET}"
curl -fL --retry 3 "$CLEVER_URL" -o "$TMP/$ASSET"
echo "${CLEVER_SHA256}  $TMP/$ASSET" | sha256sum --check --status || {
  echo "error: CleverLang compiler archive SHA-256 mismatch; refusing to execute it" >&2
  exit 1
}
tar -xzf "$TMP/$ASSET" -C "$TMP"
CLEVER_BIN="$TMP/clever-${CLEVERLANG_VERSION}-linux-${ARCH_NAME}/bin/clever"
[ -x "$CLEVER_BIN" ] || { echo "error: CleverLang compiler missing from archive: $CLEVER_BIN" >&2; exit 1; }
"$CLEVER_BIN" --version | grep -F "clever ${CLEVERLANG_VERSION}" >/dev/null || {
  echo "error: installed CleverLang does not report ${CLEVERLANG_VERSION}" >&2
  exit 1
}

mkdir -p "$TMP/src"
git -C "$TMP/src" init -q
git -C "$TMP/src" remote add origin "$SOURCE_URL"
git -C "$TMP/src" fetch --depth 1 origin "$COMMIT"
git -C "$TMP/src" checkout -q FETCH_HEAD
[ "$(git -C "$TMP/src" rev-parse HEAD)" = "$COMMIT" ] || {
  echo "error: clever-wasm checkout is not at pinned commit ${COMMIT}" >&2
  exit 1
}
[ -z "$(git -C "$TMP/src" status --porcelain --untracked-files=no)" ] || {
  echo "error: pinned clever-wasm checkout has tracked modifications" >&2
  exit 1
}

# On Linux x86_64 the upstream script needs the JIT C emitted first. Emitting
# C from the .clvr sources runs on any host with the CleverLang compiler.
if [ "$ARCH" = x64 ]; then
  (cd "$TMP/src" && CLEVER_BIN="$CLEVER_BIN" tools/build_cli.sh --emit-x86)
fi
(cd "$TMP/src" && CLEVER_BIN="$CLEVER_BIN" CC=clang tools/build_cli.sh)
[ -x "$TMP/src/out/clever-wasm" ] || { echo "error: clever-wasm build did not produce out/clever-wasm" >&2; exit 1; }

install -D -m 0755 "$TMP/src/out/clever-wasm" "$DEST"
BINARY_SHA256="$(sha256sum "$DEST" | cut -d' ' -f1)"
cat > "$PROVENANCE" <<EOF
{
  "cleverWasmVersion": "${VERSION}",
  "cleverWasmCommit": "${COMMIT}",
  "cleverlangVersion": "${CLEVERLANG_VERSION}",
  "cleverlangArchiveSha256": "${CLEVER_SHA256}",
  "platform": "linux",
  "arch": "${ARCH}",
  "cpuFlags": "${CPU_FLAGS}",
  "binarySha256": "${BINARY_SHA256}"
}
EOF
"$DEST" --help 2>/dev/null | grep -Fq "clever-wasm (${ARCH_NAME})" || {
  echo "error: built clever-wasm does not report the expected arch in --help" >&2
  exit 1
}
echo "clever-wasm ${VERSION} (commit ${COMMIT}, sha256 ${BINARY_SHA256})"
