#!/usr/bin/env bash
# Installs the toolchains the harness needs that npm cannot provide.
set -euo pipefail
cd "$(dirname "$0")/.."

# Porffor has no package.json on main, so it is vendored from git at a pinned commit.
PORFFOR_REF="${PORFFOR_REF:-728a70c372c220cd3ec22f6e274879825e5198c5}"
PORFFOR_COMMIT_FILE="vendor/porffor/.porffor_commit"
CURRENT_PORFFOR=""

if [ -d vendor/porffor/.git ]; then
  CURRENT_PORFFOR="$(git -C vendor/porffor rev-parse HEAD 2>/dev/null || true)"
elif [ -f "$PORFFOR_COMMIT_FILE" ]; then
  CURRENT_PORFFOR="$(cat "$PORFFOR_COMMIT_FILE" 2>/dev/null || true)"
fi

if [ -f vendor/porffor/runtime/index.js ] && [ -n "$CURRENT_PORFFOR" ] && [ "$CURRENT_PORFFOR" = "$PORFFOR_REF" ]; then
  echo "$CURRENT_PORFFOR" > "$PORFFOR_COMMIT_FILE"
  echo "porffor ${CURRENT_PORFFOR:0:7}"
else
  if [ -d vendor/porffor/.git ]; then
    git -C vendor/porffor fetch --depth 1 origin "$PORFFOR_REF"
    git -C vendor/porffor checkout -q FETCH_HEAD
  else
    mkdir -p vendor/porffor
    git -C vendor/porffor init -q
    git -C vendor/porffor remote add origin https://github.com/CanadaHonk/porffor.git 2>/dev/null || git -C vendor/porffor remote set-url origin https://github.com/CanadaHonk/porffor.git
    git -C vendor/porffor fetch --depth 1 origin "$PORFFOR_REF"
    git -C vendor/porffor checkout -q FETCH_HEAD
  fi
  CURRENT_PORFFOR="$(git -C vendor/porffor rev-parse HEAD)"
  echo "$CURRENT_PORFFOR" > "$PORFFOR_COMMIT_FILE"
  echo "porffor ${CURRENT_PORFFOR:0:7}"
fi

# Static Hermes: immutable revision of the supported static_h branch.
HERMES_REF="${HERMES_REF:-af836d79688fa66a00bc220ab439580a7ddb02d9}"
HERMES_COMMIT_FILE="vendor/hermes/.hermes_commit"
BUILT_COMMIT_FILE="vendor/hermes/build/.built_commit"

LAST_BUILT_COMMIT=""
[ -f "$BUILT_COMMIT_FILE" ] && LAST_BUILT_COMMIT="$(cat "$BUILT_COMMIT_FILE" 2>/dev/null || true)"

CURRENT_HERMES=""
if [ -d vendor/hermes/.git ]; then
  CURRENT_HERMES="$(git -C vendor/hermes rev-parse HEAD 2>/dev/null || true)"
elif [ -f "$HERMES_COMMIT_FILE" ]; then
  CURRENT_HERMES="$(cat "$HERMES_COMMIT_FILE" 2>/dev/null || true)"
fi

if [ -f vendor/hermes/build/bin/shermes ] && [ "$CURRENT_HERMES" = "$HERMES_REF" ] && [ "$LAST_BUILT_COMMIT" = "$HERMES_REF" ]; then
  echo "$LAST_BUILT_COMMIT" > "$HERMES_COMMIT_FILE"
  echo "hermes ${LAST_BUILT_COMMIT:0:7}"
else
  if [ -d vendor/hermes/.git ]; then
    git -C vendor/hermes fetch --depth 1 origin "$HERMES_REF"
    git -C vendor/hermes checkout -q FETCH_HEAD
  else
    mkdir -p vendor/hermes
    git -C vendor/hermes init -q
    git -C vendor/hermes remote add origin https://github.com/facebook/hermes.git 2>/dev/null || git -C vendor/hermes remote set-url origin https://github.com/facebook/hermes.git
    git -C vendor/hermes fetch --depth 1 origin "$HERMES_REF"
    git -C vendor/hermes checkout -q FETCH_HEAD
  fi
  HERMES_COMMIT="$(git -C vendor/hermes rev-parse HEAD)"
  echo "$HERMES_COMMIT" > "$HERMES_COMMIT_FILE"
  echo "hermes ${HERMES_COMMIT:0:7}"

  if [ ! -f vendor/hermes/build/bin/shermes ] || [ "$LAST_BUILT_COMMIT" != "$HERMES_COMMIT" ]; then
    command -v cmake >/dev/null || { echo "error: cmake not found (shermes build needs it)" >&2; exit 1; }
    command -v ninja >/dev/null || { echo "error: ninja not found (shermes build needs it)" >&2; exit 1; }
    echo "Building Static Hermes (${HERMES_COMMIT:0:7})..."
    cmake -S vendor/hermes -B vendor/hermes/build -G Ninja \
      -DCMAKE_BUILD_TYPE=Release \
      -DCMAKE_C_COMPILER=clang \
      -DCMAKE_CXX_COMPILER=clang++
    cmake --build vendor/hermes/build --target shermes-dep -j1
    echo "$HERMES_COMMIT" > "$BUILT_COMMIT_FILE"
  fi
fi

# QuickJS-ng
QUICKJS_REF="${QUICKJS_REF:-6ec23107805f2bec02cd06d70eceee037c6095b9}"
QUICKJS_COMMIT_FILE="vendor/quickjs/.quickjs_commit"
BUILT_QUICKJS_COMMIT_FILE="vendor/quickjs/build/.built_commit"

LAST_BUILT_QUICKJS_COMMIT=""
[ -f "$BUILT_QUICKJS_COMMIT_FILE" ] && LAST_BUILT_QUICKJS_COMMIT="$(cat "$BUILT_QUICKJS_COMMIT_FILE" 2>/dev/null || true)"

CURRENT_QUICKJS=""
if [ -d vendor/quickjs/.git ]; then
  CURRENT_QUICKJS="$(git -C vendor/quickjs rev-parse HEAD 2>/dev/null || true)"
elif [ -f "$QUICKJS_COMMIT_FILE" ]; then
  CURRENT_QUICKJS="$(cat "$QUICKJS_COMMIT_FILE" 2>/dev/null || true)"
fi

if [ -f vendor/quickjs/build/qjs ] && [ -n "$CURRENT_QUICKJS" ] && [ "$CURRENT_QUICKJS" = "$QUICKJS_REF" ] && [ "$LAST_BUILT_QUICKJS_COMMIT" = "$CURRENT_QUICKJS" ]; then
  echo "$LAST_BUILT_QUICKJS_COMMIT" > "$QUICKJS_COMMIT_FILE"
  echo "quickjs ${LAST_BUILT_QUICKJS_COMMIT:0:7}"
else
  if [ -d vendor/quickjs/.git ]; then
    git -C vendor/quickjs fetch --depth 1 origin "$QUICKJS_REF"
    git -C vendor/quickjs checkout -q FETCH_HEAD
  else
    mkdir -p vendor/quickjs
    git -C vendor/quickjs init -q
    git -C vendor/quickjs remote add origin https://github.com/quickjs-ng/quickjs.git 2>/dev/null || git -C vendor/quickjs remote set-url origin https://github.com/quickjs-ng/quickjs.git
    git -C vendor/quickjs fetch --depth 1 origin "$QUICKJS_REF"
    git -C vendor/quickjs checkout -q FETCH_HEAD
  fi
  QUICKJS_COMMIT="$(git -C vendor/quickjs rev-parse HEAD)"
  echo "$QUICKJS_COMMIT" > "$QUICKJS_COMMIT_FILE"
  echo "quickjs ${QUICKJS_COMMIT:0:7}"

  if [ ! -f vendor/quickjs/build/qjs ] || [ "$LAST_BUILT_QUICKJS_COMMIT" != "$QUICKJS_COMMIT" ]; then
    command -v cmake >/dev/null || { echo "error: cmake not found (quickjs build needs it)" >&2; exit 1; }
    command -v ninja >/dev/null || { echo "error: ninja not found (quickjs build needs it)" >&2; exit 1; }
    echo "Building QuickJS-ng (${QUICKJS_COMMIT:0:7})..."
    cmake -S vendor/quickjs -B vendor/quickjs/build -G Ninja \
      -DCMAKE_BUILD_TYPE=Release
    cmake --build vendor/quickjs/build --target qjs_exe -j1
    echo "$QUICKJS_COMMIT" > "$BUILT_QUICKJS_COMMIT_FILE"
  fi
fi

command -v clang >/dev/null || echo "warning: clang not found (scriptc and shermes need it)"
command -v cc >/dev/null || echo "warning: cc not found (porffor and quickjs need it)"

# jz's native lane needs a commit-pinned compiler source and WABT's wasm2c
# runtime. Hosted CI provisions clang/cmake/ninja before invoking this setup.
./scripts/setup-jz-native.sh
if [ "$(uname -s)" = Linux ] && [ "$(uname -m)" = x86_64 ]; then
  ./scripts/setup-wasm.sh
  ./scripts/setup-clever-wasm.sh
else
  echo "wasmtime 51.0.1 and clever-wasm 0.1.0-preview setup skipped: pinned Wasm host bundles currently support Linux x86_64 only in the harness"
fi
