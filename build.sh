#!/bin/sh
# Engine -> WebAssembly. Needs clang, lld, wasi-libc and libclang-rt for wasm32.
set -e
mkdir -p build
F="--target=wasm32-wasi -O2 -DFEATURE_SOUND -DDOOMGENERIC_RESX=320 -DDOOMGENERIC_RESY=200 -D_WASI_EMULATED_SIGNAL -Iengine -Iopl -Iport -fno-strict-aliasing -fwrapv -Wno-everything -Werror=incompatible-function-pointer-types"
O=""
for f in engine/*.c opl/*.c port/*.c; do
  x=""
  case $f in opl/i_oplmusic.c|opl/midifile.c) x="-include port/compat.h";; esac
  o=build/$(basename $f .c).o; O="$O $o"
  clang $F $x -c $f -o $o
done
clang --target=wasm32-wasi -mexec-model=reactor -O2 $O -o build/doom.wasm -Wl,--strip-all,--gc-sections,-z,stack-size=1048576
ls -l build/doom.wasm
