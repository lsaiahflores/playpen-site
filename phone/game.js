/* NEKODE, the two-tone space game for while the computer is off. Generated from Playpen src/main/phoneGame.js. */
window.__PN_NEKODE=[".#.....#....","###...###...","####.####...","#########...","##.###.##...","##.###.####.","#########.#.","##########..","#########...",".#.#.#.#....",".#.#.#.#....",".#.#.#.#...."];window.__PN_SHIPS=[["..#.....#..","...#...#...","..#######..",".##.###.##.","###########","#.#######.#","#.#.....#.#","...##.##..."],["..#.....#..","#..#...#..#","#.#######.#","###.###.###","###########",".#########.","..#.....#..",".#.......#."]];(function nekodeGame() {
  const SPRITE = window.__PN_NEKODE, SHIPS = window.__PN_SHIPS;
  let host = null, cv = null, ctx = null, raf = 0, last = 0, W = 0, H = 0, dpr = 1;
  let st = null, targetX = null, keys = { l: false, r: false }, fg = '#fff', bg = '#000';
  let best = 0;
  try { best = Number(localStorage.getItem('pp_nekode_best')) || 0; } catch { best = 0; }

  // (2026-11-29) simple sounds, made on the phone (no files): little square-wave blips to match the two-tone look.
  // A phone only lets a page make sound after a tap, so the sound starts on the first tap. Off/on is remembered.
  let ac = null, muted = false;
  try { muted = localStorage.getItem('pp_nekode_mute') === '1'; } catch { muted = false; }
  function audio() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) { try { ac = new A(); } catch { ac = null; } } }
    if (ac && ac.state === 'suspended') { try { ac.resume(); } catch { /* not allowed yet */ } }
    return ac;
  }
  const live = () => !muted && ac && ac.state === 'running';
  function tone(f0, f1, dur, vol, type, at) {
    if (!live()) return;
    const t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  let hiss = null;
  function noise(dur, vol) {
    if (!live()) return;
    if (!hiss) { hiss = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
    s.buffer = hiss; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g); g.connect(ac.destination); s.start(t); s.stop(t + dur);
  }
  const sfx = {
    shot: () => tone(1200, 600, 0.04, 0.018),                                      // NEKODE fires a lot: very soft
    chip: () => tone(500, 300, 0.05, 0.03),                                        // a big rock, cracked
    pop: () => { noise(0.12, 0.07); tone(260, 90, 0.12, 0.035); },                 // a rock breaks
    boom: () => { noise(0.28, 0.1); tone(180, 45, 0.28, 0.05); },                  // a big rock breaks
    ship: () => { tone(660, 1320, 0.07, 0.045); tone(990, 1980, 0.08, 0.035, 'square', 0.07); },   // a bad ship
    hit: () => { noise(0.3, 0.09); tone(320, 55, 0.4, 0.07, 'sawtooth'); },         // NEKODE is hit
    start: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.08, 0.045, 'square', i * 0.08)),
    over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.15, 0.055, 'square', i * 0.16))
  };
  function toggleSound() {
    muted = !muted;
    try { localStorage.setItem('pp_nekode_mute', muted ? '1' : '0'); } catch { /* private mode */ }
    if (!muted) { audio(); tone(784, 784, 0.07, 0.04); }
  }
  // the switch: a small spot under the score, top left
  const soundBox = () => ({ x: 6, y: 30, w: 92, h: 26 });

  const rnd = (a, b) => a + Math.random() * (b - a);
  function colors() {
    const cs = getComputedStyle(document.body);
    fg = (cs.getPropertyValue('--ink') || '').trim() || '#fff';
    bg = (cs.getPropertyValue('--bg') || '').trim() || '#000';
  }
  function size() {
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(200, r.width); H = Math.max(240, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const px = () => Math.max(3, Math.round(Math.min(W, 480) / 90));   // one sprite pixel, in CSS px
  function fresh(mode) {
    const p = px();
    st = { mode, t: 0, score: 0, lives: 3, inv: 0, fireT: 0, spawnT: 1.2, shipT: 6, p,
      me: { x: W / 2, y: H - 12 * p - 24, w: 12 * p, h: 12 * p },
      shots: [], bombs: [], rocks: [], ships: [], bits: [],
      stars: Array.from({ length: 40 }, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(10, 40), s: Math.random() < 0.2 ? 2 : 1 })) };
  }
  function rock(big, x, y) {
    const r = big ? rnd(18, 26) : rnd(9, 13);
    const n = 9, pts = Array.from({ length: n }, () => rnd(0.72, 1.08));
    return { x: x == null ? rnd(r, W - r) : x, y: y == null ? -r : y, r, big, pts, rot: rnd(0, 6.3), vr: rnd(-1.4, 1.4),
      vx: rnd(-30, 30), vy: rnd(40, 70) + st.t * 1.1, hp: big ? 2 : 1 };
  }
  function ship() { const p = st.p * 0.8; return { x: rnd(40, W - 40), y: -30, w: 11 * p, h: 8 * p, p, ph: rnd(0, 6.3), vy: rnd(28, 40) + st.t * 0.6, fireT: rnd(1, 2.4), f: 0 }; }
  function burst(x, y, n) { for (let i = 0; i < n; i++) st.bits.push({ x, y, vx: rnd(-120, 120), vy: rnd(-120, 120), life: rnd(0.25, 0.6) }); }

  function drawGrid(grid, x, y, p) {
    ctx.fillStyle = fg;
    for (let j = 0; j < grid.length; j++) for (let i = 0; i < grid[j].length; i++) if (grid[j][i] === '#') ctx.fillRect(Math.round(x + i * p), Math.round(y + j * p), p, p);
  }
  function text(s, x, y, sz, align) {
    ctx.fillStyle = fg; ctx.font = '700 ' + sz + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  }

  function step(dt) {
    st.t += dt;
    for (const s of st.stars) { s.y += s.v * dt; if (s.y > H) { s.y = 0; s.x = rnd(0, W); } }
    if (st.mode !== 'play') return;
    const me = st.me;
    // move: toward the finger, or with the keys
    if (targetX != null) me.x += (targetX - me.x) * Math.min(1, dt * 12);
    if (keys.l) me.x -= 260 * dt; if (keys.r) me.x += 260 * dt;
    me.x = Math.max(me.w / 2, Math.min(W - me.w / 2, me.x));
    // NEKODE fires on its own
    st.fireT -= dt;
    if (st.fireT <= 0) { st.fireT = Math.max(0.16, 0.3 - st.t * 0.002); st.shots.push({ x: me.x - st.p * 0.5, y: me.y - 4 }); sfx.shot(); }
    for (const b of st.shots) b.y -= 520 * dt;
    st.shots = st.shots.filter((b) => b.y > -10);
    // asteroids, and now and then a little bad ship
    st.spawnT -= dt;
    if (st.spawnT <= 0) { st.spawnT = Math.max(0.45, 1.5 - st.t * 0.012) * rnd(0.7, 1.3); st.rocks.push(rock(Math.random() < 0.55)); }
    st.shipT -= dt;
    if (st.shipT <= 0) { st.shipT = Math.max(2.2, 7 - st.t * 0.05) * rnd(0.7, 1.2); st.ships.push(ship()); }
    for (const r of st.rocks) { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += r.vr * dt; if (r.x < r.r || r.x > W - r.r) r.vx *= -1; }
    for (const s of st.ships) {
      s.y += s.vy * dt; s.ph += dt * 2.2; s.x += Math.sin(s.ph) * 70 * dt; s.f += dt;
      s.fireT -= dt;
      if (s.fireT <= 0 && s.y > 10 && s.y < H * 0.7) { s.fireT = rnd(1.4, 2.6); st.bombs.push({ x: s.x, y: s.y + s.h / 2, vx: (me.x - s.x) * 0.25 }); }
    }
    for (const b of st.bombs) { b.y += 230 * dt; b.x += b.vx * dt; }
    // hits
    for (const b of st.shots) {
      for (const r of st.rocks) if (!b.gone && !r.gone && Math.hypot(b.x - r.x, b.y - r.y) < r.r) {
        b.gone = true; r.hp -= 1;
        if (r.hp > 0) sfx.chip();
        if (r.hp <= 0) {
          r.gone = true; burst(r.x, r.y, r.big ? 12 : 7); st.score += r.big ? 20 : 50;
          if (r.big) sfx.boom(); else sfx.pop();
          if (r.big) { const a = rock(false, r.x - 6, r.y), c = rock(false, r.x + 6, r.y); a.vx = -rnd(40, 80); c.vx = rnd(40, 80); st.rocks.push(a, c); }
        }
      }
      for (const s of st.ships) if (!b.gone && !s.gone && Math.abs(b.x - s.x) < s.w / 2 && Math.abs(b.y - s.y) < s.h / 2) { b.gone = true; s.gone = true; burst(s.x, s.y, 14); st.score += 100; sfx.ship(); }
    }
    st.shots = st.shots.filter((b) => !b.gone);
    const hitMe = (x, y, r) => Math.abs(x - me.x) < me.w * 0.42 + r && Math.abs(y - (me.y + me.h / 2)) < me.h * 0.42 + r;
    if (st.inv <= 0) {
      let hit = false;
      for (const r of st.rocks) if (!r.gone && hitMe(r.x, r.y, r.r * 0.7)) { r.gone = true; hit = true; burst(r.x, r.y, 8); }
      for (const s of st.ships) if (!s.gone && hitMe(s.x, s.y, s.w * 0.3)) { s.gone = true; hit = true; burst(s.x, s.y, 10); }
      for (const b of st.bombs) if (!b.gone && hitMe(b.x, b.y, 2)) { b.gone = true; hit = true; }
      if (hit) {
        st.lives -= 1; st.inv = 1.6; burst(me.x, me.y + me.h / 2, 18);
        try { if (navigator.vibrate) navigator.vibrate(60); } catch { /* not every phone */ }
        if (st.lives > 0) sfx.hit();
        if (st.lives <= 0) {
          st.mode = 'over'; sfx.over();
          if (st.score > best) { best = st.score; try { localStorage.setItem('pp_nekode_best', String(best)); } catch { /* private mode */ } }
        }
      }
    } else st.inv -= dt;
    st.rocks = st.rocks.filter((r) => !r.gone && r.y < H + 40);
    st.ships = st.ships.filter((s) => !s.gone && s.y < H + 40);
    st.bombs = st.bombs.filter((b) => !b.gone && b.y < H + 10);
    for (const b of st.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    st.bits = st.bits.filter((b) => b.life > 0);
  }

  function draw() {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = fg;
    for (const s of st.stars) { ctx.globalAlpha = 0.45; ctx.fillRect(s.x, s.y, s.s, s.s); }
    ctx.globalAlpha = 1;
    const p = st.p, me = st.me;
    if (st.mode === 'play' || st.mode === 'over') {
      for (const b of st.shots) ctx.fillRect(Math.round(b.x), Math.round(b.y), Math.max(2, p - 1), p * 2);
      for (const b of st.bombs) { ctx.fillRect(Math.round(b.x - 2), Math.round(b.y), 4, 4); ctx.fillRect(Math.round(b.x - 1), Math.round(b.y - 4), 2, 4); }
      ctx.strokeStyle = fg; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      for (const r of st.rocks) {
        ctx.beginPath();
        r.pts.forEach((k, i) => { const a = r.rot + (i / r.pts.length) * Math.PI * 2; const x = r.x + Math.cos(a) * r.r * k, y = r.y + Math.sin(a) * r.r * k; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath(); ctx.stroke();
        if (r.big && r.hp < 2) { ctx.beginPath(); ctx.moveTo(r.x - r.r * 0.3, r.y - r.r * 0.2); ctx.lineTo(r.x + r.r * 0.1, r.y + r.r * 0.1); ctx.lineTo(r.x + r.r * 0.35, r.y - r.r * 0.05); ctx.stroke(); }
      }
      for (const s of st.ships) drawGrid(SHIPS[Math.floor(s.f * 3) % 2], s.x - s.w / 2, s.y - s.h / 2, s.p);
      for (const b of st.bits) { ctx.globalAlpha = Math.max(0, b.life * 2); ctx.fillRect(b.x, b.y, 2, 2); }
      ctx.globalAlpha = 1;
      if (st.mode === 'play' && !(st.inv > 0 && Math.floor(st.inv * 10) % 2)) drawGrid(SPRITE, me.x - me.w / 2, me.y, p);
      // score, best, and lives as little NEKODE heads
      text(String(st.score).padStart(5, '0'), 14, 22, 15, 'left');
      text('BEST ' + String(best).padStart(5, '0'), W / 2, 22, 12);
      for (let i = 0; i < st.lives; i++) drawGrid(SPRITE.slice(0, 5), W - 18 - (i + 1) * 9 * 2 - i * 4, 14, 2);
    }
    // the sound switch, on every screen: SOUND ON / SOUND OFF (struck through)
    const sb = soundBox();
    text(muted ? 'SOUND OFF' : 'SOUND ON', sb.x + 8, sb.y + 17, 11, 'left');
    if (muted) ctx.fillRect(sb.x + 8, sb.y + 12, 66, 1);
    if (st.mode === 'title') {
      const bob = Math.sin(st.t * 3) * 4;
      drawGrid(SPRITE, W / 2 - 6 * p * 1.6, H * 0.36 + bob, Math.round(p * 1.6));
      text('NEKODE', W / 2, H * 0.36 + 12 * p * 1.6 + 30, 22);
      text('TAP TO PLAY', W / 2, H * 0.36 + 12 * p * 1.6 + 62, 13);
      if (best) text('BEST ' + best, W / 2, H * 0.36 + 12 * p * 1.6 + 86, 12);
    }
    if (st.mode === 'over') {
      text('GAME OVER', W / 2, H * 0.42, 24);
      text('TAP TO PLAY AGAIN', W / 2, H * 0.42 + 34, 13);
    }
  }

  function loop(ts) {
    if (!cv) return;
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016); last = ts;
    step(dt); draw();
    raf = requestAnimationFrame(loop);
  }
  const point = (e) => { const r = cv.getBoundingClientRect(); return e.clientX - r.left; };
  const pointY = (e) => { const r = cv.getBoundingClientRect(); return e.clientY == null ? -1 : e.clientY - r.top; };
  function down(e) {
    e.preventDefault();
    audio();   // the first tap is what lets a phone make sound
    const sb = soundBox(), x = point(e), y = pointY(e);
    if (x >= sb.x && x <= sb.x + sb.w && y >= sb.y && y <= sb.y + sb.h) { toggleSound(); return; }
    if (st.mode !== 'play') { fresh('play'); sfx.start(); }
    targetX = x;
  }
  function move(e) { if (e.buttons || e.pointerType === 'touch') targetX = point(e); }
  function up() { targetX = null; }
  function key(e, on) {
    if (on) audio();
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = on;
    else if (e.key === 'ArrowRight' || e.key === 'd') keys.r = on;
    else if (on && (e.key === ' ' || e.key === 'Enter') && st.mode !== 'play') { fresh('play'); sfx.start(); }
    else if (on && (e.key === 'm' || e.key === 'M')) toggleSound();
    else return;
    e.preventDefault();
  }
  const kd = (e) => key(e, true), ku = (e) => key(e, false);
  const vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (cv && !raf) { last = 0; raf = requestAnimationFrame(loop); } };

  function start(where) {
    stop();
    host = where; colors();
    cv = document.createElement('canvas');
    cv.className = 'pn-game'; cv.setAttribute('aria-label', 'NEKODE game: drag to move, NEKODE fires on its own');
    host.appendChild(cv);
    ctx = cv.getContext('2d');
    size(); fresh('title');
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up); window.addEventListener('resize', size);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    document.addEventListener('visibilitychange', vis);
    last = 0; raf = requestAnimationFrame(loop);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('pointerup', up); window.removeEventListener('resize', size);
    window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
    document.removeEventListener('visibilitychange', vis);
    if (cv) cv.remove();
    cv = null; ctx = null; host = null;
  }
  // _state / _tick / _tap: for tests (play it frame by frame without a screen)
  window.PNGame = { start, stop, running: () => !!cv, _state: () => st, _tick: (dt) => { step(dt); draw(); }, _tap: (x, y) => down({ preventDefault() {}, clientX: x, clientY: y }), _aim: (x) => { targetX = x; }, _muted: () => muted };
})();
