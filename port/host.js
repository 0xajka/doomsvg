// Runs the WebAssembly engine: a small in-memory file system (WASI) plus the
// "js" calls that port.c makes. `io` supplies clock, sound and storage.
class Exit { constructor(code) { this.code = code; } }

async function loadDoom(wasm, files, io) {
  const EBADF = 8, ENOENT = 44, EINVAL = 28;
  const fds = new Map([[0, {}], [1, { log: '' }], [2, { log: '' }], [3, { dir: true }]]);
  const dec = new TextDecoder('latin1');
  let ex, u8, dv;
  const mem = () => { if (!u8 || u8.buffer !== ex.memory.buffer) { u8 = new Uint8Array(ex.memory.buffer); dv = new DataView(ex.memory.buffer); } };
  const path = (p, n) => '/' + dec.decode(u8.subarray(p, p + n)).split('/').filter(s => s && s !== '.').join('/');
  const newFd = o => { let i = 4; while (fds.has(i)) i++; fds.set(i, o); return i; };
  const u32 = (p, v) => dv.setUint32(p, v, true);
  const u64 = (p, v) => dv.setBigUint64(p, BigInt(v), true);
  const stat = (out, type, size) => { u8.fill(0, out, out + 64); u8[out + 16] = type; u64(out + 32, size); return 0; };

  const wasi = {
    args_sizes_get: (a, b) => (u32(a, 0), u32(b, 0), 0),
    args_get: () => 0,
    environ_sizes_get: (a, b) => (u32(a, 0), u32(b, 0), 0),
    environ_get: () => 0,
    clock_time_get: (id, prec, out) => (u64(out, Math.floor(io.now() * 1e6)), 0),
    proc_exit: code => { throw new Exit(code); },
    sched_yield: () => 0,
    fd_prestat_get: (fd, out) => fd === 3 ? (u32(out, 0), u32(out + 4, 1), 0) : EBADF,
    fd_prestat_dir_name: (fd, p) => (u8[p] = 47, 0),
    fd_fdstat_get(fd, out) {
      const f = fds.get(fd); if (!f) return EBADF;
      u8.fill(0, out, out + 24); u8[out] = f.dir ? 3 : f.file ? 4 : 2;
      dv.setBigUint64(out + 8, ~0n, true); dv.setBigUint64(out + 16, ~0n, true); return 0;
    },
    fd_fdstat_set_flags: () => 0,
    fd_filestat_get(fd, out) { const f = fds.get(fd); return f ? stat(out, f.dir ? 3 : f.file ? 4 : 2, f.file ? f.file.size : 0) : EBADF; },
    path_filestat_get(fd, flags, p, n, out) { const f = files.get(path(p, n)); return f ? stat(out, 4, f.size) : ENOENT; },
    path_create_directory: () => 0,
    path_remove_directory: () => 0,
    path_unlink_file(fd, p, n) { return files.delete(path(p, n)) ? 0 : ENOENT; },
    path_rename(fd, p, n, fd2, p2, n2) {
      const a = path(p, n), b = path(p2, n2), f = files.get(a);
      if (!f) return ENOENT;
      files.delete(a); files.set(b, f); io.stored(b, f.data.subarray(0, f.size)); return 0;
    },
    path_open(dir, dflags, p, n, oflags, r1, r2, fdflags, out) {
      const name = path(p, n); let f = files.get(name);
      if (oflags & 2) return ENOENT;
      if (!f) { if (!(oflags & 1)) return ENOENT; files.set(name, f = { data: new Uint8Array(4096), size: 0 }); }
      if (oflags & 8) f.size = 0;
      u32(out, newFd({ file: f, name, pos: 0, wrote: !!(oflags & 9) })); return 0;
    },
    fd_close(fd) {
      const f = fds.get(fd); if (!f) return EBADF;
      fds.delete(fd);
      if (f.wrote) io.stored(f.name, f.file.data.subarray(0, f.file.size));
      return 0;
    },
    fd_seek(fd, off, whence, out) {
      const f = fds.get(fd); if (!f || !f.file) return f ? 70 : EBADF;
      const pos = Number(off) + (whence === 0 ? 0 : whence === 1 ? f.pos : f.file.size);
      if (pos < 0) return EINVAL;
      f.pos = pos; u64(out, pos); return 0;
    },
    fd_read(fd, iov, cnt, out) {
      const f = fds.get(fd); if (!f) return EBADF;
      let total = 0;
      if (f.file) for (let i = 0; i < cnt; i++) {
        const p = dv.getUint32(iov + i * 8, true), n = dv.getUint32(iov + i * 8 + 4, true);
        const k = Math.max(0, Math.min(n, f.file.size - f.pos));
        u8.set(f.file.data.subarray(f.pos, f.pos + k), p); f.pos += k; total += k;
        if (k < n) break;
      }
      u32(out, total); return 0;
    },
    fd_write(fd, iov, cnt, out) {
      const f = fds.get(fd); if (!f) return EBADF;
      let total = 0;
      for (let i = 0; i < cnt; i++) {
        const p = dv.getUint32(iov + i * 8, true), n = dv.getUint32(iov + i * 8 + 4, true);
        const src = u8.subarray(p, p + n); total += n;
        if (!f.file) { f.log = (f.log + dec.decode(src)).slice(-4000); continue; }
        const end = f.pos + n;
        if (end > f.file.data.length) { const d = new Uint8Array(Math.max(end, f.file.data.length * 2)); d.set(f.file.data); f.file.data = d; }
        f.file.data.set(src, f.pos); f.pos = end; f.file.size = Math.max(f.file.size, end); f.wrote = true;
      }
      u32(out, total); return 0;
    },
  };
  // the engine may grow its memory between calls, so refresh the views first
  const wrap = o => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, (...a) => (mem(), f(...a))]));
  const js = wrap({
    now: () => io.now() >>> 0,
    sleep: ms => io.sleep(ms),
    endoom: p => io.endoom(u8.slice(p, p + 4000)),
    sfx_start: (ch, p, len, rate, id, vol, sep) => io.sfx.start(ch, u8.subarray(p, p + len), rate, id, vol, sep),
    sfx_set: (ch, vol, sep) => io.sfx.set(ch, vol, sep),
    sfx_stop: ch => io.sfx.stop(ch),
    sfx_playing: ch => io.sfx.playing(ch) ? 1 : 0,
  });
  const { instance } = await WebAssembly.instantiate(wasm, { wasi_snapshot_preview1: wrap(wasi), js });
  ex = instance.exports; mem(); ex._initialize();
  return {
    ex, log: () => fds.get(1).log, err: () => fds.get(2).log,
    pixels: () => (mem(), new Uint8ClampedArray(ex.memory.buffer, ex.screen(), 320 * 200 * 4)),
    music: n => { const p = ex.music(n); return new Int16Array(ex.memory.buffer, p, n * 2); },
  };
}
