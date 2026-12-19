// world.js — the valley of Skyhaven, built once from a seed.
//
// Layout (metres, +x east, +z south, ground at y=0):
//   * Skyhaven field: a northbound runway on the valley floor at x=0,
//     z from +420 (threshold you start on) to -580.
//   * A patchwork of farm fields, a river that bends from the north-east
//     hills down to a lake in the west, a market town east of the field,
//     a hamlet in the south-west, pine woods, and a ring of snow-capped
//     mountains holding the whole bowl together.
//   * The ring course: ten gates that tour the valley and bring you
//     back over the lake for a northbound final approach.
//
// Nothing here renders; render.js walks these lists each frame.

import { makeRng, hash2, clamp, dist2d, yawOf } from './util.js';

export const RUNWAY = {
  x: 0, zNear: 420, zFar: -580, width: 46,
  get length() { return this.zNear - this.zFar; },
  get centerZ() { return (this.zNear + this.zFar) / 2; },
};
export const START = { x: 0, y: 2.2, z: 330, yaw: 0 };

export const LAKE = { x: -1550, z: -1450, rx: 950, rz: 620, rot: -0.35 };
export const TOWN = { x: 880, z: -820 };
export const HAMLET = { x: -1150, z: 420 };

// The course. Each gate's facing (normal) is derived from its
// neighbours so you always thread it along the line of the tour.
const COURSE = [
  [0, 125, -1150],
  [480, 165, -1750],
  [1150, 215, -1950],
  [1700, 175, -1300],
  [1800, 245, -450],
  [1350, 305, 300],
  [620, 265, 820],
  [-280, 205, 1010],
  [-1080, 175, 620],
  [-950, 145, -380],
];

export function buildWorld(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);

  // ---- rings -------------------------------------------------------------
  const rings = COURSE.map(([x, y, z], i) => {
    const prev = i === 0 ? [START.x, 90, START.z] : COURSE[i - 1];
    const next = i === COURSE.length - 1 ? [0, 70, 900] : COURSE[i + 1];
    let nx = next[0] - prev[0], ny = next[1] - prev[1], nz = next[2] - prev[2];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    return { i, x, y, z, nx, ny, nz, hit: false, hitAt: -99, flash: 0 };
  });

  // ---- river: a smooth ribbon from the NE hills to the lake, then south --
  const riverPts = [];
  const riverCtrl = [
    [2650, -2750], [2050, -2150], [1650, -1500], [1150, -1050],
    [620, -1180], [80, -1350], [-620, -1420], [-1250, -1400],
    [-1850, -1150], [-2150, -500], [-2050, 250], [-2350, 1100], [-2200, 2100],
  ];
  for (let i = 0; i < riverCtrl.length - 1; i++) {
    const [ax, az] = riverCtrl[i], [bx, bz] = riverCtrl[i + 1];
    const steps = 14;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      // gentle meander perpendicular to the segment
      const mx = Math.sin((i + t) * 2.4) * 55;
      riverPts.push({ x: ax + (bx - ax) * t + mx * 0.4, z: az + (bz - az) * t + mx * 0.25 });
    }
  }
  riverPts.push({ x: riverCtrl.at(-1)[0], z: riverCtrl.at(-1)[1] });

  // ---- town + hamlet buildings -------------------------------------------
  const buildings = [];
  const roofPalette = ['#b5523c', '#8f4a3a', '#c46a45', '#7d5a48', '#a34d3f', '#96503e'];
  const wallPalette = ['#f2e4c8', '#ecd9b8', '#e8dcc4', '#f6ecd8', '#e2d2ae', '#efe0c2'];
  function addTown(cx, cz, count, spread, tall) {
    for (let i = 0; i < count; i++) {
      // streets: snap half the houses to a loose grid, scatter the rest
      let x, z;
      if (i % 2 === 0) {
        x = cx + Math.round((rng() - 0.5) * spread / 64) * 64 + (rng() - 0.5) * 14;
        z = cz + Math.round((rng() - 0.5) * spread / 64) * 64 + (rng() - 0.5) * 14;
      } else {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * spread * 0.55;
        x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r * 0.8;
      }
      if (Math.abs(x - RUNWAY.x) < 130 && z > RUNWAY.zFar - 200 && z < RUNWAY.zNear + 200) continue;
      const w = 22 + rng() * 26, d = 20 + rng() * 24;
      const h = (i % 17 === 0 ? 58 : 13 + rng() * 26) * tall; // a church tower now and then
      buildings.push({
        x, z, w, d, h,
        rot: (rng() - 0.5) * 0.5,
        wall: wallPalette[(rng() * wallPalette.length) | 0],
        roof: roofPalette[(rng() * roofPalette.length) | 0],
        tower: i % 17 === 0,
      });
    }
  }
  addTown(TOWN.x, TOWN.z, 130, 760, 1);
  addTown(HAMLET.x, HAMLET.z, 46, 430, 0.8);
  // hangars + clubhouse beside the runway
  buildings.push(
    { x: 105, z: 250, w: 58, d: 42, h: 17, rot: 0, wall: '#d8dee2', roof: '#5d7d8c', hangar: true },
    { x: 105, z: 165, w: 58, d: 42, h: 17, rot: 0, wall: '#cfd8dc', roof: '#54707f', hangar: true },
    { x: -100, z: 300, w: 44, d: 30, h: 15, rot: 0, wall: '#f2e4c8', roof: '#b5523c' },
    { x: -100, z: -420, w: 40, d: 28, h: 14, rot: 0, wall: '#ecd9b8', roof: '#8f4a3a' },
  );

  // ---- trees: woods on the rises, avenues near town, none on the strip ---
  const trees = [];
  const woods = [
    [1500, -1750, 520], [-1750, -150, 560], [1950, 650, 600],
    [-650, 1550, 520], [900, 1500, 460], [-2400, -1900, 520], [250, -2350, 480],
  ];
  for (const [cx, cz, r] of woods) {
    const n = 150;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * r;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      if (inLake(x, z, 1.05)) continue;
      trees.push({ x, z, h: 15 + rng() * 17, pine: rng() < 0.72, tone: rng() });
    }
  }
  for (let i = 0; i < 420; i++) {
    const x = (rng() - 0.5) * 5600, z = (rng() - 0.5) * 5600;
    if (inLake(x, z, 1.08)) continue;
    if (Math.abs(x) < 120 && z > RUNWAY.zFar - 260 && z < RUNWAY.zNear + 320) continue;
    if (dist2d(x, z, TOWN.x, TOWN.z) < 330) continue;
    trees.push({ x, z, h: 12 + rng() * 16, pine: rng() < 0.45, tone: rng() });
  }

  // ---- mountains: a broken ring of peaks around the bowl -----------------
  const mountains = [];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + (rng() - 0.5) * 0.1;
    const r = 3950 + rng() * 850;
    mountains.push({
      x: Math.sin(a) * r, z: -Math.cos(a) * r,
      h: 500 + rng() * 560, w: 1250 + rng() * 950,
      tone: rng(), snow: 0.55 + rng() * 0.2,
    });
  }
  // two nearer sentinel hills you actually fly past
  mountains.push(
    { x: 2350, z: -1650, h: 520, w: 1050, tone: 0.3, snow: 0.72 },
    { x: -2500, z: 950, h: 470, w: 980, tone: 0.6, snow: 0.78 },
  );

  // ---- clouds: lazy cumulus puffs drifting east ---------------------------
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rng() - 0.5) * 7000, y: 540 + rng() * 300, z: (rng() - 0.5) * 7000,
      s: 95 + rng() * 150, puffs: 4 + ((rng() * 4) | 0), seed: rng() * 100,
    });
  }

  // ---- windsock + threshold markers are drawn from runway data -----------
  return { seed, rings, riverPts, buildings, trees, mountains, clouds };
}

export function inLake(x, z, grow = 1) {
  const dx = x - LAKE.x, dz = z - LAKE.z;
  const c = Math.cos(-LAKE.rot), s = Math.sin(-LAKE.rot);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const q = (lx / (LAKE.rx * grow)) ** 2 + (lz / (LAKE.rz * grow)) ** 2;
  return q < 1;
}

// Patchwork field colour for the cell containing (x,z). Fields are
// 250 m squares; a few are ploughed brown, a few are bright rapeseed,
// most are greens and golds. Near the lake shore they turn to meadow.
const FIELD_COLORS = [
  '#7fae4c', '#8fbc55', '#6f9e42', '#a8c25e', '#c9b458', '#b7a04e',
  '#86b04e', '#79a848', '#d8c25a', '#9ab54f', '#8a6b42', '#759c46',
];
export function fieldColor(cx, cz, seed) {
  const h = hash2(cx, cz, seed);
  if (h > 0.965) return '#e5cf4e';           // rapeseed flash
  if (h < 0.07) return '#8a6b42';            // fresh plough
  return FIELD_COLORS[(h * FIELD_COLORS.length) | 0];
}
export const FIELD_CELL = 250;

// Is (x,z) on the runway pavement (with a small margin)?
export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin &&
    z <= RUNWAY.zNear + margin && z >= RUNWAY.zFar - margin;
}
// Distance past the far threshold / before the near one, for rollout logic.
export function runwayOverrun(z) {
  return Math.max(0, RUNWAY.zFar - z, z - RUNWAY.zNear);
}
export { clamp, yawOf };
