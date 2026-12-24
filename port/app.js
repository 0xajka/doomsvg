// Page front end shared by the SVG and the web page: picture, sound, keyboard,
// mouse and touch. startApp(root, getAssets) fills `root` (an XHTML element).
const CSS = `
.doom{position:relative;width:100%;height:100%;overflow:hidden;background:#000;color:#e8d9b5;font:15px/1.45 system-ui,"Segoe UI",sans-serif;
  touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;outline:none}
.doom *{box-sizing:border-box}
.doom canvas{position:absolute;display:block;background:#000}
.doom .start{position:absolute;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;text-align:center;
  background:linear-gradient(to bottom,rgba(0,0,0,0) 35%,rgba(0,0,0,.88) 78%);padding:0 16px 4%}
.doom .go{font:400 clamp(24px,5vmin,44px)/1.1 Impact,Haettenschweiler,"Arial Narrow",sans-serif;color:#fff;background:#a3190b;border:0;
  border-top:3px solid #e0492f;border-bottom:3px solid #5c0b04;padding:.35em 1em .4em;cursor:pointer;margin-bottom:.5em}
.doom .go:hover{background:#c22412}.doom .go:focus-visible{outline:3px solid #ffd35c}
.doom .go:disabled{background:#3a3029;border-color:#54473c #221c17;color:#b9a98c;cursor:default}
.doom .how{max-width:46em}.doom .how b{color:#ffd35c;font-weight:600}
.doom .hint{position:absolute;left:50%;transform:translateX(-50%);top:10px;background:rgba(0,0,0,.72);padding:4px 12px;font-size:14px;pointer-events:none;white-space:nowrap}
.doom [hidden]{display:none!important}
.doom .pad{position:absolute;border-radius:50%;border:2px solid #6d5a40;background:rgba(48,38,28,.55)}
.doom .nub{position:absolute;left:50%;top:50%;width:44%;height:44%;margin:-22% 0 0 -22%;border-radius:50%;background:#a08458}
.doom .btn{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:50%;border:2px solid #6d5a40;
  background:rgba(48,38,28,.7);color:#e8d9b5;font-weight:600;font-size:1em}
.doom .btn.fire{background:rgba(163,25,11,.8);border-color:#e0492f;color:#fff;font-size:1.2em}
.doom .btn.on{background:#e8d9b5;color:#1a120b}
.doom .look{position:absolute}`;

const K = { up: 0xad, down: 0xaf, left: 0xac, right: 0xae, strafeL: 0xa0, strafeR: 0xa1, use: 0xa2, fire: 0xa3, shift: 0xb6, alt: 0xb8,
  enter: 13, esc: 27, tab: 9, back: 0x7f, prev: 0xf0, next: 0xf1 };
// physical key -> [meaning in play, meaning in menus]
const KEYS = { ArrowUp: [K.up], ArrowDown: [K.down], ArrowLeft: [K.left], ArrowRight: [K.right],
  KeyW: [K.up, 119], KeyS: [K.down, 115], KeyA: [K.strafeL, 97], KeyD: [K.strafeR, 100], KeyE: [K.use, 101],
  Comma: [K.strafeL, 44], Period: [K.strafeR, 46], Space: [K.use, 32], ControlLeft: [K.fire], ControlRight: [K.fire],
  ShiftLeft: [K.shift], ShiftRight: [K.shift], AltLeft: [K.alt], AltRight: [K.alt],
  Enter: [K.enter], NumpadEnter: [K.enter], Escape: [K.esc], Tab: [K.tab], Backspace: [K.back], Pause: [0xff],
  Minus: [45], Equal: [61], NumpadSubtract: [45], NumpadAdd: [61] };
for (let i = 1; i <= 10; i++) KEYS['F' + i] = [0x80 + 0x3a + i];

const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
const VGA = ['#000', '#00a', '#0a0', '#0aa', '#a00', '#a0a', '#a50', '#aaa', '#555', '#55f', '#5f5', '#5ff', '#f55', '#f5f', '#ff5', '#fff'];

function startApp(root, getAssets) {
  const doc = root.ownerDocument, win = doc.defaultView, XHTML = 'http://www.w3.org/1999/xhtml';
  const h = (tag, props = {}, ...kids) => {
    const e = doc.createElementNS(XHTML, tag);
    for (const [k, v] of Object.entries(props)) k in e && k !== 'style' ? e[k] = v : e.setAttribute(k, v);
    e.append(...kids); return e;
  };
  const W = 960, H = 800;                         // whole blocks per Doom pixel, stretched to 4:3 by layout()
  const canvas = h('canvas', { width: W, height: H }), g = canvas.getContext('2d', { alpha: false });
  const small = h('canvas', { width: 320, height: 200 }), sg = small.getContext('2d');
  const go = h('button', { className: 'go', type: 'button', disabled: true }, 'Loading…'), how = h('div', { className: 'how' });
  const start = h('div', { className: 'start' }, go, how), hint = h('div', { className: 'hint', hidden: true });
  const stage = h('div', { className: 'doom', tabIndex: -1 }, canvas, start, hint);
  root.append(h('style', {}, CSS), stage);

  let doom, ex, playing = false, ended = false, touch = win.matchMedia('(pointer: coarse)').matches && !win.matchMedia('(any-pointer: fine)').matches;
  const bold = t => h('b', {}, t);
  function explain() {
    how.replaceChildren(...(touch
      ? ['Left thumb ', bold('moves'), ', right thumb ', bold('turns'), '.' + (stage.clientHeight > stage.clientWidth ? ' Turn the phone sideways for a bigger picture.' : '')]
      : [bold('WASD'), ' or ', bold('arrows'), ' move, ', bold('mouse'), ' turns, ', bold('left click'), ' or ', bold('Ctrl'), ' fires, ',
        bold('right click'), ' or ', bold('E'), ' opens doors, ', bold('Shift'), ' runs, ', bold('1–7'), ' or wheel picks weapons, ', bold('Tab'), ' map, ', bold('Esc'), ' menu.']));
    if (!go.disabled) go.textContent = touch ? 'Tap to play' : 'Click to play';
  }

  // ---- sound
  let ac, master, musicGain, nextMusic = 0;
  const buffers = new Map(), chans = new Map(), now = () => win.performance.now();
  function openAudio() {
    if (!ac) {
      try {
        if (win.navigator.audioSession) win.navigator.audioSession.type = 'playback';
        ac = new (win.AudioContext || win.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
        musicGain = ac.createGain(); musicGain.gain.value = 2; musicGain.connect(master);
      } catch { ac = null; }
    }
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  }
  const sides = (vol, sep) => [(254 - sep) / 254 * vol / 127, sep / 254 * vol / 127];
  const sfx = {
    start(ch, pcm, rate, id, vol, sep) {
      sfx.stop(ch);
      const c = { end: now() + pcm.length / rate * 1000 };
      if (ac && ac.state === 'running') {
        let b = buffers.get(id);
        if (!b) { b = ac.createBuffer(1, pcm.length, rate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (pcm[i] - 128) / 128; buffers.set(id, b); }
        const [l, r] = sides(vol, sep);
        c.src = ac.createBufferSource(); c.src.buffer = b; c.l = ac.createGain(); c.r = ac.createGain();
        c.l.gain.value = l; c.r.gain.value = r;
        const m = ac.createChannelMerger(2); c.src.connect(c.l).connect(m, 0, 0); c.src.connect(c.r).connect(m, 0, 1); m.connect(master);
        c.src.onended = () => m.disconnect();
        c.src.start();
      }
      chans.set(ch, c);
    },
    set(ch, vol, sep) { const c = chans.get(ch); if (c && c.src) { const [l, r] = sides(vol, sep); c.l.gain.setTargetAtTime(l, ac.currentTime, 0.01); c.r.gain.setTargetAtTime(r, ac.currentTime, 0.01); } },
    stop(ch) { const c = chans.get(ch); if (c) { if (c.src) c.src.stop(); chans.delete(ch); } },
    playing(ch) { const c = chans.get(ch); return !!c && now() < c.end; },
  };
  function pumpMusic() {
    if (!ac || ac.state !== 'running') return;
    if (nextMusic < ac.currentTime) nextMusic = ac.currentTime + 0.05;
    while (nextMusic < ac.currentTime + 0.25) {
      const n = 2048, pcm = doom.music(n), b = ac.createBuffer(2, n, ac.sampleRate), l = b.getChannelData(0), r = b.getChannelData(1);
      for (let i = 0; i < n; i++) { l[i] = pcm[i * 2] / 32768; r[i] = pcm[i * 2 + 1] / 32768; }
      const s = ac.createBufferSource(); s.buffer = b; s.connect(musicGain); s.start(nextMusic); nextMusic += n / ac.sampleRate;
    }
  }

  // ---- saved games and settings
  const KEY = 'doom-svg:';
  const stored = (name, data) => {
    if (!/^\/\.(default\.cfg|savegame\/doomsav\d\.dsg)$/.test(name)) return;
    let s = ''; for (let i = 0; i < data.length; i++) s += String.fromCharCode(data[i]);
    try { win.localStorage.setItem(KEY + name, btoa(s)); } catch {}
  };
  function savedFiles() {
    const files = new Map();
    try {
      for (let i = 0; i < win.localStorage.length; i++) {
        const k = win.localStorage.key(i); if (!k.startsWith(KEY)) continue;
        const s = atob(win.localStorage.getItem(k)), data = Uint8Array.from(s, c => c.charCodeAt(0));
        files.set(k.slice(KEY.length), { data, size: data.length });
      }
    } catch {}
    return files;
  }

  // ---- engine
  let assets, endText;
  async function boot() {
    ended = false; endText = null;
    const files = savedFiles();
    files.set('/doom1.wad', { data: assets.wad, size: assets.wad.length });
    doom = await loadDoom(assets.wasm, files, { now, stored, sfx,
      sleep: ms => { const t = now() + ms; while (now() < t); }, endoom: b => { endText = b; } });
    ex = doom.ex; ex.start(0);
    if (ac) ex.music_rate(ac.sampleRate);
    paint();
  }
  function paint() {
    sg.putImageData(new ImageData(doom.pixels(), 320, 200), 0, 0);
    g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, W, H);
  }
  const state = () => ended || !ex ? 0 : ex.state();
  function engine(f) {                            // run engine code, handling quit and crashes
    if (ended) return;
    try { return f(); }
    catch (e) {
      ended = true; for (const ch of [...chans.keys()]) sfx.stop(ch);
      if (doc.pointerLockElement) doc.exitPointerLock();
      if (e instanceof Exit && e.code === 0) return endScreen();
      win.console.error(e, doom.err());
      message('Doom stopped: ' + (doom.err().trim().split('\n').pop() || e.message || e));
    }
  }
  function message(text) { start.hidden = false; go.disabled = false; go.textContent = 'Restart'; how.textContent = text; playing = false; hint.hidden = true; }
  function endScreen() {                          // the original DOS goodbye screen
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const cw = W / 80, ch = H / 25; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (endText) for (let i = 0; i < 2000; i++) {
      const c = endText[i * 2], a = endText[i * 2 + 1], x = i % 80 * cw, y = (i / 80 | 0) * ch;
      g.fillStyle = VGA[a >> 4 & 7]; g.fillRect(x, y, cw + 1, ch + 1);
      g.fillStyle = VGA[a & 15];
      if (c === 219) g.fillRect(x, y, cw + 1, ch + 1);
      else if (c === 220) g.fillRect(x, y + ch / 2, cw + 1, ch / 2 + 1);
      else if (c === 223) g.fillRect(x, y, cw + 1, ch / 2);
      else if (c > 32) { g.font = `bold ${ch * 0.72}px Consolas,"Courier New",monospace`; g.fillText(c < 127 ? String.fromCharCode(c) : CP437[c - 128] || ' ', x + cw / 2, y + ch / 2, cw * 1.1); }
    }
    playing = false; start.hidden = false; start.style.background = 'none'; hint.hidden = true;
    go.disabled = false; go.textContent = 'Play again'; how.textContent = '';
  }

  let buttons = 0, dx = 0, sentButtons = 0;
  function frame() {
    win.requestAnimationFrame(frame);
    if (!playing || ended) return;
    engine(() => {
      if (!(state() & 1) && dx || buttons !== sentButtons) {
        const turn = state() & 1 ? 0 : Math.trunc(dx); ex.mouse(buttons, turn); dx -= turn; sentButtons = buttons;
      }
      if (state() & 1) dx = 0;
      if (ex.tick()) paint();
      pumpMusic();
    });
    if (ended) return;
    const s = state(), locked = doc.pointerLockElement === stage;
    const tip = !(s & 6) && !(s & 1) ? (touch ? 'Tap a button for the menu' : 'Press any key for the menu')
      : !touch && (s & 7) === 6 && !locked ? 'Click to turn with the mouse' : '';
    if (hint.textContent !== tip) hint.textContent = tip;
    hint.hidden = !tip;
    if (touch) touchLabels(s);
  }

  // ---- keyboard
  const held = new Map();
  const press = (id, game, raw = game) => engine(() => { release(id); held.set(id, ex.press(game, raw, raw)); });
  const release = id => { const c = held.get(id); if (c !== undefined) { held.delete(id); engine(() => ex.release(c)); } };
  const releaseAll = () => { for (const id of [...held.keys()]) release(id); buttons = 0; };
  const tap = (code, raw = code) => { press('tap', code, raw); release('tap'); };
  let lastEsc = 0;
  win.addEventListener('keydown', e => {
    if (/^F1[12]$/.test(e.code) || e.metaKey || e.ctrlKey && e.shiftKey && /^Key/.test(e.code) && !playing) return;
    if (!playing) { if ((e.code === 'Enter' || e.code === 'Space') && !go.disabled) { e.preventDefault(); if (!e.repeat) begin(); } return; }
    e.preventDefault();
    if (e.repeat && !(state() & 1)) return;
    let [game, raw] = KEYS[e.code] || [];
    if (e.key.length === 1 && e.key > ' ' && e.key < '\x7f') { raw = e.key.toLowerCase().charCodeAt(0); game = game || raw; }
    else if (!game && /^(Key|Digit|Numpad\d)/.test(e.code)) game = raw = e.code.slice(-1).toLowerCase().charCodeAt(0);
    if (/^Digit/.test(e.code) && !(state() & 16)) game = e.code.charCodeAt(5);
    if (!game) return;
    if (game === K.esc) lastEsc = now();
    press(e.code, game, raw || game);
  });
  win.addEventListener('keyup', e => release(e.code));
  win.addEventListener('blur', releaseAll);

  // ---- mouse
  const lock = () => { try { const p = stage.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {} };
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('mousedown', e => {
    if (!playing || touch) return;
    e.preventDefault(); stage.focus();
    if (doc.pointerLockElement !== stage) { lock(); if ((state() & 3) === 3) tap(K.esc); return; }
    buttons |= [1, 4, 2][e.button] || 0;
  });
  win.addEventListener('mouseup', e => { buttons &= ~([1, 4, 2][e.button] || 0); });
  win.addEventListener('mousemove', e => { if (doc.pointerLockElement === stage) dx += e.movementX * 4; });
  stage.addEventListener('wheel', e => { e.preventDefault(); if (playing && !(state() & 1) && e.deltaY) tap(e.deltaY < 0 ? K.prev : K.next); }, { passive: false });
  doc.addEventListener('pointerlockchange', () => {
    if (doc.pointerLockElement || !playing) return;
    releaseAll();                                 // Esc frees the mouse without reaching us as a key
    if (now() - lastEsc > 200 && (state() & 2) && !(state() & 1 && !doc.hasFocus())) tap(K.esc);
  });

  // ---- touch
  const pad = h('div', { className: 'pad' }, h('div', { className: 'nub' })), look = h('div', { className: 'look' });
  const B = Object.fromEntries(['fire', 'use', 'gun', 'map', 'menu'].map(n => [n, h('div', { className: 'btn ' + n })]));
  const pads = h('div', { hidden: true }, look, pad, ...Object.values(B));
  stage.insertBefore(pads, start);
  let labels = '';
  function touchLabels(s) {
    const m = s & 8 ? 'Yes,No' : s & 1 ? 'Select,Back' : 'Fire,Use';
    if (m === labels) return; labels = m;
    [B.fire.textContent, B.use.textContent] = m.split(',');
    B.gun.textContent = 'Gun'; B.map.textContent = 'Map'; B.menu.textContent = 'Menu';
  }
  const drag = (el, down, move, up) => {
    const ids = new Map();
    el.addEventListener('touchstart', e => { e.preventDefault(); if (!playing) return; openAudio(); for (const t of e.changedTouches) { ids.set(t.identifier, t.clientX); el.classList.add('on'); if (down) down(t); } }, { passive: false });
    el.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (ids.has(t.identifier)) { if (move) move(t, t.clientX - ids.get(t.identifier)); ids.set(t.identifier, t.clientX); } }, { passive: false });
    for (const type of ['touchend', 'touchcancel']) el.addEventListener(type, e => { e.preventDefault(); for (const t of e.changedTouches) if (ids.delete(t.identifier) && !ids.size) { el.classList.remove('on'); if (up) up(); } }, { passive: false });
  };
  const turn = (t, d) => { if (!(state() & 1)) dx += d * 12; };
  drag(look, null, turn);
  drag(B.fire, () => {
    const s = state();
    if (s & 8) return tap(121);
    if (s & 32) for (const c of 'my save') tap(c.charCodeAt(0));
    if (s & 1) tap(K.enter); else press('t-fire', K.fire);
  }, turn, () => release('t-fire'));
  drag(B.use, () => { const s = state(); if (s & 8) tap(110); else if (s & 16) tap(K.esc); else if (s & 1) tap(K.back); else press('t-use', K.use); }, null, () => release('t-use'));
  drag(B.gun, () => { if (!(state() & 1)) tap(K.next); });
  drag(B.map, () => { if (!(state() & 1)) tap(K.tab); });
  drag(B.menu, () => tap(K.esc));
  const nub = pad.firstChild; let menuStep = 0;
  const hold = (id, on, code) => { if (on && !held.has(id)) press(id, code); else if (!on) release(id); };
  const stick = t => {
    const r = pad.getBoundingClientRect(); let x = (t.clientX - r.left) / r.width * 2 - 1, y = (t.clientY - r.top) / r.height * 2 - 1;
    const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    nub.style.left = 50 + x * 30 + '%'; nub.style.top = 50 + y * 30 + '%';
    if (state() & 1) {                            // in menus each push is one step
      const dir = len < 0.4 ? 0 : Math.abs(y) > Math.abs(x) ? (y < 0 ? K.up : K.down) : (x < 0 ? K.left : K.right);
      if (dir && dir !== menuStep) tap(dir); menuStep = dir; return;
    }
    hold('t-run', len > 0.85, K.shift);
    hold('t-up', y < -0.3, K.up); hold('t-down', y > 0.3, K.down); hold('t-left', x < -0.35, K.strafeL); hold('t-right', x > 0.35, K.strafeR);
  };
  drag(pad, stick, stick, () => { nub.style.left = nub.style.top = '50%'; menuStep = 0; for (const id of ['run', 'up', 'down', 'left', 'right']) release('t-' + id); });
  win.addEventListener('touchstart', () => { if (!touch) { touch = true; explain(); layout(); } }, { passive: true });

  // ---- layout
  const place = (e, x, y, w, hh = w) => Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
  function layout() {
    const w = stage.clientWidth, hh = stage.clientHeight; if (!w || !hh) return;
    const tall = touch && hh > w, cw = Math.min(w, hh * 4 / 3), ch = cw * 3 / 4, x = (w - cw) / 2, y = tall ? Math.min(hh * 0.08, Math.max(0, hh - ch - 300 * Math.max(1, w / 460))) : (hh - ch) / 2;
    place(canvas, x, y, cw, ch); place(start, touch ? 0 : x, y, touch ? w : cw, tall ? ch + ch * 0.45 : ch);
    pads.hidden = !touch; if (!touch) return;
    touchLabels(state());
    // phones lay out a bare SVG on a wide virtual page; k undoes that shrinking
    const k = Math.max(1, w / Math.max(320, tall ? Math.min(win.screen.width, win.screen.height) : Math.max(win.screen.width, win.screen.height)));
    pads.style.fontSize = how.style.fontSize = 15 * k + 'px'; go.style.fontSize = 28 * k + 'px';
    const u = tall ? Math.min(w, 460 * k) : Math.min(hh * 1.1, 420 * k), P = u * 0.36, F = u * 0.25, S = Math.max(46 * k, u * 0.15), m = (tall ? 18 : 22) * k;
    const base = tall ? Math.min(hh - 40 * k, y + ch + S + 60 * k + P) : hh - 26;
    place(look, w * 0.45, tall ? y : 0, w * 0.55, hh - (tall ? y : 0));
    place(pad, m, base - P, P);
    place(B.fire, w - m - F, base - F - (tall ? P * 0.15 : 0), F);
    place(B.use, tall ? w - m - F - S - 16 * k : w - m - F * 0.5 - S / 2, tall ? base - S : base - F - S - 14, S);
    const top = tall ? y + ch + 16 : 14;
    place(B.menu, m, top, S);
    if (tall) { place(B.map, m + S + 14 * k, top, S); place(B.gun, w - m - S, top, S); }
    else { place(B.map, m, top + S + 10, S); place(B.gun, w - m - S, top, S); }
  }
  new win.ResizeObserver(layout).observe(stage);

  // ---- starting, pausing, leaving
  async function begin() {
    openAudio(); if (!touch) lock();
    if (ended) { go.disabled = true; await boot(); }
    if (ac) ex.music_rate(ac.sampleRate);
    start.hidden = true; start.style.background = ''; playing = true; stage.focus();
  }
  go.addEventListener('click', begin);
  const keep = () => { if (playing && !ended) engine(() => ex.save_config()); };
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) { releaseAll(); keep(); if (ac) ac.suspend(); } else if (ac && playing) ac.resume().catch(() => {});
  });
  win.addEventListener('pagehide', keep);
  win.addEventListener('beforeunload', e => { if (playing && (state() & 2)) e.preventDefault(); });   // Ctrl+W is fire + forward

  explain(); layout(); stage.focus();
  (async () => {
    try {
      assets = await getAssets(t => { go.textContent = t; });
      await boot(); go.disabled = false; explain(); layout(); win.requestAnimationFrame(frame);
    } catch (e) { win.console.error(e); go.textContent = 'Could not start'; how.textContent = 'This browser may be too old to run it (' + (e.message || e) + '). Try an up-to-date Chrome, Edge, Firefox or Safari.'; }
  })();
}
