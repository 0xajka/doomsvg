// Headless engine checks with a simulated clock.  node port/test.js [demo number]
const fs = require('fs'), zlib = require('zlib');
const [loadDoom, Exit] = new Function(fs.readFileSync(__dirname + '/host.js', 'utf8') + ';return [loadDoom, Exit]')();
const root = __dirname + '/..';
function png(rgba, w, h, file) {
  const crc = b => zlib.crc32(b) >>> 0, chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) raw[y * (w * 3 + 1) + 1 + x * 3 + c] = rgba[(y * w + x) * 4 + c];
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
async function boot(files = new Map()) {
  let t = 1000; const stored = {}, sfx = [];
  const wad = new Uint8Array(fs.readFileSync(process.env.WAD || root + '/doom1.wad'));
  files.set('/doom1.wad', { data: wad, size: wad.length });
  const io = { now: () => t, sleep: ms => { t += ms; }, stored: (n, d) => { stored[n] = d.slice(); }, endoom: b => { io.end = b; },
    sfx: { start: (...a) => sfx.push(a[3]), set() {}, stop() {}, playing: () => false } };
  const d = await loadDoom(fs.readFileSync(root + '/build/doom.wasm'), files, io);
  return Object.assign(d, { io, stored, sfx, files, run: n => { for (let i = 0; i < n; i++) { t += 1000 / 35 + 0.01; d.ex.tick(); } }, probe: () => Array.from({ length: 10 }, (_, i) => d.ex.probe(i)),
    tap(raw, game = raw) { const c = d.ex.press(game, raw, raw); this.run(2); d.ex.release(c); this.run(2); }, shot: f => png(d.pixels(), 320, 200, f) });
}
module.exports = { boot, Exit, png };
if (require.main === module) (async () => {
  const d = await boot(), n = +process.argv[2] || 0;
  try { d.ex.start(n); console.log('started'); const t0 = process.hrtime.bigint(); d.run(+process.argv[3] || 300); console.log('ms/tic', Number(process.hrtime.bigint() - t0) / 1e6 / (+process.argv[3] || 300)); }
  catch (e) { console.log(e instanceof Exit ? 'exit ' + e.code : e); }
  console.log(d.log().slice(-1500)); console.log('ERR', d.err()); console.log(d.probe(), Object.keys(d.stored));
  d.shot('/tmp/work/build/shot.png');
})();
