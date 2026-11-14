#!/usr/bin/env bash
# Builds the Goals model to WebAssembly inside the official emscripten/emsdk Docker image.
# Output: packages/model-wasm/build/lf_goals.{mjs,wasm}
# Only Docker is needed on the host.
set -euo pipefail

# Pinned emsdk release. Upstream publishes the arm64 build under a separate "-arm64" tag.
EMSDK_VERSION="${EMSDK_VERSION:-4.0.10}"
case "$(uname -m)" in
  arm64|aarch64)
    EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:${EMSDK_VERSION}-arm64}"
    PLATFORM=linux/arm64 ;;
  *)
    EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:${EMSDK_VERSION}}"
    PLATFORM=linux/amd64 ;;
esac
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

mkdir -p "$HERE/build"

# --platform overrides any DOCKER_DEFAULT_PLATFORM in the environment
docker run --rm --platform "$PLATFORM" \
  -v "$ROOT:/src" \
  -u "$(id -u):$(id -g)" \
  -w /src/packages/model-wasm \
  "$EMSDK_IMAGE" \
  em++ cpp/lf_wasm.cpp \
    -std=c++20 -O3 -fexceptions \
    -Icpp/shim -I../../vendor/leapfrog-core/include \
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createGoalsModule \
    -sENVIRONMENT=web,worker,node \
    -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sSTACK_SIZE=8MB \
    -sFILESYSTEM=0 \
    -sEXPORTED_FUNCTIONS=_malloc,_free \
    -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF64,HEAP32,UTF8ToString,stringToUTF8,lengthBytesUTF8 \
    -o build/lf_goals.mjs

ls -l "$HERE/build"
