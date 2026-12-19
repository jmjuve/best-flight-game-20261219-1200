// main.js — Skyhaven Ring Run: game state, flight model, input, loop.
//
// The run: you start on runway 36 at Skyhaven field. Throttle up,
// rotate, and tour the valley through ten golden rings — each one
// scored for how close to dead-centre you thread it — then come
// home and land northbound before the clock runs out. A greased
// touchdown on the centreline is worth a fortune; a hard arrival,
// a field, the lake, or a mountainside ends the run early.
//
// Flight model is arcade-honest: thrust against drag, speed bleeds
// in a climb and builds in a dive, banked wings turn you, and below
// flying speed the wing stalls — nose drops, horn sounds, and you'd
// better lower the nose and let her breathe.

import { clamp, damp, wrapAngle, makeRng } from './util.js';
import { buildWorld, START, RUNWAY, onRunway, inLake } from './world.js';
import { drawScene } from './render.js';
import { drawHUD, drawTitle, drawPause, drawEnd, titleButtons } from './hud.js';
import { SoundEngine } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shot = params.get('shot');
const world = buildWorld(seed);
const sound = new SoundEngine();

const DIFFICULTIES = [
  { name: 'Cadet', ringRadius: 34, time: 300, mult: 1.0, wind: 0 },
  { name: 'Pilot', ringRadius: 26, time: 240, mult: 1.5, wind: 1.6 },
  { name: 'Ace', ringRadius: 20, time: 190, mult: 2.2, wind: 4.6 },
];

let view = { w: 1280, h: 720 };
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  view = { w: window.innerWidth, h: window.innerHeight };
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function loadBest() {
  try { return parseInt(localStorage.getItem('skyhaven-best') || '0', 10) || 0; }
  catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem('skyhaven-best', String(v)); } catch { /* private mode */ }
}

let state;
function freshState(difficultyIndex = 1) {
  const difficulty = DIFFICULTIES[difficultyIndex];
  for (const r of world.rings) { r.hit = false; r.hitAt = -99; }
  return {
    mode: 'title', phase: 'takeoff',
    pos: { x: START.x, y: START.y, z: START.z },
    yaw: START.yaw, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vs: 0,
    score: 0, ringPoints: 0, timeBonus: 0, landingBonus: 0,
    ringsHit: 0, nextRing: 0, totalRings: world.rings.length,
    ringRadius: difficulty.ringRadius,
    difficulty, difficultyIndex,
    timeLeft: difficulty.time, elapsed: 0,
    clock: state ? state.clock : 0, startedAt: 0,
    objective: '', message: null,
    stall: false, onGround: true, airborneOnce: false,
    wind: 0, particles: [],
    best: loadBest(), newBest: false,
    endLine: '', rankTitle: '', loseReason: '',
    prevRingSide: null, endAt: 0, titleAngle: 2.75,
    touchdownVs: 0, boost: false,
  };
}
state = freshState(1);
enterTitle();

function enterTitle() {
  const keepClock = state.clock;
  const diff = state.difficultyIndex;
  state = freshState(diff);
  state.clock = keepClock;
  state.mode = 'title';
  placeTitlePlane();
}
function placeTitlePlane() {
  const a = state.titleAngle;
  const R = 1250, cx = 150, cz = -250;
  state.pos = { x: cx + R * Math.sin(a), y: 218 + Math.sin(state.clock * 0.24) * 9, z: cz - R * Math.cos(a) };
  state.yaw = Math.atan2(-Math.cos(a), Math.sin(a));
  state.roll = -0.30;
  state.pitch = 0.02;
  state.speed = 54;
  state.throttle = 0.72;
  state.onGround = false;
}

function startRun() {
  const diff = state.difficultyIndex;
  const keepClock = state.clock;
  state = freshState(diff);
  state.clock = keepClock;
  state.mode = 'fly';
  state.phase = 'takeoff';
  state.startedAt = state.clock;
  state.objective = 'Hold Shift to throttle up — runway 36 is yours';
  say('CLEARED FOR TAKEOFF', 'Wind calm · ten rings waiting', '#ffd76a', 2.6);
  if (!shot) { sound.ensure(); sound.click(); }
}

function say(text, sub, color, dur = 2.2) {
  state.message = { text, sub, color, at: state.clock, dur };
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const keys = new Set();
const mouse = { x: 0, y: 0, steer: false };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k.startsWith('arrow') || 'wasd'.includes(k)) mouse.steer = false;
  keys.add(k);
  sound.ensure();
  if (e.repeat) return;
  if (k === 'm') { sound.setMuted(!sound.muted); if (state.mode === 'fly') say(sound.muted ? 'MUTED' : 'SOUND ON', '', '#eaf6ff', 1.1); }
  if (state.mode === 'title') {
    if (k === '1' || k === '2' || k === '3') { state.difficultyIndex = Number(k) - 1; state.difficulty = DIFFICULTIES[state.difficultyIndex]; sound.click(); }
    if (k === 'enter' || k === ' ') startRun();
  } else if (state.mode === 'fly') {
    if (k === 'p' || k === 'escape') state.mode = 'pause';
    if (k === 'r') startRun();
  } else if (state.mode === 'pause') {
    if (k === 'p' || k === 'escape' || k === 'enter') state.mode = 'fly';
    if (k === 'r') startRun();
  } else if (state.mode === 'win' || state.mode === 'lose') {
    if (k === 'enter' || k === 'r' || k === ' ') startRun();
    if (k === 'escape') enterTitle();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (state.mode === 'fly') mouse.steer = true;
});
canvas.addEventListener('mousedown', (e) => {
  sound.ensure();
  if (state.mode === 'title') {
    for (const b of titleButtons(view.w, view.h)) {
      if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) {
        if (b.id === 'fly') startRun();
        else {
          state.difficultyIndex = Number(b.id.slice(4));
          state.difficulty = DIFFICULTIES[state.difficultyIndex];
          sound.click();
        }
        return;
      }
    }
  } else if (state.mode === 'win' || state.mode === 'lose') {
    startRun();
  }
});
const held = (...ks) => ks.some((k) => keys.has(k));

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------
function burst(x, y, z, n, colors, speed, life, size, gravity = -3) {
  const rng = Math.random;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, e = (rng() - 0.5) * 1.6;
    const sp = speed * (0.35 + rng() * 0.85);
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * sp,
      vy: Math.sin(e) * sp + speed * 0.22,
      vz: Math.sin(a) * Math.cos(e) * sp,
      life: life * (0.6 + rng() * 0.7), maxLife: life,
      color: colors[(rng() * colors.length) | 0],
      size: size * (0.6 + rng() * 0.9), gravity,
    });
  }
}
function updateParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.vy += p.gravity * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.6) { p.y = 0.6; p.vy = Math.abs(p.vy) * 0.35; }
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------------------
// Flight model
// ---------------------------------------------------------------------------
function updateFly(dt) {
  const s = state;
  s.elapsed += dt;
  s.timeLeft -= dt;
  if (s.timeLeft <= 0 && s.phase !== 'rollout') {
    s.timeLeft = 0;
    return lose('timeout', 'The light faded over the valley. The rings keep.');
  }

  // --- controls -------------------------------------------------------------
  let wantRoll = 0, wantPitch = 0;
  if (held('arrowleft', 'a')) wantRoll -= 0.98;
  if (held('arrowright', 'd')) wantRoll += 0.98;
  if (held('arrowup', 'w')) wantPitch += 0.42;
  if (held('arrowdown', 's')) wantPitch -= 0.38;
  if (mouse.steer && !s.onGround) {
    wantRoll = clamp((mouse.x / view.w - 0.5) * 2.3, -1.05, 1.05);
    wantPitch = clamp((0.52 - mouse.y / view.h) * 1.05, -0.42, 0.48);
  }
  if (held('shift')) s.throttle = clamp(s.throttle + dt * 0.55, 0, 1);
  if (held('control')) s.throttle = clamp(s.throttle - dt * 0.7, 0, 1);
  if (held('+', '=')) s.throttle = clamp(s.throttle + dt * 0.55, 0, 1);
  if (held('-', '_')) s.throttle = clamp(s.throttle - dt * 0.7, 0, 1);
  s.boost = held(' ') && !s.onGround;
  const braking = held('b');

  const authority = clamp(s.speed / 42, 0.25, 1);
  if (s.onGround) {
    s.roll = damp(s.roll, 0, 6, dt);
    s.pitch = damp(s.pitch, s.speed > 31 && wantPitch > 0 ? 0.16 : 0, 2.6, dt);
    // nosewheel steering, stronger as she gets light
    s.yaw += wantRoll * dt * clamp(s.speed / 26, 0, 1) * 0.34;
  } else {
    s.roll = damp(s.roll, wantRoll, 3.4 * authority + 0.6, dt);
    s.pitch = damp(s.pitch, wantPitch, 2.5 * authority + 0.4, dt);
    if (held('q')) s.yaw -= dt * 0.22;
    if (held('e')) s.yaw += dt * 0.22;
  }

  // --- stall ------------------------------------------------------------------
  s.stall = !s.onGround && s.speed < 29 && s.phase !== 'rollout';
  if (s.stall) {
    s.pitch = damp(s.pitch, -0.34, 1.7, dt);
    s.roll += Math.sin(s.clock * 6.3) * dt * 0.35;
    sound.stallHorn(true);
  }

  // --- speed: thrust vs drag vs gravity --------------------------------------
  const thrust = s.throttle * 15 + (s.boost ? 7.5 : 0);
  const drag = 0.0038 * s.speed * s.speed + (braking ? s.speed * 0.22 : 0)
    + Math.abs(s.roll) * s.speed * 0.045;
  const gravityAlong = s.onGround ? 0 : 9.81 * Math.sin(s.pitch);
  s.speed = clamp(s.speed + (thrust - drag - gravityAlong) * dt, 0, 118);
  if (s.onGround && s.throttle < 0.04) s.speed = Math.max(0, s.speed - dt * (s.phase === 'rollout' ? 7.5 : 3.2));

  // --- turn: banked lift -------------------------------------------------------
  if (!s.onGround) {
    const turnRate = Math.sin(s.roll) * (9.81 / Math.max(26, s.speed)) * 2.15;
    s.yaw += turnRate * dt;
  }

  // --- velocity ------------------------------------------------------------------
  const liftSink = s.onGround ? 0 : clamp((30 - s.speed) * 0.42, 0, 9);
  s.vs = s.onGround ? 0 : s.speed * Math.sin(s.pitch) - liftSink;
  const horiz = s.speed * Math.cos(s.onGround ? 0 : s.pitch);
  s.pos.x += Math.sin(s.yaw) * horiz * dt;
  s.pos.z += -Math.cos(s.yaw) * horiz * dt;
  s.pos.y += s.vs * dt;

  // --- wind gusts (Ace earns its name) -------------------------------------------
  const gust = s.difficulty.wind * (0.65 + 0.35 * Math.sin(s.clock * 0.53) + 0.25 * Math.sin(s.clock * 1.71));
  s.wind = Math.abs(gust);
  if (!s.onGround && gust) {
    const wa = 2.25 + Math.sin(s.clock * 0.11) * 0.5; // out of the south-west
    s.pos.x += Math.sin(wa) * gust * dt;
    s.pos.z += -Math.cos(wa) * gust * dt;
    s.roll += Math.sin(s.clock * 2.3) * gust * dt * 0.012;
  }

  // exhaust puffs at high power
  if (s.throttle > 0.68 && Math.random() < dt * 26) {
    burst(s.pos.x - Math.sin(s.yaw) * 7, s.pos.y - 0.6, s.pos.z + Math.cos(s.yaw) * 7,
      1, ['rgba(225,235,242,0.8)'], 2.2, 0.85, 1.7, 1.6);
  }

  // --- liftoff ---------------------------------------------------------------------
  if (s.onGround && s.speed > 32 && s.pitch > 0.07 && s.phase !== 'rollout') {
    s.onGround = false;
    s.pos.y = Math.max(s.pos.y, 3.4);
    if (!s.airborneOnce) {
      s.airborneOnce = true;
      s.phase = 'course';
      s.objective = 'Thread ring 1 of 10 — follow the gold arrow';
      say('AIRBORNE!', 'Gear up in spirit · ring 1 ahead', '#5eeaa0', 2.0);
      sound.tone(587.33, 0.3, { type: 'triangle', gain: 0.12 });
    } else {
      say('AWAY AGAIN', '', '#5eeaa0', 1.4);
    }
  }

  // --- ground contact ----------------------------------------------------------------
  if (!s.onGround && s.pos.y <= 2.2) {
    s.pos.y = 2.2;
    touchdown();
    if (s.mode !== 'fly') return;
  }
  if (s.onGround) {
    s.pos.y = 2.2;
    // rolled off the end or into the rough at speed
    if (s.phase === 'takeoff' && s.speed > 26 && !onRunway(s.pos.x, s.pos.z, 30)) {
      return crash('She ran out of runway and into the hedge.');
    }
    if (s.phase === 'rollout') {
      s.throttle = Math.max(0, s.throttle - dt * 1.4);
      if (s.speed < 7.5) return winNow();
    }
  }

  // --- obstacles -----------------------------------------------------------------------
  if (!s.onGround || s.speed > 20) {
    if (inLake(s.pos.x, s.pos.z, 0.99) && s.pos.y < 3.2) {
      burst(s.pos.x, 2, s.pos.z, 60, ['#bfe6f7', '#7fc4e8', '#ffffff'], 15, 1.3, 2.4, -12);
      return crash('A very wet arrival on the lake.');
    }
    for (const m of world.mountains) {
      const d = Math.hypot(s.pos.x - m.x, s.pos.z - m.z);
      if (d < m.w * 0.30 && s.pos.y < m.h * (1 - d / (m.w * 0.52))) {
        return crash('The mountain was unmoved by the encounter.');
      }
    }
    if (s.pos.y < 62) {
      for (const b of world.buildings) {
        if (Math.abs(s.pos.x - b.x) < b.w / 2 + 3 && Math.abs(s.pos.z - b.z) < b.d / 2 + 3
          && s.pos.y < b.h + 4) {
          return crash('A rooftop in town, briefly visited.');
        }
      }
    }
  }

  // valley edge nudge
  const fromHome = Math.hypot(s.pos.x, s.pos.z);
  if (fromHome > 5100 && s.phase === 'course') {
    s.objective = 'Turn back — the valley ends and the rings are homeward';
  }

  checkRing();
  updateObjective();
  sound.update(s.throttle, s.speed, !s.onGround, true);
}

function updateObjective() {
  const s = state;
  if (s.phase === 'takeoff') {
    if (s.speed < 6) s.objective = 'Hold Shift to throttle up — runway 36 is yours';
    else if (s.speed * 1.944 < 62) s.objective = `Rolling… rotate at 65 kt (now ${Math.round(s.speed * 1.944)} kt)`;
    else s.objective = 'Rotate — ease back with ↑';
  } else if (s.phase === 'course') {
    s.objective = `Thread ring ${s.nextRing + 1} of ${s.totalRings} — centre it for bonus`;
  } else if (s.phase === 'landing') {
    const dist = Math.round(Math.hypot(s.pos.x, s.pos.z - (RUNWAY.zNear - 160)));
    s.objective = `Home to runway 36 — land northbound, gently (${dist} m)`;
  } else if (s.phase === 'rollout') {
    s.objective = 'Rolling out — brake with B, savour it';
  }
}

function checkRing() {
  const s = state;
  if (s.phase !== 'course' || s.onGround) { s.prevRingSide = null; return; }
  const ring = world.rings[s.nextRing];
  if (!ring) return;
  const dx = s.pos.x - ring.x, dy = s.pos.y - ring.y, dz = s.pos.z - ring.z;
  const side = dx * ring.nx + dy * ring.ny + dz * ring.nz;
  const lateral = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - side * side));
  const crossed = s.prevRingSide !== null && s.prevRingSide < 0 && side >= 0;
  if ((crossed && lateral <= s.ringRadius) || (Math.hypot(dx, dy, dz) < s.ringRadius * 0.45 && side > -s.ringRadius)) {
    ringHit(ring, lateral);
  } else if (crossed && lateral <= s.ringRadius * 2.3) {
    say('JUST WIDE', 'Loop round and thread it clean', '#ffb0a8', 1.8);
    sound.miss();
  }
  s.prevRingSide = side;
}

function ringHit(ring, lateral) {
  const s = state;
  ring.hit = true;
  ring.hitAt = s.clock;
  const centred = lateral < s.ringRadius * 0.34;
  const centreBonus = Math.round(500 * clamp(1 - lateral / s.ringRadius, 0, 1));
  const points = Math.round((500 + centreBonus) * s.difficulty.mult);
  s.ringPoints += points;
  s.score += points;
  s.ringsHit += 1;
  s.nextRing += 1;
  s.prevRingSide = null;
  burst(ring.x, ring.y, ring.z, centred ? 70 : 44,
    ['#ffd76a', '#ffb52e', '#fff3c4', '#5eeaa0'], 17, 1.25, 2.1, -2.5);
  sound.ring(s.ringsHit - 1, centred);
  if (s.nextRing >= s.totalRings) {
    s.phase = 'landing';
    say('COURSE COMPLETE!', `+${points} · now bring her home to runway 36`, '#5eeaa0', 3.0);
  } else {
    say(`RING ${ring.i + 1}!`, `+${points}${centred ? ' · dead centre ✦' : ''} · ${s.totalRings - s.ringsHit} to go`,
      centred ? '#5eeaa0' : '#ffd76a', 1.9);
  }
}

function touchdown() {
  const s = state;
  const vs = s.vs;
  s.touchdownVs = vs;
  const onStrip = onRunway(s.pos.x, s.pos.z, 4);
  const headingOk = Math.abs(wrapAngle(s.yaw)) < 0.5;
  const gentle = vs > -6.5 && Math.abs(s.roll) < 0.42;

  if (!gentle) {
    return crash(vs <= -6.5
      ? 'That arrival registered on the seismograph.'
      : 'A wingtip caught, and round she went.');
  }
  if (inLake(s.pos.x, s.pos.z, 1.0)) {
    burst(s.pos.x, 2, s.pos.z, 60, ['#bfe6f7', '#7fc4e8', '#ffffff'], 15, 1.3, 2.4, -12);
    return crash('A very wet arrival on the lake.');
  }
  if (!onStrip) {
    if (s.speed > 34) return crash('The field was shorter than it looked.');
    return lose('field', 'Down safe in a field — but the run ends there.');
  }
  if (!headingOk && s.speed > 30) {
    return crash('Sideways on the strip is still sideways.');
  }
  s.onGround = true;
  s.pitch = 0;
  sound.touchdown(vs > -2.6);
  burst(s.pos.x, 1.2, s.pos.z, 22, ['rgba(240,240,235,0.9)', 'rgba(200,205,210,0.8)'], 6, 0.9, 1.8, -4);

  if (s.phase === 'landing') {
    // the money moment: smoothness + centreline + time in hand
    const smoothBonus = Math.round(clamp(6.5 - Math.abs(vs), 0, 6.5) * 150);
    const centreBonus = Math.round(clamp(RUNWAY.width / 2 - Math.abs(s.pos.x), 0, RUNWAY.width / 2) * 16);
    s.landingBonus = Math.round((800 + smoothBonus + centreBonus) * s.difficulty.mult);
    s.timeBonus = Math.round(Math.max(0, s.timeLeft) * 12 * s.difficulty.mult);
    s.score += s.landingBonus + s.timeBonus;
    s.phase = 'rollout';
    s.endLine = vs > -1.8
      ? 'A greaser. The clubhouse balcony applauds.'
      : vs > -3.6 ? 'Firm, honest, and on the centreline-ish.'
        : 'She is down, she is whole, she is home.';
    say(vs > -1.8 ? 'GREASED IT!' : 'TOUCHDOWN', `Landing +${s.landingBonus} · time +${s.timeBonus}`, '#5eeaa0', 3.0);
  } else {
    say('TOUCH AND GO', 'Rings first — throttle up and away', '#ffd76a', 2.2);
  }
}

function finishScore() {
  const s = state;
  if (s.score > s.best) {
    s.best = s.score;
    s.newBest = s.score > 0;
    saveBest(s.best);
  }
}
function winNow() {
  const s = state;
  s.mode = 'win';
  s.rankTitle = s.score >= 10500 ? 'SKYHAVEN ACE'
    : s.score >= 8500 ? 'RING MASTER'
      : s.score >= 6200 ? 'VALLEY PILOT' : 'CLUB FLYER';
  finishScore();
  sound.fanfare();
  sound.stopEngine();
  burst(s.pos.x, 14, s.pos.z - 30, 90, ['#ffd76a', '#5eeaa0', '#7fc4e8', '#ff8a7a', '#ffffff'], 13, 2.2, 2.0, -5);
}
function crash(line) {
  const s = state;
  if (s.mode !== 'fly') return;
  s.mode = 'lose';
  s.loseReason = 'crash';
  s.endLine = line;
  s.speed = 0; s.throttle = 0;
  burst(s.pos.x, Math.max(3, s.pos.y), s.pos.z, 70,
    ['#8a8f96', '#5c6066', '#ffb52e', '#e86a2a'], 13, 2.0, 2.6, -3.5);
  sound.crash();
  finishScore();
}
function lose(reason, line) {
  const s = state;
  if (s.mode !== 'fly') return;
  s.mode = 'lose';
  s.loseReason = reason;
  s.endLine = line;
  sound.timeout();
  sound.stopEngine();
  finishScore();
}

// ---------------------------------------------------------------------------
// Staged scenes for screenshots (?shot=cover|title|landing|win|lose&seed=n)
// Deterministic: fixed clock, fixed positions, no physics.
// ---------------------------------------------------------------------------
function applyShot(name) {
  const rng = makeRng(seed * 31 + 7);
  state.clock = 40;
  if (name === 'title') {
    enterTitle();
    state.clock = 40;
    state.titleAngle = 2.75;
    placeTitlePlane();
    return;
  }
  startRun();
  state.clock = 40;
  state.startedAt = 0; // hide the controls hint in staged scenes
  state.message = null;
  const markHit = (n) => {
    for (let i = 0; i < n; i++) { world.rings[i].hit = true; world.rings[i].hitAt = -99; }
    state.ringsHit = n; state.nextRing = n;
  };
  if (name === 'cover') {
    // westbound over the fields toward ring 7, sun ahead, banked in the turn
    markHit(6);
    state.phase = 'course';
    state.pos = { x: 774, y: 278, z: 711 };
    state.yaw = Math.atan2(-0.916, -0.399);
    state.roll = -0.36; state.pitch = 0.045;
    state.speed = 57; state.throttle = 0.82; state.vs = 2.4;
    state.onGround = false; state.airborneOnce = true;
    state.score = 6840; state.ringPoints = 6840;
    state.timeLeft = 151; state.elapsed = 89;
    state.objective = 'Thread ring 7 of 10 — centre it for bonus';
  } else if (name === 'landing') {
    markHit(10);
    state.phase = 'landing';
    state.pos = { x: 88, y: 52, z: 648 };
    state.yaw = -0.145; state.roll = 0.07; state.pitch = -0.075;
    state.speed = 38; state.throttle = 0.32; state.vs = -3.1;
    state.onGround = false; state.airborneOnce = true;
    state.score = 10140; state.ringPoints = 10140;
    state.timeLeft = 96; state.elapsed = 144;
    state.objective = 'Home to runway 36 — land northbound, gently (310 m)';
  } else if (name === 'win') {
    markHit(10);
    state.mode = 'win';
    state.phase = 'rollout';
    state.pos = { x: 2, y: 2.2, z: -60 };
    state.yaw = 0; state.roll = 0; state.pitch = 0;
    state.speed = 0; state.throttle = 0; state.vs = 0;
    state.onGround = true; state.airborneOnce = true;
    state.ringPoints = 10140; state.timeBonus = 1152; state.landingBonus = 2145;
    state.score = 13437; state.elapsed = 168; state.timeLeft = 72;
    state.rankTitle = 'SKYHAVEN ACE';
    state.endLine = 'A greaser. The clubhouse balcony applauds.';
    state.newBest = true; state.best = state.score;
    for (let i = 0; i < 70; i++) {
      state.particles.push({
        x: (rng() - 0.5) * 90, y: 6 + rng() * 42, z: -60 + (rng() - 0.5) * 90,
        vx: 0, vy: -2, vz: 0, life: 2, maxLife: 2,
        color: ['#ffd76a', '#5eeaa0', '#7fc4e8', '#ff8a7a', '#ffffff'][(rng() * 5) | 0],
        size: 1.6 + rng() * 1.2, gravity: -5,
      });
    }
  } else if (name === 'lose') {
    markHit(4);
    state.mode = 'lose';
    state.loseReason = 'crash';
    state.pos = { x: 420, y: 2.2, z: -240 };
    state.yaw = 0.7; state.roll = 0.5; state.pitch = -0.06;
    state.speed = 0; state.throttle = 0;
    state.onGround = true; state.airborneOnce = true;
    state.ringPoints = 4380; state.score = 4380;
    state.elapsed = 97; state.timeLeft = 143;
    state.endLine = 'That arrival registered on the seismograph.';
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shot) dt = 0; // staged scene: frozen, deterministic

  if (state.mode !== 'pause') {
    state.clock += dt;
    if (state.mode === 'title') {
      state.titleAngle -= dt * (54 / 1250);
      placeTitlePlane();
    } else if (state.mode === 'fly') {
      const steps = 2;
      for (let i = 0; i < steps && state.mode === 'fly'; i++) updateFly(dt / steps);
    }
    updateParticles(dt);
  }

  const { w, h } = view;
  const cam = drawScene(ctx, w, h, state, world, state.clock);
  if (state.mode === 'title') drawTitle(ctx, w, h, state, state.clock);
  else if (state.mode === 'pause') { drawHUD(ctx, w, h, state, world, cam, state.clock); drawPause(ctx, w, h); }
  else if (state.mode === 'win' || state.mode === 'lose') drawEnd(ctx, w, h, state, state.clock);
  else drawHUD(ctx, w, h, state, world, cam, state.clock);
}

if (shot) applyShot(shot);
// tiny read-only handle for automated playtests / debugging
window.__skyhavenState = () => ({
  mode: state.mode, phase: state.phase,
  x: Math.round(state.pos.x), y: Math.round(state.pos.y), z: Math.round(state.pos.z),
  speed: Math.round(state.speed), throttle: +state.throttle.toFixed(2),
  ringsHit: state.ringsHit, score: state.score, timeLeft: Math.round(state.timeLeft),
});
requestAnimationFrame(frame);
