// hud.js — Skyhaven's instruments and screens.
//
// Lit glass-cockpit style over the chase view: a compass tape across
// the top, airspeed and altitude tapes either side of the aircraft,
// an attitude ball with pitch ladder, throttle and vertical-speed
// bars, score / rings / clock panels, a north-up valley minimap
// with the course plotted on it, and an edge arrow that always
// points at your next gate (or home, on final). Title, pause, win
// and loss screens live here too, drawn over the live scene.

import { clamp, lerp, headingDeg, compassPoint, fmtTime, wrapAngle, DEG } from './util.js';
import { RUNWAY, LAKE } from './world.js';
import { project } from './render.js';

const INK = 'rgba(8,22,34,0.62)';
const INK_SOFT = 'rgba(8,22,34,0.45)';
const LINE = 'rgba(160,220,255,0.55)';
const TEXT = '#eaf6ff';
const DIM = '#9fc6de';
const GOLD = '#ffc23e';
const GREEN = '#5eeaa0';
const RED = '#ff5a4e';
const FONT = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';

function panel(ctx, x, y, w, h, r = 12, fill = INK) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function label(ctx, text, x, y, size, color = DIM, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function drawHUD(ctx, w, h, state, world, cam, t) {
  drawCompass(ctx, w, state);
  drawScorePanel(ctx, state);
  drawClockPanel(ctx, w, state);
  drawObjective(ctx, w, state);
  drawSpeedTape(ctx, w, h, state);
  drawAltTape(ctx, w, h, state);
  drawAttitude(ctx, w, h, state);
  drawThrottle(ctx, w, h, state);
  drawMinimap(ctx, w, h, state, world, t);
  drawTargetArrow(ctx, w, h, state, world, cam, t);
  drawWarnings(ctx, w, h, state, t);
  drawMessage(ctx, w, h, state);
  drawControlsHint(ctx, w, h, state);
}

function drawCompass(ctx, w, state) {
  const bw = Math.min(460, w * 0.42), bh = 36;
  const x = w / 2 - bw / 2, y = 14;
  panel(ctx, x, y, bw, bh, 10);
  const hdg = headingDeg(state.yaw);
  const pxPerDeg = bw / 90;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, bw - 6, bh - 6, 8); ctx.clip();
  const firstDeg = Math.floor((hdg - 50) / 5) * 5;
  for (let abs = firstDeg; abs <= hdg + 50; abs += 5) {
    const deg = ((abs % 360) + 360) % 360;
    const px = w / 2 + (abs - hdg) * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? TEXT : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, y + bh - 6);
    ctx.lineTo(px, y + bh - (major ? 16 : 11));
    ctx.stroke();
    if (major) {
      const txt = deg % 90 === 0 ? compassPoint(deg) : String(deg / 10).padStart(2, '0');
      label(ctx, txt, px, y + 12, deg % 90 === 0 ? 15 : 12, deg === 0 ? GOLD : TEXT, 'center', 800);
    }
  }
  ctx.restore();
  // lubber line + digital heading
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + bh + 1); ctx.lineTo(w / 2 + 7, y + bh + 1); ctx.lineTo(w / 2, y + bh + 10);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 34, y + bh + 11, 68, 24, 7, INK_SOFT);
  label(ctx, `${String(hdg).padStart(3, '0')}° ${compassPoint(hdg)}`, w / 2, y + bh + 23, 14, TEXT, 'center', 800);
}

function drawScorePanel(ctx, state) {
  panel(ctx, 16, 14, 196, 76);
  label(ctx, 'SCORE', 30, 32, 11, DIM, 'left', 700);
  label(ctx, state.score.toLocaleString('en-US'), 30, 56, 27, TEXT, 'left', 800);
  label(ctx, state.difficulty.name.toUpperCase(), 198, 32, 11, GOLD, 'right', 800);
  // ring pips
  for (let i = 0; i < state.totalRings; i++) {
    const px = 34 + i * 17, py = 78;
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2);
    if (i < state.ringsHit) { ctx.fillStyle = GREEN; ctx.fill(); }
    else if (i === state.nextRing) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fillStyle = GOLD; ctx.fill();
    } else { ctx.strokeStyle = 'rgba(159,198,222,0.6)'; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
}

function drawClockPanel(ctx, w, state) {
  const bw = 196, x = w - bw - 16;
  panel(ctx, x, 14, bw, 76);
  label(ctx, 'TIME LEFT', x + bw - 14, 32, 11, DIM, 'right', 700);
  const urgent = state.timeLeft < 30 && state.mode === 'fly';
  label(ctx, fmtTime(state.timeLeft), x + bw - 14, 56, 27, urgent ? RED : TEXT, 'right', 800);
  label(ctx, `RINGS ${state.ringsHit}/${state.totalRings}`, x + 14, 32, 11, DIM, 'left', 700);
  const phaseTxt = { takeoff: 'TAKEOFF', course: 'RING COURSE', landing: 'ON FINAL', rollout: 'ROLLOUT' }[state.phase] || '';
  label(ctx, phaseTxt, x + 14, 56, 14, GOLD, 'left', 800);
  if (state.wind > 0.5) label(ctx, `WIND ${Math.round(state.wind * 1.94)} KT`, x + 14, 78, 11, DIM, 'left', 700);
}

function drawObjective(ctx, w, state) {
  if (!state.objective) return;
  ctx.font = `700 15px ${FONT}`;
  const tw = ctx.measureText(state.objective).width + 36;
  panel(ctx, w / 2 - tw / 2, 92, tw, 30, 15, INK_SOFT);
  label(ctx, state.objective, w / 2, 108, 15, TEXT, 'center', 700);
}

function tape(ctx, x, y, bw, bh, value, step, fmt, title, accentBelow = null) {
  panel(ctx, x, y, bw, bh, 10);
  label(ctx, title, x + bw / 2, y + 14, 10.5, DIM, 'center', 700);
  const cy = y + bh / 2 + 8;
  const pxPerUnit = (bh - 56) / (step * 4);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 24, bw - 6, bh - 30, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    if (v < 0) continue;
    const py = cy - (v - value) * pxPerUnit;
    if (py < y + 26 || py > y + bh - 8) continue;
    if (Math.abs(py - cy) < 17) continue;
    ctx.strokeStyle = accentBelow !== null && v <= accentBelow ? RED : DIM;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + bw - 16, py); ctx.lineTo(x + bw - 7, py); ctx.stroke();
    label(ctx, fmt(v), x + bw - 20, py, 12.5, accentBelow !== null && v <= accentBelow ? RED : TEXT, 'right', 700);
  }
  ctx.restore();
  // current value bug
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(x + bw + 1, cy - 8); ctx.lineTo(x + bw + 11, cy); ctx.lineTo(x + bw + 1, cy + 8);
  ctx.closePath(); ctx.fill();
  panel(ctx, x + 6, cy - 15, bw - 12, 30, 7, 'rgba(8,22,34,0.88)');
  label(ctx, fmt(Math.round(value)), x + bw / 2, cy, 19, TEXT, 'center', 800);
}

function drawSpeedTape(ctx, w, h, state) {
  const knots = state.speed * 1.944;
  tape(ctx, 16, h - 196, 92, 180, knots, 20, (v) => String(v), 'KNOTS', 62);
}
function drawAltTape(ctx, w, h, state) {
  const feet = Math.max(0, state.pos.y * 3.281);
  tape(ctx, w - 108, h - 196, 92, 180, feet, 200, (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v), 'FEET');
  // vertical speed readout under the tape
  const fpm = Math.round(state.vs * 197 / 50) * 50;
  panel(ctx, w - 116, h - 220, 108, 24, 8, INK_SOFT);
  label(ctx, `${fpm >= 0 ? '▲' : '▼'} ${Math.abs(fpm)} fpm`, w - 62, h - 208, 12.5,
    Math.abs(fpm) > 900 ? RED : DIM, 'center', 700);
}

function drawAttitude(ctx, w, h, state) {
  const r = h < 560 ? 37 : 46, cx = w / 2, cy = h - (h < 560 ? 72 : 80);
  panel(ctx, cx - r - 14, cy - r - 10, (r + 14) * 2, (r + 10) * 2 - 6, 14, INK_SOFT);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  const pitchPx = clamp(state.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#3f7fbf';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1.2, r * 3.2, 2.4);
  // pitch ladder
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const py = pitchPx - deg * DEG * r * 1.5;
    const half = deg % 20 === 0 ? 15 : 10;
    ctx.beginPath(); ctx.moveTo(-half, py); ctx.lineTo(half, py); ctx.stroke();
  }
  ctx.restore();
  // fixed aircraft symbol
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 11, cy); ctx.lineTo(cx - 11, cy + 6);
  ctx.moveTo(cx + 30, cy); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx + 11, cy + 6);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.6; ctx.stroke();
  // bank ticks
  for (const deg of [-60, -30, 0, 30, 60]) {
    const a = (deg - 90) * DEG;
    ctx.strokeStyle = deg === 0 ? GOLD : DIM;
    ctx.lineWidth = deg === 0 ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    ctx.lineTo(cx + Math.cos(a) * (r - (deg === 0 ? 10 : 7)), cy + Math.sin(a) * (r - (deg === 0 ? 10 : 7)));
    ctx.stroke();
  }
  const bankPtr = (-state.roll / DEG - 90) * DEG;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankPtr) * (r - 12), cy + Math.sin(bankPtr) * (r - 12));
  ctx.lineTo(cx + Math.cos(bankPtr + 0.09) * (r - 3), cy + Math.sin(bankPtr + 0.09) * (r - 3));
  ctx.lineTo(cx + Math.cos(bankPtr - 0.09) * (r - 3), cy + Math.sin(bankPtr - 0.09) * (r - 3));
  ctx.closePath(); ctx.fill();
}

function drawThrottle(ctx, w, h, state) {
  const bw = 150, x = w / 2 - bw / 2, y = h - 26;
  panel(ctx, x, y, bw, 18, 9, INK_SOFT);
  const fillW = (bw - 8) * clamp(state.throttle, 0, 1);
  const grad = ctx.createLinearGradient(x, 0, x + bw, 0);
  grad.addColorStop(0, '#3fa7c4'); grad.addColorStop(0.7, '#5eeaa0'); grad.addColorStop(1, GOLD);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, Math.max(0, fillW), 10, 5); ctx.fill();
  label(ctx, `THR ${Math.round(state.throttle * 100)}%`, w / 2, y + 9.5, 11, '#0a1c2c', 'center', 800);
}

function drawMinimap(ctx, w, h, state, world, t) {
  const size = clamp(h * 0.30, 118, 168);
  const x = w - size - 16, y = 102;
  panel(ctx, x, y, size, size, 12, 'rgba(10,30,34,0.66)');
  const EXT = 2700;
  const mx = (wx) => x + size / 2 + (wx / EXT) * (size / 2 - 8);
  const mz = (wz) => y + size / 2 + (wz / EXT) * (size / 2 - 8);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = 'rgba(90,140,80,0.35)';
  ctx.fillRect(x, y, size, size);
  // lake
  ctx.fillStyle = 'rgba(90,170,220,0.85)';
  ctx.beginPath();
  ctx.ellipse(mx(LAKE.x), mz(LAKE.z), (LAKE.rx / EXT) * (size / 2 - 8), (LAKE.rz / EXT) * (size / 2 - 8), LAKE.rot, 0, Math.PI * 2);
  ctx.fill();
  // town blob
  ctx.fillStyle = 'rgba(240,220,180,0.8)';
  ctx.beginPath(); ctx.arc(mx(880), mz(-820), size * 0.055, 0, Math.PI * 2); ctx.fill();
  // course line
  ctx.strokeStyle = 'rgba(255,220,140,0.55)';
  ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(330));
  for (const r of world.rings) ctx.lineTo(mx(r.x), mz(r.z));
  ctx.lineTo(mx(0), mz(700)); ctx.lineTo(mx(0), mz(330));
  ctx.stroke(); ctx.setLineDash([]);
  // runway
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.zNear)); ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.zFar)); ctx.stroke();
  // rings
  for (const r of world.rings) {
    const px = mx(r.x), py = mz(r.z);
    ctx.beginPath(); ctx.arc(px, py, r.i === state.nextRing && !r.hit ? 5 + Math.sin(t * 4) * 1.4 : 3.6, 0, Math.PI * 2);
    ctx.fillStyle = r.hit ? GREEN : (r.i === state.nextRing ? GOLD : 'rgba(140,225,255,0.9)');
    ctx.fill();
  }
  // aircraft triangle
  const px = mx(state.pos.x), py = mz(state.pos.z);
  ctx.save();
  ctx.translate(px, py); ctx.rotate(state.yaw);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(8,22,34,0.8)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.4, 6); ctx.lineTo(0, 3.4); ctx.lineTo(-5.4, 6);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N', x + size - 13, y + 14, 12, TEXT, 'center', 800);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(x + size - 13, y + 20); ctx.lineTo(x + size - 17, y + 28); ctx.lineTo(x + size - 9, y + 28);
  ctx.closePath(); ctx.fill();
  void h;
}

function drawTargetArrow(ctx, w, h, state, world, cam, t) {
  if (state.mode !== 'fly' || state.phase === 'takeoff' || state.phase === 'rollout') return;
  let tx, ty, tz, text;
  if (state.phase === 'landing') {
    tx = RUNWAY.x; ty = 6; tz = RUNWAY.zNear - 160; text = 'HOME';
  } else {
    const r = world.rings[state.nextRing];
    if (!r) return;
    tx = r.x; ty = r.y; tz = r.z; text = `RING ${r.i + 1}`;
  }
  const dist = Math.hypot(tx - state.pos.x, ty - state.pos.y, tz - state.pos.z);
  const p = project(cam, tx, ty, tz);
  const inside = p && p.x > 70 && p.x < w - 70 && p.y > 130 && p.y < h - 90;
  if (inside) {
    // small distance tag under the gate itself
    panel(ctx, p.x - 44, p.y + 34, 88, 22, 8, INK_SOFT);
    label(ctx, `${text} · ${Math.round(dist)}m`, p.x, p.y + 45, 12, GOLD, 'center', 800);
    return;
  }
  const bearing = Math.atan2(tx - state.pos.x, -(tz - state.pos.z));
  const rel = wrapAngle(bearing - state.yaw);
  const cx = w / 2, cy = h * 0.46;
  const radius = Math.min(w, h) * 0.36;
  const ang = rel - Math.PI / 2;
  const ax = cx + Math.cos(ang) * radius;
  const ay = cy + Math.sin(ang) * radius * 0.78;
  ctx.save();
  ctx.translate(ax, ay); ctx.rotate(ang + Math.PI / 2);
  ctx.fillStyle = GOLD;
  ctx.shadowColor = '#ffb52e'; ctx.shadowBlur = 14;
  const bob = Math.sin(t * 5) * 3;
  ctx.beginPath();
  ctx.moveTo(0, -17 + bob); ctx.lineTo(12, 8 + bob); ctx.lineTo(0, 2 + bob); ctx.lineTo(-12, 8 + bob);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  panel(ctx, ax - 52, ay + 20, 104, 23, 8, INK_SOFT);
  label(ctx, `${text} · ${Math.round(dist)}m`, ax, ay + 32, 12.5, GOLD, 'center', 800);
}

function drawWarnings(ctx, w, h, state, t) {
  const flash = Math.floor(t * 3.2) % 2 === 0;
  if (state.stall && state.mode === 'fly' && flash) {
    panel(ctx, w / 2 - 92, h * 0.30, 184, 42, 10, 'rgba(120,18,12,0.82)');
    label(ctx, '⚠ STALL', w / 2, h * 0.30 + 22, 24, '#ffe2de', 'center', 900);
  } else if (state.mode === 'fly' && !state.onGround && state.pos.y < 42 && state.vs < -7 && flash) {
    panel(ctx, w / 2 - 92, h * 0.30, 184, 42, 10, 'rgba(120,18,12,0.82)');
    label(ctx, 'PULL UP', w / 2, h * 0.30 + 22, 24, '#ffe2de', 'center', 900);
  }
}

function drawMessage(ctx, w, h, state) {
  const m = state.message;
  if (!m) return;
  const age = state.clock - m.at;
  if (age > m.dur) return;
  const alpha = clamp(Math.min(age / 0.18, (m.dur - age) / 0.45), 0, 1);
  const rise = (1 - clamp(age / 0.35, 0, 1)) * 16;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `900 40px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,22,34,0.55)';
  ctx.fillText(m.text, w / 2 + 3, h * 0.335 + rise + 3);
  ctx.fillStyle = m.color || GOLD;
  ctx.fillText(m.text, w / 2, h * 0.335 + rise);
  if (m.sub) label(ctx, m.sub, w / 2, h * 0.335 + 36 + rise, 17, TEXT, 'center', 700);
  ctx.restore();
}

function drawControlsHint(ctx, w, h, state) {
  if (state.mode !== 'fly' || state.clock - state.startedAt > 16) return;
  const text = '←→ / A D bank · ↑↓ pitch · Shift/Ctrl throttle · Space boost · P pause · M mute';
  ctx.font = `600 13px ${FONT}`;
  const tw = ctx.measureText(text).width + 28;
  panel(ctx, w / 2 - tw / 2, h - 58, tw, 26, 13, 'rgba(8,22,34,0.42)');
  label(ctx, text, w / 2, h - 44, 13, DIM, 'center', 600);
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------
export function titleButtons(w, h) {
  const bw = Math.min(430, w * 0.44);
  const x = 44;
  const diffY = h * 0.545;
  const diffW = (bw - 16) / 3;
  return [
    { id: 'diff0', x, y: diffY, w: diffW, h: 52 },
    { id: 'diff1', x: x + diffW + 8, y: diffY, w: diffW, h: 52 },
    { id: 'diff2', x: x + (diffW + 8) * 2, y: diffY, w: diffW, h: 52 },
    { id: 'fly', x, y: diffY + 66, w: bw, h: 56 },
  ];
}

const DIFF_BLURB = [
  ['CADET', 'wide rings · 5:00'],
  ['PILOT', 'true rings · ×1.5'],
  ['ACE', 'tight · gusts · ×2.2'],
];

export function drawTitle(ctx, w, h, state, t) {
  // soft shade on the left so the type sits over the valley
  const grad = ctx.createLinearGradient(0, 0, w * 0.62, 0);
  grad.addColorStop(0, 'rgba(6,20,36,0.72)');
  grad.addColorStop(0.75, 'rgba(6,20,36,0.38)');
  grad.addColorStop(1, 'rgba(6,20,36,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w * 0.62, h);

  const x = 46;
  label(ctx, 'SKYHAVEN FLYING CLUB PRESENTS', x, h * 0.115, 14, GOLD, 'left', 800);
  ctx.font = `900 ${clamp(h * 0.118, 44, 86)}px ${FONT}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,22,34,0.6)';
  ctx.fillText('SKYHAVEN', x + 3, h * 0.205 + 3);
  ctx.fillText('RING RUN', x + 3, h * 0.205 + clamp(h * 0.118, 44, 86) * 0.98 + 3);
  const titleGrad = ctx.createLinearGradient(x, h * 0.13, x, h * 0.42);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#cfeaff');
  titleGrad.addColorStop(1, '#ffd76a');
  ctx.fillStyle = titleGrad;
  ctx.fillText('SKYHAVEN', x, h * 0.205);
  ctx.fillText('RING RUN', x, h * 0.205 + clamp(h * 0.118, 44, 86) * 0.98);

  label(ctx, 'Take off, thread ten golden rings over the valley,', x, h * 0.465, 17, TEXT, 'left', 600);
  label(ctx, 'then grease the landing back on runway 36.', x, h * 0.465 + 24, 17, TEXT, 'left', 600);

  const buttons = titleButtons(w, h);
  buttons.slice(0, 3).forEach((b, i) => {
    const active = state.difficultyIndex === i;
    panel(ctx, b.x, b.y, b.w, b.h, 12, active ? 'rgba(255,178,46,0.92)' : 'rgba(10,30,48,0.72)');
    label(ctx, DIFF_BLURB[i][0], b.x + b.w / 2, b.y + 17, 16, active ? '#3a2404' : TEXT, 'center', 900);
    label(ctx, DIFF_BLURB[i][1], b.x + b.w / 2, b.y + 37, 10.5, active ? '#5a3c08' : DIM, 'center', 600);
  });
  const fly = buttons[3];
  const pulse = 0.92 + Math.sin(t * 3.2) * 0.08;
  ctx.save();
  ctx.shadowColor = 'rgba(255,178,46,0.8)'; ctx.shadowBlur = 22 * pulse;
  panel(ctx, fly.x, fly.y, fly.w, fly.h, 14, '#ffb52e');
  ctx.restore();
  label(ctx, '✈  TAKE OFF   (Enter)', fly.x + fly.w / 2, fly.y + fly.h / 2 + 1, 22, '#3a2404', 'center', 900);

  // controls, two quiet columns under the button
  const cy = fly.y + fly.h + 30;
  const lines = [
    ['Bank / pitch', '← → ↑ ↓  or  A D W S  ·  mouse steers too'],
    ['Throttle', 'Shift / Ctrl  (or + / −)     Boost  Space'],
    ['Pause · mute · restart', 'P  ·  M  ·  R'],
  ];
  lines.forEach(([k, v], i) => {
    label(ctx, k, x, cy + i * 23, 13.5, GOLD, 'left', 800);
    label(ctx, v, x + 168, cy + i * 23, 13.5, 'rgba(234,246,255,0.92)', 'left', 600);
  });
  if (state.best > 0) {
    label(ctx, `Club record: ${state.best.toLocaleString('en-US')}`, w - 24, h - 24, 14, GOLD, 'right', 800);
  }
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,18,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 190, h / 2 - 104, 380, 208, 18);
  label(ctx, 'PAUSED', w / 2, h / 2 - 62, 36, TEXT, 'center', 900);
  label(ctx, 'The valley waits. Tea?', w / 2, h / 2 - 24, 16, DIM, 'center', 600);
  label(ctx, 'P / Esc — resume', w / 2, h / 2 + 18, 16, GOLD, 'center', 800);
  label(ctx, 'R — restart the run', w / 2, h / 2 + 46, 15, TEXT, 'center', 600);
  label(ctx, 'M — mute', w / 2, h / 2 + 72, 15, TEXT, 'center', 600);
}

export function drawEnd(ctx, w, h, state, t) {
  const win = state.mode === 'win';
  ctx.fillStyle = win ? 'rgba(10,34,26,0.34)' : 'rgba(34,10,10,0.42)';
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(560, w * 0.62), bh = Math.min(430, h * 0.86);
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 20, 'rgba(8,24,38,0.88)');

  if (win) {
    // medal
    const mx = w / 2, my = y + 66;
    ctx.strokeStyle = '#c8402e'; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(mx - 17, my - 46); ctx.lineTo(mx, my - 8); ctx.lineTo(mx + 17, my - 46); ctx.stroke();
    const medal = ctx.createRadialGradient(mx - 9, my - 9, 3, mx, my, 34);
    medal.addColorStop(0, '#fff3c4'); medal.addColorStop(0.6, '#ffc23e'); medal.addColorStop(1, '#d98e12');
    ctx.beginPath(); ctx.arc(mx, my, 31, 0, Math.PI * 2);
    ctx.fillStyle = medal; ctx.fill();
    ctx.strokeStyle = '#a86e0a'; ctx.lineWidth = 2; ctx.stroke();
    label(ctx, '✈', mx, my + 1, 30, '#7a5206', 'center', 900);
    label(ctx, state.rankTitle || 'SKYHAVEN ACE', w / 2, y + 128, 34, GOLD, 'center', 900);
    label(ctx, state.endLine || 'All ten rings and a landing to frame.', w / 2, y + 158, 16, TEXT, 'center', 600);
  } else {
    label(ctx, state.loseReason === 'timeout' ? 'OUT OF TIME' : 'DOWN IN THE VALLEY', w / 2, y + 62, 36, RED, 'center', 900);
    label(ctx, state.endLine || 'The club tractor will fetch her home.', w / 2, y + 98, 16, TEXT, 'center', 600);
  }

  const rows = [
    ['Rings threaded', `${state.ringsHit} / ${state.totalRings}`],
    ['Ring points', state.ringPoints.toLocaleString('en-US')],
    ['Time bonus', state.timeBonus.toLocaleString('en-US')],
    ['Landing bonus', state.landingBonus.toLocaleString('en-US')],
    ['Flight time', fmtTime(state.elapsed)],
    ['Difficulty', `${state.difficulty.name} ×${state.difficulty.mult}`],
  ];
  const rowH = bh < 440 ? 23 : 27;
  const ry = y + (win ? (bh < 440 ? 186 : 196) : 140);
  rows.forEach(([k, v], i) => {
    const yy = ry + i * rowH;
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(160,220,255,0.07)'; ctx.fillRect(x + 26, yy - 13, bw - 52, 26); }
    label(ctx, k, x + 40, yy, 15, DIM, 'left', 600);
    label(ctx, v, x + bw - 40, yy, 15.5, TEXT, 'right', 800);
  });
  const sy = ry + rows.length * rowH + (bh < 440 ? 12 : 16);
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x + 26, sy - 18); ctx.lineTo(x + bw - 26, sy - 18); ctx.stroke();
  label(ctx, 'FINAL SCORE', x + 40, sy + 8, 15, GOLD, 'left', 900);
  label(ctx, state.score.toLocaleString('en-US'), x + bw - 40, sy + 8, 30, TEXT, 'right', 900);
  if (state.newBest) {
    const blink = Math.floor(t * 2.4) % 2 === 0;
    label(ctx, blink ? '★ NEW CLUB RECORD ★' : 'NEW CLUB RECORD', w / 2, sy + 34, 14, GOLD, 'center', 900);
  }
  label(ctx, 'Enter / R — fly again      Esc — clubhouse', w / 2, y + bh - 20, 14, DIM, 'center', 700);
  void lerp;
}
