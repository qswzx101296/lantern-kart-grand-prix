// Lantern Kart Grand Prix — an original top-down kart racer set at a night
// market festival. Eight karts, three laps, item boxes that grant a lantern
// boost, a bubble shield or a soap slick to drop behind you. Canvas 2D,
// keyboard + mouse, synthesized WebAudio, no assets and no network.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

// ---------- deterministic RNG (seeded for staged screenshots) ----------
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }

// ---------- track: a closed Catmull-Rom loop through festival grounds ----------
const CTRL = [
  [0, -820], [520, -780], [880, -520], [760, -160], [980, 180], [820, 560],
  [420, 700], [120, 470], [-180, 720], [-620, 640], [-900, 300], [-720, -60],
  [-980, -420], [-640, -760], [-300, -560],
];
const SAMPLES = 900, TRACK_HALF = 118;
const center = [], tang = [], norm = [];
for (let i = 0; i < SAMPLES; i++) {
  const t = (i / SAMPLES) * CTRL.length, k = Math.floor(t), f = t - k;
  const p0 = CTRL[(k + CTRL.length - 1) % CTRL.length], p1 = CTRL[k % CTRL.length];
  const p2 = CTRL[(k + 1) % CTRL.length], p3 = CTRL[(k + 2) % CTRL.length];
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  center.push({ x: cr(p0[0], p1[0], p2[0], p3[0]), y: cr(p0[1], p1[1], p2[1], p3[1]) });
}
for (let i = 0; i < SAMPLES; i++) {
  const a = center[(i + SAMPLES - 1) % SAMPLES], b = center[(i + 1) % SAMPLES];
  const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1;
  tang.push({ x: dx / m, y: dy / m }); norm.push({ x: -dy / m, y: dx / m });
}
const at = (i, off) => { const j = ((i % SAMPLES) + SAMPLES) % SAMPLES;
  return { x: center[j].x + norm[j].x * off, y: center[j].y + norm[j].y * off }; };
const headingAt = (i) => Math.atan2(tang[((i % SAMPLES) + SAMPLES) % SAMPLES].y, tang[((i % SAMPLES) + SAMPLES) % SAMPLES].x);

// scenery placed once, off the racing surface
const lanterns = [], trees = [], stalls = [];
for (let i = 0; i < SAMPLES; i += 18) {
  for (const side of [-1, 1]) {
    const p = at(i + (side > 0 ? 9 : 0), side * (TRACK_HALF + 34));
    lanterns.push({ x: p.x, y: p.y, hue: [18, 42, 350, 160, 200][Math.floor(rnd() * 5)], r: rr(9, 14) });
  }
}
for (let n = 0; n < 130; n++) {
  const x = rr(-1250, 1250), y = rr(-1050, 950);
  if (center.some((c) => Math.hypot(c.x - x, c.y - y) < TRACK_HALF + 70)) continue;
  trees.push({ x, y, r: rr(22, 46), tone: rr(0, 1) });
}
for (let n = 0; n < 26; n++) {
  const i = Math.floor(rnd() * SAMPLES), side = rnd() < 0.5 ? -1 : 1;
  const p = at(i, side * (TRACK_HALF + rr(105, 150)));
  stalls.push({ x: p.x, y: p.y, a: headingAt(i), hue: [350, 18, 42, 190, 150][Math.floor(rnd() * 5)] });
}

// ---------- racers ----------
const RACERS = [
  { name: 'YOU', color: '#ffd23f', dark: '#c78f00', skill: 1 },
  { name: 'MISO', color: '#ff5d73', dark: '#b02a3e', skill: 0.965 },
  { name: 'PICO', color: '#4cc9f0', dark: '#1d7ea6', skill: 0.95 },
  { name: 'JUNIPER', color: '#7bd88a', dark: '#2f7d43', skill: 0.94 },
  { name: 'COBALT', color: '#6c7bff', dark: '#3542b8', skill: 0.93 },
  { name: 'PEPPER', color: '#ff8c42', dark: '#b3541e', skill: 0.915 },
  { name: 'WILLOW', color: '#c77dff', dark: '#7b3fb8', skill: 0.90 },
  { name: 'BISCUIT', color: '#f4ead5', dark: '#a98f5f', skill: 0.885 },
];
const LAPS = 3;
const ITEMS = ['boost', 'shield', 'soap'];
const ITEM_LABEL = { boost: 'LANTERN BOOST', shield: 'BUBBLE SHIELD', soap: 'SOAP SLICK' };

const S = {
  mode: 'title', // title | countdown | race | finish
  t: 0, raceTime: 0, countdown: 0, message: '', messageT: 0,
  karts: [], boxes: [], slicks: [], sparks: [], confetti: [],
  playerLap: 1, playerPos: 8, finishedAt: 0, results: [], shake: 0,
};
function makeKart(def, gridIdx) {
  const row = Math.floor(gridIdx / 2), col = gridIdx % 2;
  const idx = SAMPLES - 26 - row * 16;
  const p = at(idx, col === 0 ? -52 : 52);
  return {
    ...def, x: p.x, y: p.y, angle: headingAt(idx), speed: 0, idx,
    lap: 1, progress: idx - SAMPLES, total: idx - SAMPLES, finished: false, finishTime: 0,
    item: null, boostT: 0, shieldT: 0, spinT: 0, lane: rr(-58, 58), wob: rr(0, 6.28),
    aiItemT: rr(3, 9), offroad: false, bestLap: 0, lapStart: 0, isPlayer: gridIdx === 7,
  };
}
function resetRace() {
  // player starts last on the grid: crossing first has to be earned
  const order = [...RACERS.slice(1), RACERS[0]];
  S.karts = order.map((d, i) => makeKart(d, i));
  S.boxes = [];
  for (const base of [140, 330, 520, 700, 845]) {
    for (const off of [-62, 0, 62]) S.boxes.push({ idx: base, off, ...at(base, off), active: true, respawn: 0 });
  }
  S.slicks = []; S.sparks = []; S.confetti = [];
  S.raceTime = 0; S.playerLap = 1; S.playerPos = 8; S.results = [];
  S.message = ''; S.messageT = 0; S.shake = 0; S.autopilot = false;
}
resetRace();
const player = () => S.karts.find((k) => k.isPlayer);

// ---------- audio: tiny synthesized kit ----------
let AC = null, engineOsc = null, engineGain = null;
function audio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(lp).connect(engineGain).connect(AC.destination); engineOsc.start();
  } catch { AC = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0, delay = 0) {
  if (!AC) return;
  const t0 = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
const sfx = {
  count: (go) => tone(go ? 880 : 440, go ? 0.5 : 0.18, 'square', 0.14),
  pickup: () => { tone(740, 0.12, 'triangle', 0.18); tone(1180, 0.16, 'triangle', 0.16, 0, 0.08); },
  boost: () => tone(300, 0.55, 'sawtooth', 0.12, 700),
  shield: () => tone(520, 0.3, 'sine', 0.16, 320),
  soap: () => tone(900, 0.25, 'sine', 0.12, -650),
  spin: () => tone(700, 0.5, 'square', 0.1, -520),
  lap: () => { tone(660, 0.14, 'triangle', 0.18); tone(990, 0.2, 'triangle', 0.18, 0, 0.12); },
  bump: () => tone(120, 0.12, 'square', 0.12, -40),
  finish: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.2, 0, i * 0.14)),
};

// ---------- input ----------
const keys = new Set();
let mouse = { x: 0, y: 0, down: false };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase()); audio();
  if (e.key === ' ' || e.key.toLowerCase() === 'e') useItem(player());
  if (e.key === 'Enter') primaryAction();
  if (e.key.toLowerCase() === 'r' && S.mode !== 'title') startCountdown();
  if (e.key.toLowerCase() === 'm') toggleMute();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('pointerdown', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.down = true; audio();
  if (S.mode === 'title' || S.mode === 'finish') primaryAction();
  else if (e.button === 2) useItem(player());
});
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
let muted = false;
function toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; }
function primaryAction() {
  audio();
  if (S.mode === 'title' || S.mode === 'finish') startCountdown();
}
function startCountdown() {
  resetRace(); S.mode = 'countdown'; S.countdown = 3.6; S.lastCount = 4;
  announce('On the grid — three laps, eight karts.');
}
function announce(text) { statusEl.textContent = text; }
function flash(text) { S.message = text; S.messageT = 2.2; announce(text); }

// ---------- race logic ----------
function nearestIdx(k) {
  // search a window around the kart's last index: cheap and stable
  let best = k.idx, bd = Infinity;
  for (let d = -40; d <= 40; d++) {
    const j = ((k.idx + d) % SAMPLES + SAMPLES) % SAMPLES;
    const dx = center[j].x - k.x, dy = center[j].y - k.y, dist = dx * dx + dy * dy;
    if (dist < bd) { bd = dist; best = j; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}
function useItem(k) {
  if (!k || !k.item || S.mode !== 'race' || k.spinT > 0) return;
  const item = k.item; k.item = null;
  if (item === 'boost') { k.boostT = 1.6; if (k.isPlayer) sfx.boost(); }
  if (item === 'shield') { k.shieldT = 6; if (k.isPlayer) sfx.shield(); }
  if (item === 'soap') {
    S.slicks.push({ x: k.x - Math.cos(k.angle) * 34, y: k.y - Math.sin(k.angle) * 34, life: 14, owner: k.name });
    if (k.isPlayer) sfx.soap();
  }
  if (k.isPlayer) flash(ITEM_LABEL[item] + '!');
}
function spinOut(k) {
  if (k.shieldT > 0) { k.shieldT = 0; burst(k.x, k.y, '#9be7ff', 16); if (k.isPlayer) flash('SHIELD SAVED YOU!'); return; }
  k.spinT = 1.15; k.speed *= 0.25;
  burst(k.x, k.y, '#ffffff', 14);
  if (k.isPlayer) { sfx.spin(); S.shake = 7; flash('SOAP! YOU SPUN OUT!'); }
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, sp = rr(40, 220);
    S.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rr(0.3, 0.8), color, r: rr(2, 5) });
  }
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function driveKart(k, dt, steer, throttle, brake) {
  const maxSpeed = (k.isPlayer ? 468 : 468 * k.skill) * (k.boostT > 0 ? 1.42 : 1) * (k.offroad ? 0.52 : 1);
  if (k.spinT > 0) {
    k.spinT -= dt; k.angle += dt * 9; k.speed *= Math.pow(0.12, dt);
  } else {
    const grip = Math.min(1, Math.abs(k.speed) / 130);
    k.angle += steer * 2.55 * grip * dt * (k.speed < 0 ? -1 : 1);
    if (throttle) k.speed += (k.boostT > 0 ? 520 : 330) * dt;
    if (brake) k.speed -= 430 * dt;
  }
  k.speed -= k.speed * (throttle ? 0.32 : 0.85) * dt;
  k.speed = Math.max(-130, Math.min(maxSpeed, k.speed));
  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;
  k.boostT = Math.max(0, k.boostT - dt);
  k.shieldT = Math.max(0, k.shieldT - dt);
  if (k.boostT > 0 && rnd() < 0.75) {
    S.sparks.push({ x: k.x - Math.cos(k.angle) * 26, y: k.y - Math.sin(k.angle) * 26,
      vx: -Math.cos(k.angle) * 160 + rr(-30, 30), vy: -Math.sin(k.angle) * 160 + rr(-30, 30),
      life: 0.35, color: rnd() < 0.5 ? '#ffb703' : '#ff6d00', r: rr(4, 8) });
  }
}

function updateKart(k, dt) {
  const near = nearestIdx(k);
  let delta = near.idx - k.idx;
  if (delta > SAMPLES / 2) delta -= SAMPLES;
  if (delta < -SAMPLES / 2) delta += SAMPLES;
  k.idx = near.idx; k.progress += delta;
  k.total = (k.lap - 1) * SAMPLES + k.progress;
  k.offroad = near.dist > TRACK_HALF - 6;
  // lap crossing: progress wraps past the start line sample
  if (k.progress >= SAMPLES) {
    k.progress -= SAMPLES; k.lap++;
    const lapTime = S.raceTime - k.lapStart; k.lapStart = S.raceTime;
    if (lapTime > 5 && (!k.bestLap || lapTime < k.bestLap)) k.bestLap = lapTime;
    if (k.isPlayer && k.lap <= LAPS) { sfx.lap(); flash(k.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + k.lap + ' / ' + LAPS); }
    if (k.lap > LAPS && !k.finished) {
      k.finished = true; k.finishTime = S.raceTime;
      if (k.isPlayer) finishRace();
    }
  }
  if (k.progress < -SAMPLES * 0.5) k.progress += SAMPLES; // reversed over the line guard

  if (k.isPlayer && !S.autopilot) {
    let steer = 0, throttle = false, brake = false;
    if (keys.has('a') || keys.has('arrowleft')) steer -= 1;
    if (keys.has('d') || keys.has('arrowright')) steer += 1;
    if (keys.has('w') || keys.has('arrowup')) throttle = true;
    if (keys.has('s') || keys.has('arrowdown')) brake = true;
    if (mouse.down && S.mode === 'race') {
      // hold the mouse: steer toward the pointer and keep the throttle open
      const cam = camera();
      const wx = cam.x + (mouse.x - W / 2) / cam.zoom, wy = cam.y + (mouse.y - H / 2) / cam.zoom;
      const want = Math.atan2(wy - k.y, wx - k.x);
      steer = Math.max(-1, Math.min(1, wrapAngle(want - k.angle) * 2.4));
      throttle = true;
    }
    driveKart(k, dt, steer, throttle, brake);
  } else {
    // AI: chase a point up the centerline, lane drifts slowly, mild rubber-band
    k.wob += dt * 0.35;
    const gap = (player()?.total ?? k.total) - k.total;
    const band = Math.max(-0.035, Math.min(0.05, gap / 9000));
    const look = 34 + Math.abs(k.speed) * 0.055;
    const tp = at(k.idx + Math.round(look), k.lane + Math.sin(k.wob) * 26);
    const want = Math.atan2(tp.y - k.y, tp.x - k.x);
    const steer = Math.max(-1, Math.min(1, wrapAngle(want - k.angle) * 2.6));
    const sharp = Math.abs(wrapAngle(headingAt(k.idx + 55) - headingAt(k.idx)));
    const target = 468 * (k.skill + band) * (sharp > 0.85 ? 0.62 : sharp > 0.5 ? 0.8 : 1);
    driveKart(k, dt, steer, k.speed < target, k.speed > target + 70);
    k.aiItemT -= dt;
    if (k.item && k.aiItemT <= 0) { useItem(k); k.aiItemT = rr(4, 10); }
  }

  // item boxes
  for (const b of S.boxes) {
    if (!b.active) continue;
    if (Math.hypot(b.x - k.x, b.y - k.y) < 42 && !k.item) {
      b.active = false; b.respawn = 7;
      k.item = ITEMS[Math.floor(rnd() * ITEMS.length)];
      burst(b.x, b.y, '#ffe66d', 12);
      if (k.isPlayer) { sfx.pickup(); flash('GOT ' + ITEM_LABEL[k.item] + ' — SPACE TO USE'); }
    }
  }
  // soap slicks
  for (const s of S.slicks) {
    if (s.owner !== k.name && k.spinT <= 0 && Math.hypot(s.x - k.x, s.y - k.y) < 30) {
      s.life = 0; spinOut(k);
    }
  }
}
function update(dt) {
  S.t += dt;
  S.messageT = Math.max(0, S.messageT - dt);
  S.shake = Math.max(0, S.shake - dt * 22);
  for (const b of S.boxes) if (!b.active) { b.respawn -= dt; if (b.respawn <= 0) b.active = true; }
  S.slicks = S.slicks.filter((s) => (s.life -= dt) > 0);
  S.sparks = S.sparks.filter((p) => (p.life -= dt) > 0);
  for (const p of S.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
  S.confetti = S.confetti.filter((p) => (p.life -= dt) > 0);
  for (const p of S.confetti) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.rot += p.vr * dt; }

  if (S.mode === 'countdown') {
    S.countdown -= dt;
    const c = Math.ceil(S.countdown - 0.6);
    if (c !== S.lastCount && c >= 0) { S.lastCount = c; sfx.count(c === 0); }
    if (S.countdown <= 0.6) { S.mode = 'race'; flash('GO!'); announce('Race started.'); }
  }
  if (S.mode === 'race' || S.mode === 'finish') {
    S.raceTime += dt; // keeps running after the finish so late finishers time correctly
    for (const k of S.karts) if (!k.finished || S.mode === 'finish') updateKart(k, dt);
    // kart-vs-kart bumps
    for (let i = 0; i < S.karts.length; i++) for (let j = i + 1; j < S.karts.length; j++) {
      const a = S.karts[i], b = S.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 46) {
        const push = (46 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        const rel = Math.abs(a.speed - b.speed);
        if (rel > 90) { a.speed *= 0.92; b.speed *= 0.92; if (a.isPlayer || b.isPlayer) sfx.bump(); }
      }
    }
    const ranked = [...S.karts].sort((a, b) =>
      (b.finished - a.finished) || (a.finished ? a.finishTime - b.finishTime : b.total - a.total));
    S.playerPos = ranked.indexOf(player()) + 1;
    S.playerLap = Math.min(LAPS, player().lap);
    S.ranked = ranked;
  }
  if (engineGain && !muted) {
    const p = player();
    const target = S.mode === 'race' ? 0.028 + Math.abs(p.speed) / 468 * 0.05 : 0;
    engineGain.gain.value += (target - engineGain.gain.value) * 0.12;
    engineOsc.frequency.value = 52 + Math.abs(p.speed) * 0.42 + (p.boostT > 0 ? 46 : 0);
  }
}
function finishRace() {
  S.mode = 'finish'; S.finishedAt = S.raceTime;
  const ranked = [...S.karts].sort((a, b) =>
    (b.finished - a.finished) || (a.finished ? a.finishTime - b.finishTime : b.total - a.total));
  S.results = ranked; S.playerPos = ranked.indexOf(player()) + 1;
  sfx.finish();
  const p = player();
  for (let i = 0; i < 150; i++) {
    S.confetti.push({ x: p.x + rr(-260, 260), y: p.y - rr(160, 420), vx: rr(-70, 70), vy: rr(-30, 90),
      life: rr(1.6, 3.2), rot: rr(0, 6.28), vr: rr(-6, 6),
      color: ['#ffd23f', '#ff5d73', '#4cc9f0', '#7bd88a', '#ff8c42'][i % 5] });
  }
  announce('Finished in position ' + S.playerPos + ' of 8.');
}
function camera() {
  const p = player();
  const zoom = Math.max(0.62, Math.min(1.05, Math.min(W / 1280, H / 720) * 1.02));
  if (S.mode === 'title') {
    const c = at(SAMPLES - 62, 0);
    return { x: c.x, y: c.y, zoom: zoom * 0.86 };
  }
  const lead = 0.34;
  return { x: p.x + Math.cos(p.angle) * p.speed * lead, y: p.y + Math.sin(p.angle) * p.speed * lead, zoom };
}
const fmtTime = (s) => {
  const m = Math.floor(s / 60), sec = s - m * 60;
  return m + ':' + sec.toFixed(2).padStart(5, '0');
};

// ---------- rendering ----------
function pathLoop(offA, offB) {
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 3) { const p = at(i, offA); i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
  if (offB !== null) for (let i = SAMPLES; i >= 0; i -= 3) { const p = at(i, offB); ctx.lineTo(p.x, p.y); }
  ctx.closePath();
}
function drawWorld(cam) {
  // night-market ground: deep teal grass with mown stripes
  ctx.fillStyle = '#123c33'; ctx.fillRect(cam.x - W / cam.zoom, cam.y - H / cam.zoom, W * 2 / cam.zoom, H * 2 / cam.zoom);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = -1400; x < 1400; x += 180) ctx.fillRect(x, -1200, 90, 2400);
  // infield pond + plaza
  ctx.fillStyle = '#17557a';
  ctx.beginPath(); ctx.ellipse(-60, -60, 300, 190, 0.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(160,225,255,0.5)';
  for (let i = 0; i < 14; i++) { const a = i * 2.4 + S.t * 0.3;
    ctx.beginPath(); ctx.ellipse(-60 + Math.cos(a) * 180, -60 + Math.sin(a) * 105, 26, 5, a, 0, 6.29); ctx.fill(); }
  ctx.fillStyle = '#8a5a3b'; ctx.beginPath(); ctx.ellipse(330, 300, 190, 120, -0.3, 0, 6.29); ctx.fill();

  for (const tr of trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(tr.x + 8, tr.y + 10, tr.r, tr.r * 0.8, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = tr.tone < 0.5 ? '#1d6b4a' : '#257a52';
    ctx.beginPath(); ctx.arc(tr.x, tr.y, tr.r, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,120,0.85)';
    ctx.beginPath(); ctx.arc(tr.x - tr.r * 0.3, tr.y - tr.r * 0.25, 3.2, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(tr.x + tr.r * 0.35, tr.y + tr.r * 0.15, 2.6, 0, 6.29); ctx.fill();
  }
  for (const st of stalls) {
    ctx.save(); ctx.translate(st.x, st.y); ctx.rotate(st.a);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-38, -22, 80, 52);
    ctx.fillStyle = '#6d4426'; ctx.fillRect(-40, -26, 80, 52);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#fff3e0' : `hsl(${st.hue} 80% 55%)`;
      ctx.fillRect(-40 + i * 16, -30, 16, 34);
    }
    ctx.fillStyle = '#ffe9b8'; ctx.fillRect(-34, 8, 68, 12);
    ctx.restore();
  }

  // kerbs, asphalt, edge lines, centre dashes
  pathLoop(TRACK_HALF + 16, -TRACK_HALF - 16); ctx.fillStyle = '#d8434f'; ctx.fill();
  ctx.save(); pathLoop(TRACK_HALF + 16, -TRACK_HALF - 16); ctx.clip();
  ctx.fillStyle = '#f5f0e6';
  for (let i = 0; i < SAMPLES; i += 24) {
    for (const side of [-1, 1]) {
      const p = at(i, side * (TRACK_HALF + 8));
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(headingAt(i)); ctx.fillRect(-26, -9, 26, 18); ctx.restore();
    }
  }
  ctx.restore();
  pathLoop(TRACK_HALF, -TRACK_HALF); ctx.fillStyle = '#3a4152'; ctx.fill();
  pathLoop(TRACK_HALF, -TRACK_HALF);
  const grad = ctx.createLinearGradient(cam.x - 600, cam.y - 600, cam.x + 600, cam.y + 600);
  grad.addColorStop(0, 'rgba(255,190,90,0.10)'); grad.addColorStop(1, 'rgba(70,120,255,0.10)');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 5;
  pathLoop(TRACK_HALF - 7, null); ctx.stroke();
  pathLoop(-TRACK_HALF + 7, null); ctx.stroke();
  ctx.fillStyle = 'rgba(255,230,150,0.8)';
  for (let i = 0; i < SAMPLES; i += 18) {
    const p = at(i, 0);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(headingAt(i)); ctx.fillRect(-13, -3, 26, 6); ctx.restore();
  }
  // start/finish checker band + gantry
  for (let r = 0; r < 2; r++) for (let c = 0; c < 12; c++) {
    const p = at(r * 5 - 2, -TRACK_HALF + 10 + c * ((TRACK_HALF * 2 - 20) / 12));
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(headingAt(0));
    ctx.fillStyle = (r + c) % 2 ? '#14161c' : '#ffffff';
    ctx.fillRect(-8, 0, 16, (TRACK_HALF * 2 - 20) / 12); ctx.restore();
  }
  const g1 = at(0, -TRACK_HALF - 26), g2 = at(0, TRACK_HALF + 26);
  ctx.strokeStyle = '#2b2f3a'; ctx.lineWidth = 15;
  ctx.beginPath(); ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const x = g1.x + (g2.x - g1.x) * i / 10, y = g1.y + (g2.y - g1.y) * i / 10;
    ctx.fillStyle = `hsl(${[18, 42, 350, 160][i % 4]} 95% 62%)`;
    ctx.beginPath(); ctx.arc(x, y, 10 + Math.sin(S.t * 3 + i) * 1.6, 0, 6.29); ctx.fill();
  }

  // glowing lanterns along the course
  for (const l of lanterns) {
    const glow = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r * 3.4);
    glow.addColorStop(0, `hsla(${l.hue} 100% 68% / 0.55)`); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(l.x, l.y, l.r * 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = `hsl(${l.hue} 95% 62%)`;
    ctx.beginPath(); ctx.ellipse(l.x, l.y, l.r * 0.78, l.r, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,0,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(l.x, l.y, l.r * 0.4, l.r, 0, 0, 6.29); ctx.stroke();
  }
  // soap slicks
  for (const s of S.slicks) {
    ctx.fillStyle = 'rgba(190,240,255,0.75)';
    ctx.beginPath(); ctx.ellipse(s.x, s.y, 24, 16, s.x * 0.01, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [dx, dy, r] of [[-10, -4, 6], [6, 3, 8], [14, -6, 5]]) {
      ctx.beginPath(); ctx.arc(s.x + dx, s.y + dy, r, 0, 6.29); ctx.fill();
    }
  }
  // item boxes: spinning gift crates with a star
  for (const b of S.boxes) {
    if (!b.active) continue;
    const bob = Math.sin(S.t * 3.2 + b.idx) * 4;
    ctx.save(); ctx.translate(b.x, b.y + bob); ctx.rotate(Math.sin(S.t * 2 + b.idx) * 0.22);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 20 - bob, 20, 7, 0, 0, 6.29); ctx.fill();
    const bg = ctx.createLinearGradient(-20, -20, 20, 20);
    bg.addColorStop(0, '#ffe66d'); bg.addColorStop(1, '#ff9f1c');
    ctx.fillStyle = bg; roundRect(-20, -20, 40, 40, 9); ctx.fill();
    ctx.strokeStyle = '#fff7d6'; ctx.lineWidth = 3; roundRect(-20, -20, 40, 40, 9); ctx.stroke();
    ctx.fillStyle = '#c1440e'; ctx.fillRect(-4, -20, 8, 40); ctx.fillRect(-20, -4, 40, 8);
    star(0, 0, 11, 5, '#ffffff');
    ctx.restore();
  }
  for (const p of S.sparks) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.4));
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function star(x, y, r, n, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r * 0.45 : r, a = i * Math.PI / n - Math.PI / 2;
    i === 0 ? ctx.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad)
            : ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath(); ctx.fill();
}
function drawKart(k) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(4, 8, 30, 19, k.angle, 0, 6.29); ctx.fill();
  ctx.rotate(k.angle);
  // wheels
  ctx.fillStyle = '#15171d';
  for (const [x, y] of [[16, -17], [16, 17], [-16, -18], [-16, 18]]) { roundRect(x - 8, y - 6, 16, 12, 4); ctx.fill(); }
  ctx.fillStyle = '#3c4250';
  for (const [x, y] of [[16, -17], [16, 17], [-16, -18], [-16, 18]]) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 6.29); ctx.fill(); }
  // body
  const bg = ctx.createLinearGradient(-24, -16, 26, 16);
  bg.addColorStop(0, k.color); bg.addColorStop(1, k.dark);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(28, 0); ctx.quadraticCurveTo(28, -14, 12, -15); ctx.lineTo(-14, -16);
  ctx.quadraticCurveTo(-26, -15, -26, 0); ctx.quadraticCurveTo(-26, 15, -14, 16);
  ctx.lineTo(12, 15); ctx.quadraticCurveTo(28, 14, 28, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // nose stripe + spoiler
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(8, -4, 19, 8);
  ctx.fillStyle = k.dark; roundRect(-30, -19, 9, 38, 3); ctx.fill();
  // seat + driver helmet
  ctx.fillStyle = '#23262f'; ctx.beginPath(); ctx.ellipse(-6, 0, 13, 11, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.ellipse(1, 0, 5.5, 7, 0, -1.2, 1.2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(S.karts.indexOf(k) + 1), 16, 0);
  ctx.restore();
  if (k.shieldT > 0) {
    ctx.strokeStyle = 'rgba(140,230,255,0.9)'; ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(140,230,255,0.16)';
    ctx.beginPath(); ctx.arc(k.x, k.y, 40 + Math.sin(S.t * 6) * 2.5, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  // name tag
  ctx.font = (k.isPlayer ? '900 17px' : '700 13px') + ' system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = k.isPlayer ? '▼ YOU' : k.name;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = k.isPlayer ? 'rgba(255,210,63,0.95)' : 'rgba(10,16,26,0.62)';
  roundRect(k.x - w / 2, k.y - 52, w, 22, 11); ctx.fill();
  ctx.fillStyle = k.isPlayer ? '#3a2a00' : '#ffffff';
  ctx.fillText(label, k.x, k.y - 40);
}

function panel(x, y, w, h, fill = 'rgba(8,18,32,0.78)') {
  ctx.fillStyle = fill; roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.55)'; ctx.lineWidth = 2; roundRect(x, y, w, h, 16); ctx.stroke();
}
function text(str, x, y, size, color = '#fff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
function drawHUD() {
  const p = player();
  // top-left: lap + position, big
  panel(18, 16, 300, 104);
  text('LAP ' + S.playerLap + '/' + LAPS, 38, 50, 44, '#ffd23f');
  text('POS ' + ORD[S.playerPos - 1] + ' / 8', 38, 96, 30, '#ffffff');
  // top-centre: race clock
  panel(W / 2 - 110, 16, 220, 58);
  text(fmtTime(S.raceTime), W / 2, 46, 36, '#ffffff', 'center');
  // top-right: held item
  panel(W - 258, 16, 240, 104);
  text('ITEM', W - 238, 40, 19, '#9fd8ff');
  if (p.item) {
    const icon = { boost: '🔥', shield: '🫧', soap: '🧼' }[p.item];
    text(icon, W - 205, 84, 40, '#fff', 'center');
    text(ITEM_LABEL[p.item], W - 174, 76, 18, '#ffe66d');
    text('SPACE / right-click', W - 174, 100, 15, '#cfe8ff', 'left', 600);
  } else {
    text('— empty —', W - 238, 80, 24, '#8fa6bd');
    text('drive through a gift box', W - 238, 104, 15, '#cfe8ff', 'left', 600);
  }
  // bottom-left: speed
  panel(18, H - 92, 212, 74);
  text(Math.round(Math.abs(p.speed) * 0.32) + '', 38, H - 55, 42, p.boostT > 0 ? '#ffb703' : '#fff');
  text('km/h' + (p.offroad ? '  OFF-ROAD!' : ''), 128, H - 48, 18, p.offroad ? '#ff8c42' : '#9fd8ff');
  // bottom-centre: race progress bar with every kart as a dot
  const bx = W / 2 - 270, bw = 540, by = H - 46;
  panel(bx - 16, by - 26, bw + 32, 52);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; roundRect(bx, by - 5, bw, 10, 5); ctx.fill();
  for (const k of S.karts) {
    const f = Math.max(0, Math.min(1, (k.total + SAMPLES) / (LAPS * SAMPLES)));
    ctx.fillStyle = k.color; ctx.strokeStyle = k.isPlayer ? '#fff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = k.isPlayer ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(bx + f * bw, by, k.isPlayer ? 10 : 7, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  text('🏁', bx + bw + 4, by, 20, '#fff', 'left');
  // minimap bottom-right
  const mx = W - 238, my = H - 238, mw = 220, mh = 220;
  panel(mx, my, mw, mh, 'rgba(8,18,32,0.66)');
  const sx = (x) => mx + mw / 2 + x * 0.098, sy = (y) => my + mh / 2 + y * 0.098;
  ctx.strokeStyle = '#e8f4ff'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 6) { const c = center[i % SAMPLES]; i === 0 ? ctx.moveTo(sx(c.x), sy(c.y)) : ctx.lineTo(sx(c.x), sy(c.y)); }
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(sx(center[0].x) - 5, sy(center[0].y) - 5, 10, 10);
  for (const k of S.karts) {
    ctx.fillStyle = k.color; ctx.strokeStyle = k.isPlayer ? '#fff' : 'rgba(0,0,0,0.6)';
    ctx.lineWidth = k.isPlayer ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(sx(k.x), sy(k.y), k.isPlayer ? 8 : 5.5, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  // centre message
  if (S.messageT > 0) {
    ctx.globalAlpha = Math.min(1, S.messageT);
    text(S.message, W / 2, 128, 40, '#ffe66d', 'center', 900);
    ctx.globalAlpha = 1;
  }
  // wrong-way warning: heading against the track direction at speed
  const tangDot = Math.cos(p.angle) * tang[p.idx].x + Math.sin(p.angle) * tang[p.idx].y;
  if (S.mode === 'race' && tangDot < -0.35 && Math.abs(p.speed) > 60 && Math.floor(S.t * 2.4) % 2 === 0) {
    text('⚠ WRONG WAY!', W / 2, 182, 44, '#ff5d73', 'center', 900);
  }
  if (S.mode === 'countdown') {
    const c = Math.ceil(S.countdown - 0.6);
    const label = c > 0 ? String(c) : 'GO!';
    const scale = 1 + ((S.countdown - 0.6) % 1) * 0.35;
    text(label, W / 2, H / 2 - 60, 130 * scale, c > 0 ? '#ffffff' : '#7bd88a', 'center', 900);
    text('W / ↑ to accelerate — hold mouse to steer', W / 2, H / 2 + 44, 24, '#ffe9b8', 'center');
  }
}
function drawTitle() {
  const grd = ctx.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, 'rgba(6,14,34,0.25)'); grd.addColorStop(1, 'rgba(6,14,34,0.72)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
  // string of lanterns across the top
  for (let i = 0; i <= 16; i++) {
    const x = (W / 16) * i, y = 34 + Math.sin(i / 16 * Math.PI) * 34 + Math.sin(S.t * 2 + i) * 3;
    ctx.fillStyle = `hsl(${[18, 42, 350, 160, 200][i % 5]} 95% 62%)`;
    ctx.beginPath(); ctx.ellipse(x, y, 15, 19, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,0,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 7, 19, 0, 0, 6.29); ctx.stroke();
  }
  text('LANTERN KART', W / 2, 128, 84, '#ffd23f', 'center', 900);
  text('GRAND PRIX', W / 2, 202, 64, '#ff8c42', 'center', 900);
  text('Eight karts. Three laps. One night-market circuit lit by a thousand lanterns.', W / 2, 252, 23, '#eaf6ff', 'center', 600);
  panel(W / 2 - 430, H - 252, 860, 132);
  text('🏎  W A S D / arrows — drive      🖱  hold mouse — steer toward pointer', W / 2, H - 214, 22, '#ffffff', 'center', 700);
  text('🎁  gift boxes give 🔥 boost · 🫧 shield · 🧼 soap slick      SPACE — use item', W / 2, H - 178, 22, '#ffffff', 'center', 700);
  text('You start 8th on the grid. Cross the chequered line first after 3 laps!', W / 2, H - 142, 22, '#ffe66d', 'center', 700);
  const pulse = 1 + Math.sin(S.t * 4) * 0.03;
  ctx.save(); ctx.translate(W / 2, H - 72); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; roundRect(-190, -30, 380, 60, 30); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; roundRect(-190, -30, 380, 60, 30); ctx.stroke();
  text('▶  START RACE', 0, 2, 32, '#ffffff', 'center', 900);
  ctx.restore();
}
function drawFinish() {
  ctx.fillStyle = 'rgba(6,14,34,0.55)'; ctx.fillRect(0, 0, W, H);
  const won = S.playerPos === 1;
  text(won ? '🏆 YOU WIN THE GRAND PRIX!' : '🏁 FINISH — ' + ORD[S.playerPos - 1] + ' PLACE',
    W / 2, 92, 47, won ? '#ffd23f' : '#ffffff', 'center', 900);
  text('Your time ' + fmtTime(S.finishedAt) + (player().bestLap ? '   ·   best lap ' + fmtTime(player().bestLap) : ''),
    W / 2, 142, 25, '#eaf6ff', 'center', 700);
  panel(W / 2 - 330, 172, 660, 8 * 46 + 26);
  S.results.forEach((k, i) => {
    const y = 172 + 36 + i * 46;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,210,63,0.28)'; roundRect(W / 2 - 312, y - 20, 624, 40, 10); ctx.fill(); }
    text(ORD[i], W / 2 - 288, y, 26, i === 0 ? '#ffd23f' : '#cfe8ff');
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(W / 2 - 196, y, 13, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    text(k.name, W / 2 - 168, y, 26, k.isPlayer ? '#ffd23f' : '#ffffff');
    text(k.finished ? fmtTime(k.finishTime) : 'lap ' + Math.min(LAPS, k.lap) + ' — still racing',
      W / 2 + 288, y, 22, '#cfe8ff', 'right', 600);
  });
  const pulse = 1 + Math.sin(S.t * 4) * 0.03;
  ctx.save(); ctx.translate(W / 2, H - 64); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; roundRect(-190, -29, 380, 58, 29); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; roundRect(-190, -29, 380, 58, 29); ctx.stroke();
  text('↻  RACE AGAIN (R)', 0, 2, 29, '#ffffff', 'center', 900);
  ctx.restore();
}
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const cam = camera();
  const shx = S.shake ? rr(-S.shake, S.shake) : 0, shy = S.shake ? rr(-S.shake, S.shake) : 0;
  ctx.save();
  ctx.translate(W / 2 + shx, H / 2 + shy); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  drawWorld(cam);
  const sorted = [...S.karts].sort((a, b) => a.y - b.y);
  for (const k of sorted) drawKart(k);
  for (const p of S.confetti) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color; ctx.fillRect(-6, -3, 12, 6); ctx.restore();
  }
  ctx.restore();
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'transparent'); vg.addColorStop(1, 'rgba(4,10,24,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  if (S.mode === 'title') drawTitle();
  else { drawHUD(); if (S.mode === 'finish') drawFinish(); }
}

// ---------- staged scenes for screenshots (?shot=1..4) ----------
function placeKart(k, idx, off, speed) {
  const p = at(idx, off);
  k.x = p.x; k.y = p.y; k.angle = headingAt(idx); k.speed = speed; k.idx = idx;
  k.progress = idx; k.total = (k.lap - 1) * SAMPLES + idx;
}
function stage(n) {
  resetRace();
  if (n === 1) { S.mode = 'title'; return; }
  S.mode = 'race';
  const p = player();
  if (n === 2) {
    // mid-pack battle approaching the gift boxes, player holding a boost
    S.raceTime = 38.4;
    const spots = [[168, -40], [160, 46], [152, -58], [146, 30], [138, -24], [130, 52], [122, -44]];
    S.karts.filter((k) => !k.isPlayer).forEach((k, i) => placeKart(k, spots[i][0], spots[i][1], 390));
    placeKart(p, 112, 8, 420);
    S.autopilot = true;
    for (let i = 0; i < 35; i++) update(1 / 60);
    for (const off of [-62, 0, 62]) S.boxes.push({ idx: 212, off, ...at(212, off), active: true, respawn: 0 });
    p.item = 'boost'; p.boostT = 1.2; p.aiItemT = 99;
    flash('GOT LANTERN BOOST — SPACE TO USE');
  } else if (n === 3) {
    // lap 2, player leading with a shield up
    S.raceTime = 74.2;
    S.karts.forEach((k) => { k.lap = 2; });
    const spots = [[512, -48], [496, 40], [478, -30], [462, 54], [446, -52], [430, 22], [414, -18]];
    S.karts.filter((k) => !k.isPlayer).forEach((k, i) => placeKart(k, spots[i][0], spots[i][1], 385));
    placeKart(p, 528, -6, 430);
    S.autopilot = true;
    for (let i = 0; i < 45; i++) update(1 / 60);
    p.item = 'soap'; p.shieldT = 4; p.aiItemT = 99;
    flash('LAP 2 / 3 — YOU LEAD!');
  } else if (n === 4) {
    // player crosses first, results board up, confetti falling
    S.raceTime = 112.6;
    S.karts.forEach((k) => { k.lap = 3; });
    const spots = [[862, -44], [842, 38], [820, -28], [798, 50], [776, -50], [754, 20], [732, -16]];
    S.karts.filter((k) => !k.isPlayer).forEach((k, i) => placeKart(k, spots[i][0], spots[i][1], 380));
    placeKart(p, 892, 0, 440); p.lap = 4; p.finished = true; p.finishTime = 112.6; p.bestLap = 35.42;
    S.mode = 'race'; finishRace();
    for (let i = 0; i < 46; i++) update(1 / 60);
  }
}
const shot = parseInt(params.get('shot') || '0', 10);
if (shot >= 1 && shot <= 4) stage(shot);

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// hooks for the local screenshot / smoke-test tooling (not used in play)
window.lanternKart = { state: S, stage, startCountdown, player, update, useItem };
