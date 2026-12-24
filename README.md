# Doom in an SVG

[![Doom, first level. Click to play.](screenshot.png)](https://0xajka.github.io/doomsvg/doom.svg)

**It runs in a web browser from nothing but the SVG.** The engine, levels, graphics, sound and music are all inside that one file.

[Play it here](https://0xajka.github.io/doomsvg/doom.svg), or download `doom.svg` and open it in a browser, even offline.
GitHub shows SVGs as still pictures, so the game doesn't run on this page.

`doom.svg` holds the original Doom engine compiled to WebAssembly, the unmodified
shareware episode (doom1.wad v1.9, freely distributable, not for sale), and a page
script that draws, plays sound and reads the controls.

Engine source: doomgeneric (id Software's GPL release via Chocolate Doom),
github.com/ozkl/doomgeneric at e257a09. Music player and OPL chip emulation:
github.com/chocolate-doom/chocolate-doom at eebe731. Both are GPL v2 (see COPYING),
so anyone who gets the game may also have this source. The SVG carries a copy in
its <metadata id="source"> as a base64 .tar.gz.

- `patch.py`  records the changes made to the upstream files; `engine/` and `opl/` already include them
- `port/`     new code: sound driver, input, file system, page front end, tests
- `build.sh`  engine to build/doom.wasm (Ubuntu: clang lld wasi-libc libclang-rt-18-dev-wasm32)
- `pack.py`   makes doom.svg and the web page; needs doom1.wad beside it
- `node port/smoke.js` plays through a scripted session; `node port/test.js 1 8000` runs demo 1
