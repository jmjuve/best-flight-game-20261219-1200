// render.js — Skyhaven's painter. A small hand-rolled 3D projector
// (no libraries): the camera rides behind and above the aircraft,
// the valley is transformed into camera space, clipped against the
// near plane, and painted far-to-near on a 2D canvas — sky and sun,
// snow-capped mountains, patchwork fields fogged with distance,
// river and lake, roads, the runway with its edge lights, then
// houses, pines, glowing rings and clouds sorted by depth, and
// finally the aircraft herself with her shadow on the fields below.

import { clamp, lerp, hash2, mixCss, shade } from './util.js';
import { RUNWAY, LAKE, FIELD_CELL, fieldColor } from './world.js';
import { drawPlane, drawShadow } from './plane.js';

const HAZE = [172, 203, 224];
const SUN_DIR = (() => { const v = [-0.58, 0.40, -0.71]; const l = Math.hypot(...v); return v.map((n) => n / l); })();

export function makeCamera(state, w, h) {
  const yaw = state.yaw;
  const pitch = clamp(state.pitch * 0.55 - 0.035, -0.55, 0.55);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const F = [Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp];
  const R = [Math.cos(yaw), 0, Math.sin(yaw)];
  const U = [
    R[1] * F[2] - R[2] * F[1],
    R[2] * F[0] - R[0] * F[2],
    R[0] * F[1] - R[1] * F[0],
  ];
  const back = state.mode === 'title' ? 38 : 31;
  const pos = [
    state.pos.x - Math.sin(yaw) * back,
    Math.max(6.5, state.pos.y + 10.5 - state.pitch * 7),
    state.pos.z + Math.cos(yaw) * back,
  ];
  return {
    pos, F, R, U, w, h,
    focal: h * 1.06,
    cx: w / 2, cy: h * 0.52,
    roll: state.roll * 0.72,
  };
}

// World point -> camera-space [right, up, forward].
function toCam(cam, x, y, z) {
  const dx = x - cam.pos[0], dy = y - cam.pos[1], dz = z - cam.pos[2];
  return [
    dx * cam.R[0] + dy * cam.R[1] + dz * cam.R[2],
    dx * cam.U[0] + dy * cam.U[1] + dz * cam.U[2],
    dx * cam.F[0] + dy * cam.F[1] + dz * cam.F[2],
  ];
}
function camToScreen(cam, c) {
  let x = cam.cx + (c[0] / c[2]) * cam.focal;
  let y = cam.cy - (c[1] / c[2]) * cam.focal;
  if (cam.roll) {
    const cos = Math.cos(-cam.roll), sin = Math.sin(-cam.roll);
    const dx = x - cam.cx, dy = y - cam.cy;
    x = cam.cx + dx * cos - dy * sin;
    y = cam.cy + dx * sin + dy * cos;
  }
  return { x, y, z: c[2], scale: cam.focal / Math.max(1, c[2]) };
}
export function project(cam, x, y, z) {
  const c = toCam(cam, x, y, z);
  if (c[2] < 2) return null;
  return camToScreen(cam, c);
}

// Filled polygon from world points, clipped to the near plane so
// fields and the runway slide under the camera without popping.
function poly(ctx, cam, pts, fill, stroke = null, lineWidth = 1) {
  let cs = pts.map(([x, y, z]) => toCam(cam, x, y, z));
  const NEAR = 3;
  const clipped = [];
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i], b = cs[(i + 1) % cs.length];
    const ain = a[2] >= NEAR, bin = b[2] >= NEAR;
    if (ain) clipped.push(a);
    if (ain !== bin) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      clipped.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), NEAR]);
    }
  }
  if (clipped.length < 3) return false;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const s = camToScreen(cam, c);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  return true;
}

function fogged(hex, dist, amount = 1) {
  const t = clamp((dist - 900) / 3400, 0, 0.82) * amount;
  if (t <= 0.01) return hex;
  const n = parseInt(hex.slice(1), 16);
  return mixCss([(n >> 16) & 255, (n >> 8) & 255, n & 255], HAZE, t);
}

export function drawScene(ctx, w, h, state, world, t) {
  const cam = makeCamera(state, w, h);
  drawSky(ctx, w, h, cam, t);
  drawMountains(ctx, cam, world);
  drawGround(ctx, cam, world, state);
  drawWater(ctx, cam, world, t);
  drawRoads(ctx, cam);
  drawRunway(ctx, cam, t, state);
  drawObjects(ctx, cam, world, state, t);
  drawBalloon(ctx, cam, t);
  drawBirds(ctx, cam, t);
  drawClouds(ctx, cam, world, t);
  drawParticles(ctx, cam, state);

  // aircraft shadow on the fields
  const alt = state.pos.y;
  if (alt < 320 && state.mode !== 'title') {
    const sp = project(cam, state.pos.x + 14, 0.4, state.pos.z + 10);
    if (sp) {
      const a = clamp(0.42 - alt / 800, 0, 0.42);
      drawShadow(ctx, sp.x, sp.y, clamp(15 * sp.scale, 8, 190), a, state.roll);
    }
  }

  // the aircraft herself, centre-frame, banking with the turn
  const halfSpan = clamp(w * 0.158, 118, 238);
  const planeY = h * 0.605 + clamp(state.pitch, -0.4, 0.5) * h * 0.05;
  drawPlane(ctx, w / 2, planeY, halfSpan, state.roll, state.pitch, state.throttle, t, {
    stall: state.stall && state.mode === 'fly',
    crashed: state.mode === 'lose' && state.loseReason === 'crash',
    gear: state.pos.y < 130 || state.phase === 'landing' || state.onGround,
  });

  drawSpeedStreaks(ctx, w, h, state, t);
  // gentle vignette to seat the eye
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
  vg.addColorStop(0, 'rgba(6,18,30,0)');
  vg.addColorStop(1, 'rgba(6,18,30,0.30)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  return cam;
}

function drawSky(ctx, w, h, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2e6db4');
  g.addColorStop(0.38, '#6fa8d8');
  g.addColorStop(0.62, '#bcd9ea');
  g.addColorStop(0.78, '#f2dfba');
  g.addColorStop(1, '#e8d9b8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // sun with a warm halo, fixed in the north-west afternoon sky
  const sp = project(cam,
    cam.pos[0] + SUN_DIR[0] * 4200,
    cam.pos[1] + SUN_DIR[1] * 4200,
    cam.pos[2] + SUN_DIR[2] * 4200);
  if (sp && sp.x > -300 && sp.x < w + 300 && sp.y > -300 && sp.y < h) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, h * 0.55);
    halo.addColorStop(0, 'rgba(255,246,214,0.95)');
    halo.addColorStop(0.12, 'rgba(255,236,180,0.55)');
    halo.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sp.x - h * 0.55, sp.y - h * 0.55, h * 1.1, h * 1.1);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, h * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8e0'; ctx.fill();
  }
}

function drawMountains(ctx, cam, world) {
  const list = world.mountains
    .map((m) => ({ m, d: Math.hypot(m.x - cam.pos[0], m.z - cam.pos[2]) }))
    .sort((a, b) => b.d - a.d);
  for (const { m, d } of list) {
    const c = toCam(cam, m.x, 0, m.z);
    if (c[2] < 60) continue;
    const rx = cam.R[0] * m.w / 2, rz = cam.R[2] * m.w / 2;
    const peak = [m.x, m.h, m.z];
    const left = [m.x - rx, -30, m.z - rz];
    const right = [m.x + rx, -30, m.z + rz];
    const base = fogged(m.tone < 0.5 ? '#5d7d94' : '#6b8aa3', d, 1.05);
    const lit = fogged('#87a9bf', d, 0.9);
    poly(ctx, cam, [left, peak, [m.x, -30, m.z]], lit);
    poly(ctx, cam, [[m.x, -30, m.z], peak, right], base);
    // snow cap
    const sy = m.h * m.snow;
    const sw = (1 - m.snow) * m.w / 2;
    const srx = cam.R[0] * sw, srz = cam.R[2] * sw;
    poly(ctx, cam, [
      [m.x - srx, sy, m.z - srz], peak, [m.x + srx * 0.4, sy * 0.97, m.z + srz * 0.4],
      [m.x + srx, sy * 1.02, m.z + srz],
    ], fogged('#f4f9fc', d, 0.75));
  }
}

function drawGround(ctx, cam, world, state) {
  const RADIUS = 3700;
  const cx0 = Math.floor((cam.pos[0] - RADIUS) / FIELD_CELL);
  const cx1 = Math.floor((cam.pos[0] + RADIUS) / FIELD_CELL);
  const cz0 = Math.floor((cam.pos[2] - RADIUS) / FIELD_CELL);
  const cz1 = Math.floor((cam.pos[2] + RADIUS) / FIELD_CELL);
  const cells = [];
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const x = cx * FIELD_CELL + FIELD_CELL / 2;
      const z = cz * FIELD_CELL + FIELD_CELL / 2;
      const d = Math.hypot(x - cam.pos[0], z - cam.pos[2]);
      if (d > RADIUS) continue;
      // only cells at least partly in front of the camera
      if (toCam(cam, x, 0, z)[2] < -FIELD_CELL) continue;
      cells.push({ cx, cz, d });
    }
  }
  cells.sort((a, b) => b.d - a.d);
  for (const { cx, cz, d } of cells) {
    const x0 = cx * FIELD_CELL, z0 = cz * FIELD_CELL;
    const col = fogged(fieldColor(cx, cz, world.seed), d);
    // hedgerow edge: slightly darker stroke gives the patchwork its quilt feel
    poly(ctx, cam, [
      [x0, 0, z0], [x0 + FIELD_CELL, 0, z0],
      [x0 + FIELD_CELL, 0, z0 + FIELD_CELL], [x0, 0, z0 + FIELD_CELL],
    ], col, d < 2200 ? 'rgba(46,74,38,0.35)' : null, 1);
    // plough lines on near fields
    if (d < 950 && hash2(cx, cz, 99) > 0.55) {
      ctx.strokeStyle = 'rgba(60,80,40,0.18)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const a = project(cam, x0 + (FIELD_CELL / 6) * i, 0.2, z0);
        const b = project(cam, x0 + (FIELD_CELL / 6) * i, 0.2, z0 + FIELD_CELL);
        if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
  }
  void state;
}

function ribbon(ctx, cam, pts, width, fill, y = 0.35) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * width / 2, nz = (dx / len) * width / 2;
    poly(ctx, cam, [
      [a.x + nx, y, a.z + nz], [a.x - nx, y, a.z - nz],
      [b.x - nx, y, b.z - nz], [b.x + nx, y, b.z + nz],
    ], fill);
  }
}

function drawWater(ctx, cam, world, t) {
  // river: sandy bank ribbon under a blue one, with a bright thread
  ribbon(ctx, cam, world.riverPts, 62, '#c9b98d', 0.25);
  ribbon(ctx, cam, world.riverPts, 46, '#3f7fae', 0.45);
  ribbon(ctx, cam, world.riverPts, 16, 'rgba(150,205,235,0.55)', 0.6);
  // lake: shore ring, body, sun glitter
  const shore = [], body = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot);
    for (const [arr, grow] of [[shore, 1.045], [body, 1]]) {
      const lx = Math.cos(a) * LAKE.rx * grow, lz = Math.sin(a) * LAKE.rz * grow;
      arr.push([LAKE.x + lx * c - lz * s, 0.4, LAKE.z + lx * s + lz * c]);
    }
  }
  poly(ctx, cam, shore, '#d3bf96');
  poly(ctx, cam, body, '#3d7cab');
  // glitter strokes that shimmer with time
  ctx.strokeStyle = 'rgba(220,242,255,0.5)';
  for (let i = 0; i < 26; i++) {
    const hx = hash2(i, 7, world.seed), hz = hash2(i, 13, world.seed);
    const x = LAKE.x + (hx - 0.5) * LAKE.rx * 1.5;
    const z = LAKE.z + (hz - 0.5) * LAKE.rz * 1.5;
    const p = project(cam, x, 0.7, z);
    if (!p) continue;
    const wdt = clamp(26 * p.scale, 2, 42) * (0.7 + 0.3 * Math.sin(t * 2 + i * 1.7));
    ctx.lineWidth = clamp(1.6 * p.scale, 0.6, 2.4);
    ctx.beginPath(); ctx.moveTo(p.x - wdt / 2, p.y); ctx.lineTo(p.x + wdt / 2, p.y); ctx.stroke();
  }
}

function drawRoads(ctx, cam) {
  const toTown = [
    { x: 96, z: 330 }, { x: 320, z: 120 }, { x: 540, z: -240 },
    { x: 720, z: -560 }, { x: 860, z: -790 },
  ].map((p) => ({ x: p.x, z: p.z }));
  const toHamlet = [
    { x: -96, z: 380 }, { x: -420, z: 420 }, { x: -800, z: 430 }, { x: -1120, z: 425 },
  ];
  ribbon(ctx, cam, toTown, 17, '#a89a7e', 0.3);
  ribbon(ctx, cam, toTown, 12, '#8d8271', 0.42);
  ribbon(ctx, cam, toHamlet, 15, '#a89a7e', 0.3);
  ribbon(ctx, cam, toHamlet, 10, '#8d8271', 0.42);
}

function drawRunway(ctx, cam, t, state) {
  const { x, zNear, zFar, width } = RUNWAY;
  const hw = width / 2;
  // grass strip + asphalt
  poly(ctx, cam, [[x - hw - 26, 0.22, zNear + 60], [x + hw + 26, 0.22, zNear + 60],
    [x + hw + 26, 0.22, zFar - 60], [x - hw - 26, 0.22, zFar - 60]], '#6f9e42');
  poly(ctx, cam, [[x - hw, 0.5, zNear], [x + hw, 0.5, zNear],
    [x + hw, 0.5, zFar], [x - hw, 0.5, zFar]], '#3d434b');
  // edge lines
  for (const side of [-1, 1]) {
    poly(ctx, cam, [[x + side * (hw - 2.2), 0.62, zNear], [x + side * (hw - 0.8), 0.62, zNear],
      [x + side * (hw - 0.8), 0.62, zFar], [x + side * (hw - 2.2), 0.62, zFar]], '#eef2f4');
  }
  // threshold piano keys at both ends
  for (const zEnd of [zNear - 14, zFar + 14]) {
    const dir = zEnd === zNear - 14 ? -1 : 1;
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const kx = x + i * 5.6;
      poly(ctx, cam, [[kx - 1.7, 0.62, zEnd], [kx + 1.7, 0.62, zEnd],
        [kx + 1.7, 0.62, zEnd + dir * 34], [kx - 1.7, 0.62, zEnd + dir * 34]], '#f4f7f8');
    }
  }
  // centreline dashes + touchdown zone marks
  for (let z = zNear - 70; z > zFar + 60; z -= 62) {
    poly(ctx, cam, [[x - 0.9, 0.62, z], [x + 0.9, 0.62, z],
      [x + 0.9, 0.62, z - 30], [x - 0.9, 0.62, z - 30]], 'rgba(244,247,248,0.92)');
  }
  for (const dz of [150, 230]) {
    for (const side of [-1, 1]) {
      poly(ctx, cam, [[x + side * 8 - 1.6, 0.62, zNear - dz], [x + side * 8 + 1.6, 0.62, zNear - dz],
        [x + side * 8 + 1.6, 0.62, zNear - dz - 34], [x + side * 8 - 1.6, 0.62, zNear - dz - 34]], '#f4f7f8');
    }
  }
  // runway designator, painted flat (drawn as a billboard hugging the tarmac)
  const num = project(cam, x, 0.8, zNear - 108);
  if (num && num.scale > 0.06) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.42);
    ctx.font = `800 ${clamp(44 * num.scale, 6, 90)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(244,247,248,0.95)';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // edge lights: amber, chasing toward the far end when you are landing
  for (let z = zNear; z >= zFar; z -= 72) {
    for (const side of [-1, 1]) {
      const p = project(cam, x + side * (hw + 4), 1.1, z);
      if (!p) continue;
      const chase = state.phase === 'landing'
        ? ((Math.floor(t * 6) + Math.round((zNear - z) / 72)) % 5 === 0) : false;
      const r = clamp(1.5 * p.scale, 1, 5) * (chase ? 1.9 : 1);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = chase ? '#ffe9a8' : '#f2b64f';
      ctx.shadowColor = '#f2b64f'; ctx.shadowBlur = chase ? 12 : 4;
      ctx.fill(); ctx.shadowBlur = 0;
    }
  }
  // PAPI glidepath lights beside the landing threshold
  for (let i = 0; i < 4; i++) {
    const p = project(cam, x - hw - 14 - i * 5, 1.2, zNear - 190);
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(1.7 * p.scale, 1, 6), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff5040';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
    ctx.fill(); ctx.shadowBlur = 0;
  }
  drawWindsock(ctx, cam, t);
}

function drawWindsock(ctx, cam, t) {
  const base = project(cam, 66, 0, 360);
  const top = project(cam, 66, 13, 360);
  if (!base || !top) return;
  ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = clamp(0.5 * base.scale, 1, 4);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const wave = Math.sin(t * 3.2) * 0.16;
  const len = clamp(11 * top.scale, 6, 90);
  const droop = clamp(3.2 * top.scale, 2, 26);
  for (let i = 0; i < 4; i++) {
    const x0 = top.x + (len / 4) * i, y0 = top.y + droop * (i / 4) + Math.sin(t * 3.2 - i) * 2;
    const x1 = top.x + (len / 4) * (i + 1), y1 = top.y + droop * ((i + 1) / 4) + Math.sin(t * 3.2 - i - 1) * 2;
    const r0 = clamp((2.4 - i * 0.42) * top.scale, 1.5, 15);
    const r1 = clamp((2.4 - (i + 1) * 0.42) * top.scale, 1.2, 13);
    ctx.fillStyle = i % 2 ? '#f4f7f8' : '#e86a2a';
    ctx.beginPath();
    ctx.moveTo(x0, y0 - r0); ctx.lineTo(x1, y1 - r1); ctx.lineTo(x1, y1 + r1); ctx.lineTo(x0, y0 + r0);
    ctx.closePath(); ctx.fill();
  }
  void wave;
}

// Houses, trees and rings in one depth-sorted pass.
function drawObjects(ctx, cam, world, state, t) {
  const items = [];
  for (const b of world.buildings) {
    const d = Math.hypot(b.x - cam.pos[0], b.z - cam.pos[2]);
    if (d < 3300 && toCam(cam, b.x, b.h, b.z)[2] > -80) items.push({ kind: 'b', o: b, d });
  }
  for (const tr of world.trees) {
    const d = Math.hypot(tr.x - cam.pos[0], tr.z - cam.pos[2]);
    if (d < 2700 && toCam(cam, tr.x, tr.h, tr.z)[2] > -40) items.push({ kind: 't', o: tr, d });
  }
  for (const r of world.rings) {
    const d = Math.hypot(r.x - cam.pos[0], r.y - cam.pos[1], r.z - cam.pos[2]);
    items.push({ kind: 'r', o: r, d });
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    if (it.kind === 'b') drawBuilding(ctx, cam, it.o, it.d);
    else if (it.kind === 't') drawTree(ctx, cam, it.o, it.d);
    else drawRing(ctx, cam, it.o, state, t);
  }
}

function drawBuilding(ctx, cam, b, dist) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const corner = (lx, lz, y) => [b.x + lx * c - lz * s, y, b.z + lx * s + lz * c];
  const hw = b.w / 2, hd = b.d / 2;
  const ground = [corner(-hw, -hd, 0), corner(hw, -hd, 0), corner(hw, hd, 0), corner(-hw, hd, 0)];
  const eave = ground.map(([x, , z]) => [x, b.h, z]);
  // walls: shade by which way each face points relative to the sun
  for (let i = 0; i < 4; i++) {
    const a = ground[i], bb = ground[(i + 1) % 4];
    const mx = (a[0] + bb[0]) / 2 - b.x, mz = (a[2] + bb[2]) / 2 - b.z;
    const facing = (mx * SUN_DIR[0] + mz * SUN_DIR[2]) / (Math.hypot(mx, mz) || 1);
    const col = fogged(b.wall, dist);
    poly(ctx, cam, [a, bb, eave[(i + 1) % 4], eave[i]],
      facing > 0.15 ? col : shade(b.wall, 0.78));
  }
  // pitched roof: ridge along the longer axis
  const roofH = b.hangar ? b.h * 0.32 : 5 + b.w * 0.16;
  const alongX = b.w >= b.d;
  const r0 = alongX ? corner(-hw, 0, b.h + roofH) : corner(0, -hd, b.h + roofH);
  const r1 = alongX ? corner(hw, 0, b.h + roofH) : corner(0, hd, b.h + roofH);
  if (alongX) {
    poly(ctx, cam, [eave[0], eave[1], r1, r0], fogged(b.roof, dist));
    poly(ctx, cam, [eave[2], eave[3], r0, r1], shade(b.roof, 0.8));
    poly(ctx, cam, [eave[1], eave[2], r1], shade(b.wall, 0.92));
    poly(ctx, cam, [eave[3], eave[0], r0], shade(b.wall, 0.92));
  } else {
    poly(ctx, cam, [eave[1], eave[2], r1, r0], fogged(b.roof, dist));
    poly(ctx, cam, [eave[3], eave[0], r0, r1], shade(b.roof, 0.8));
    poly(ctx, cam, [eave[0], eave[1], r0], shade(b.wall, 0.92));
    poly(ctx, cam, [eave[2], eave[3], r1], shade(b.wall, 0.92));
  }
  if (b.tower) {
    // little spire on the church tower
    const top = [b.x, b.h + roofH + 17, b.z];
    poly(ctx, cam, [corner(-hw * 0.8, -hd * 0.8, b.h + roofH), corner(hw * 0.8, -hd * 0.8, b.h + roofH), top], '#4c6a7a');
    poly(ctx, cam, [corner(hw * 0.8, hd * 0.8, b.h + roofH), corner(-hw * 0.8, hd * 0.8, b.h + roofH), top], '#3e5a68');
  }
  // lit windows when close enough to read them
  if (dist < 900) {
    const p = project(cam, b.x, b.h * 0.55, b.z);
    if (p && p.scale > 0.25) {
      ctx.fillStyle = 'rgba(255,214,140,0.9)';
      const ww = clamp(2.6 * p.scale, 1, 7), wh = ww * 1.35;
      const cols = Math.max(1, Math.floor(b.w / 11));
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < 2; j++) {
          if (hash2(i * 31 + b.x | 0, j * 17 + b.z | 0, 5) < 0.45) continue;
          ctx.fillRect(p.x + (i - cols / 2) * ww * 2.1, p.y + (j - 0.5) * wh * 2.0, ww, wh);
        }
      }
    }
  }
}

function drawTree(ctx, cam, tr, dist) {
  const base = project(cam, tr.x, 0, tr.z);
  if (!base) return;
  const hPx = tr.h * base.scale;
  if (hPx < 2.5) return;
  const fogT = clamp((dist - 900) / 2400, 0, 0.75);
  const greens = tr.pine ? ['#2e5d3a', '#356b42', '#2a5434'] : ['#4d7d33', '#5c8f3a', '#679c40'];
  const col = mixCss(
    (() => { const n = parseInt(greens[(tr.tone * 3) | 0].slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; })(),
    HAZE, fogT);
  ctx.strokeStyle = 'rgba(80,58,38,0.85)';
  ctx.lineWidth = clamp(hPx * 0.05, 0.6, 4);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - hPx * 0.34); ctx.stroke();
  ctx.fillStyle = col;
  if (tr.pine) {
    for (let i = 0; i < 3; i++) {
      const yBase = base.y - hPx * (0.22 + i * 0.24);
      const halfW = hPx * (0.30 - i * 0.075);
      ctx.beginPath();
      ctx.moveTo(base.x - halfW, yBase);
      ctx.lineTo(base.x + halfW, yBase);
      ctx.lineTo(base.x, yBase - hPx * 0.34);
      ctx.closePath(); ctx.fill();
    }
  } else {
    const r = hPx * 0.34;
    ctx.beginPath(); ctx.arc(base.x, base.y - hPx * 0.68, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(base.x - r * 0.62, base.y - hPx * 0.52, r * 0.68, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(base.x + r * 0.62, base.y - hPx * 0.52, r * 0.68, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,246,200,0.20)';
    ctx.beginPath(); ctx.arc(base.x - r * 0.3, base.y - hPx * 0.8, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRing(ctx, cam, ring, state, t) {
  const isNext = state.nextRing === ring.i && !ring.hit;
  if (ring.hit && t - ring.hitAt > 1.6) return;
  // basis vectors in the ring plane
  const n = [ring.nx, ring.ny, ring.nz];
  const up0 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u = [up0[1] * n[2] - up0[2] * n[1], up0[2] * n[0] - up0[0] * n[2], up0[0] * n[1] - up0[1] * n[0]];
  const ul = Math.hypot(...u) || 1; u = u.map((v) => v / ul);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const radius = state.ringRadius || 26;
  const pulse = isNext ? 1 + Math.sin(t * 3.4) * 0.035 : 1;
  const pts = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const ca = Math.cos(a) * radius * pulse, sa = Math.sin(a) * radius * pulse;
    pts.push([
      ring.x + u[0] * ca + v[0] * sa,
      ring.y + u[1] * ca + v[1] * sa,
      ring.z + u[2] * ca + v[2] * sa,
    ]);
  }
  const centre = project(cam, ring.x, ring.y, ring.z);
  const scale = centre ? centre.scale : 0.2;
  const lineW = clamp(radius * scale * 0.16, 2, 30);

  if (ring.hit) {
    const fade = clamp(1 - (t - ring.hitAt) / 1.6, 0, 1);
    poly(ctx, cam, pts, `rgba(120,255,170,${0.30 * fade})`,
      `rgba(140,255,190,${0.9 * fade})`, lineW);
    return;
  }
  if (isNext) {
    // translucent gold disc + glowing rim + rotating chevron dashes
    poly(ctx, cam, pts, 'rgba(255,196,64,0.13)');
    ctx.save();
    ctx.shadowColor = '#ffb52e'; ctx.shadowBlur = 22;
    poly(ctx, cam, pts, null, '#ffc23e', lineW);
    ctx.restore();
    poly(ctx, cam, pts, null, 'rgba(255,246,214,0.95)', Math.max(1.4, lineW * 0.36));
    // orbiting marker orbs so the gate reads from any angle
    for (let i = 0; i < 8; i++) {
      const a = t * 1.5 + (i / 8) * Math.PI * 2;
      const ca = Math.cos(a) * radius * 1.14, sa = Math.sin(a) * radius * 1.14;
      const p = project(cam,
        ring.x + u[0] * ca + v[0] * sa,
        ring.y + u[1] * ca + v[1] * sa,
        ring.z + u[2] * ca + v[2] * sa);
      if (!p) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1.6, 9), 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a8'; ctx.shadowColor = '#ffb52e'; ctx.shadowBlur = 12;
      ctx.fill(); ctx.shadowBlur = 0;
    }
    // gate number floating above the rim
    const top = project(cam, ring.x + v[0] * radius * 1.32, ring.y + v[1] * radius * 1.32, ring.z + v[2] * radius * 1.32);
    if (top && top.scale > 0.05) {
      ctx.font = `800 ${clamp(17 * top.scale, 11, 44)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(60,38,4,0.55)';
      const label = String(ring.i + 1);
      ctx.fillText(label, top.x + 2, top.y + 2);
      ctx.fillStyle = '#ffd76a';
      ctx.fillText(label, top.x, top.y);
    }
    // light beam to the ground so you can spot it across the valley
    const foot = project(cam, ring.x, 0, ring.z);
    if (centre && foot) {
      const grad = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
      grad.addColorStop(0, 'rgba(255,196,64,0.30)');
      grad.addColorStop(1, 'rgba(255,196,64,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = clamp(3.2 * scale, 1.5, 14);
      ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
    }
  } else {
    poly(ctx, cam, pts, 'rgba(110,220,255,0.05)', 'rgba(120,225,255,0.55)', Math.max(1.6, lineW * 0.55));
  }
}

function drawBalloon(ctx, cam, t) {
  // the valley's sightseeing balloon, drifting over the east fields
  const x = 1520 + Math.sin(t * 0.021) * 260;
  const y = 395 + Math.sin(t * 0.13) * 16;
  const z = -980 + Math.cos(t * 0.017) * 220;
  const p = project(cam, x, y, z);
  if (!p || p.scale < 0.02) return;
  const r = clamp(34 * p.scale, 4, 130);
  const stripes = ['#c8402e', '#f6c453', '#17707c', '#f7efdd', '#c8402e', '#f6c453', '#17707c'];
  ctx.save();
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.82, r, 0, 0, Math.PI * 2); ctx.clip();
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    const sx = p.x - r * 0.82 + (i / stripes.length) * r * 1.64;
    ctx.fillRect(sx, p.y - r, r * 1.64 / stripes.length + 1, r * 2);
  });
  const sh = ctx.createLinearGradient(p.x - r, 0, p.x + r, 0);
  sh.addColorStop(0, 'rgba(20,30,50,0.34)'); sh.addColorStop(0.45, 'rgba(20,30,50,0)');
  sh.addColorStop(1, 'rgba(20,30,50,0.22)');
  ctx.fillStyle = sh; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(70,50,30,0.8)'; ctx.lineWidth = clamp(r * 0.03, 0.7, 2.4);
  ctx.beginPath();
  ctx.moveTo(p.x - r * 0.42, p.y + r * 0.82); ctx.lineTo(p.x - r * 0.2, p.y + r * 1.34);
  ctx.moveTo(p.x + r * 0.42, p.y + r * 0.82); ctx.lineTo(p.x + r * 0.2, p.y + r * 1.34);
  ctx.stroke();
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(p.x - r * 0.24, p.y + r * 1.34, r * 0.48, r * 0.34);
  ctx.fillStyle = '#6f4525';
  ctx.fillRect(p.x - r * 0.24, p.y + r * 1.34, r * 0.48, r * 0.09);
}

function drawBirds(ctx, cam, t) {
  // a skein of swallows working the lake shore
  for (let i = 0; i < 9; i++) {
    const a = t * 0.09 + i * 0.55;
    const x = -1250 + Math.cos(a) * (330 + i * 26);
    const z = -1150 + Math.sin(a) * (260 + i * 20);
    const y = 150 + Math.sin(t * 0.7 + i * 1.3) * 14 + i * 3;
    const p = project(cam, x, y, z);
    if (!p || p.scale < 0.03) continue;
    const s = clamp(3.4 * p.scale, 1.6, 13);
    const flap = Math.sin(t * 9 + i * 1.9) * s * 0.55;
    ctx.strokeStyle = 'rgba(34,48,60,0.85)';
    ctx.lineWidth = clamp(s * 0.16, 0.8, 2.2);
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.24, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.24, p.x + s, p.y - flap);
    ctx.stroke();
  }
}

function drawClouds(ctx, cam, world, t) {
  const list = world.clouds
    .map((c) => {
      const x = ((c.x + t * 7 + 3500) % 7000) - 3500;
      return { c, x, d: Math.hypot(x - cam.pos[0], c.y - cam.pos[1], c.z - cam.pos[2]) };
    })
    .sort((a, b) => b.d - a.d);
  for (const { c, x, d } of list) {
    const p = project(cam, x, c.y, c.z);
    if (!p) continue;
    const s = c.s * p.scale;
    if (s < 6) continue;
    const alpha = clamp(1.05 - d / 5200, 0.18, 0.78);
    for (let i = 0; i < c.puffs; i++) {
      const hx = hash2(i, c.seed | 0, 3) - 0.5;
      const hy = hash2(i, c.seed | 0, 9) - 0.5;
      const pr = s * (0.30 + hash2(i, c.seed | 0, 21) * 0.26);
      const px = p.x + hx * s * 1.25, py = p.y + hy * s * 0.34;
      // shaded belly then lit top
      ctx.fillStyle = `rgba(176,196,216,${alpha * 0.85})`;
      ctx.beginPath(); ctx.ellipse(px, py + pr * 0.22, pr, pr * 0.52, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,252,246,${alpha})`;
      ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.58, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawParticles(ctx, cam, state) {
  for (const pt of state.particles || []) {
    const p = project(cam, pt.x, pt.y, pt.z);
    if (!p) continue;
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(pt.size * p.scale, 0.8, 11), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSpeedStreaks(ctx, w, h, state, t) {
  if (state.mode !== 'fly' || state.speed < 62) return;
  const amt = clamp((state.speed - 62) / 55, 0, 1);
  ctx.strokeStyle = `rgba(240,248,255,${0.20 * amt})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const seed = hash2(i, Math.floor(t * 9), 4);
    const ang = hash2(i, 3, 8) * Math.PI * 2;
    const r0 = (0.34 + seed * 0.3) * Math.max(w, h);
    const r1 = r0 + 40 + amt * 90;
    const cx = w / 2, cy = h * 0.52;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.62);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.62);
    ctx.stroke();
  }
}

export { lerp };
