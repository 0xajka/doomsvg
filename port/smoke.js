// New game, walk, fire, save, load, quit - all through the same calls the page uses.
const { boot, Exit } = require('./test.js'); const assert = require('assert'), fs = require('fs');
(async () => {
  let d = await boot(); d.ex.start(0); d.run(40);
  const ESC = 27, ENTER = 13, UP = 0xad, FIRE = 0xa3;
  d.tap(ESC); d.tap(ENTER); d.tap(ENTER); d.tap(ENTER); d.run(60);
  let p = d.probe(); assert.deepEqual([p[2], p[3], p[4], p[9]], [100, 1, 50, 0]); assert(d.ex.state() === 6, 'in game');
  d.shot(process.argv[2] || 'build/e1m1.png');
  let c = d.ex.press(UP, 119, 119); d.run(30); d.ex.release(c); const q = d.probe(); assert(Math.hypot(q[0] - p[0], q[1] - p[1]) > 100, 'walked');
  c = d.ex.press(FIRE, FIRE, FIRE); d.run(20); d.ex.release(c); d.run(5); assert(d.probe()[4] < 50, 'fired');
  d.ex.mouse(0, 100); d.run(3); assert(d.probe()[7] !== q[7], 'turned');
  for (const k of 'iddqd') { d.ex.release(d.ex.press(k.charCodeAt(0), k.charCodeAt(0), k.charCodeAt(0))); d.run(2); }
  d.run(4); d.shot('build/god.png'); for (const k of 'idfa') { d.tap(k.charCodeAt(0)); } d.run(2); const ammo = d.probe()[4]; assert.equal(ammo, 200, 'idfa');
  d.tap(0xf1); d.run(40); assert.notEqual(d.probe()[5], 1, 'wheel changes weapon');
  d.tap(0x80 + 0x3c); d.tap(ENTER); assert(d.ex.state() & 32); for (const k of 'my save') d.tap(k.charCodeAt(0)); d.tap(ENTER); d.run(10);
  const save = d.stored['/.savegame/doomsav0.dsg']; assert(save && save.length > 1000, 'saved'); const at = d.probe();
  d.ex.save_config(); assert(d.stored['/.default.cfg'], 'config');
  // a fresh engine finds the save
  const files = new Map([['/.savegame/doomsav0.dsg', { data: save, size: save.length }], ['/.default.cfg', { data: d.stored['/.default.cfg'], size: d.stored['/.default.cfg'].length }]]);
  const e = await boot(files); e.ex.start(0); e.run(40); e.tap(0x80 + 0x3d); e.shot('build/load.png'); e.tap(ENTER); e.run(60);
  assert.deepEqual(e.probe().slice(0, 6), at.slice(0, 6), 'loaded'); assert(e.ex.state() === 6);
  // melt shows intermediate frames; music is audible
  e.ex.music_rate(48000); let peak = 0; for (let i = 0; i < 100; i++) for (const v of e.music(2048)) peak = Math.max(peak, Math.abs(v)); assert(peak > 1000, 'music'); console.log('music peak', peak, 'sfx', new Set(d.sfx).size);
  e.tap(0x80 + 0x44); let code; try { e.tap(121); e.run(5); } catch (x) { if (!(x instanceof Exit)) throw x; code = x.code; } assert.equal(code, 0); assert(e.io.end && e.io.end.length === 4000, 'endoom');
  console.log('all ok');
})().catch(e => { console.error(e); process.exit(1); });
