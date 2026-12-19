// util.js — small maths helpers shared by every Skyhaven module.
// Everything here is pure and deterministic: the same seed always
// builds the same valley, which is what makes the staged
// screenshots (?shot=…&seed=…) reproducible.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent approach: move `a` toward `b` with rate k/sec.
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const smooth = (t) => t * t * (3 - 2 * t);

// Wrap an angle to [-PI, PI).
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

// mulberry32: tiny seeded PRNG, good enough for trees and clouds.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable 2D integer hash -> [0,1). Used for patchwork field colours
// so a field keeps its colour no matter when it scrolls into view.
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Heading (radians, 0 = north, clockwise) -> horizontal forward vector.
// World axes: +x east, +y up, +z south. North is therefore -z.
export function forwardXZ(yaw) {
  return { x: Math.sin(yaw), z: -Math.cos(yaw) };
}
export function yawOf(dx, dz) {
  return Math.atan2(dx, -dz);
}

// Compass heading in degrees 0..359 for the HUD tape.
export function headingDeg(yaw) {
  let d = Math.round(yaw / DEG) % 360;
  if (d < 0) d += 360;
  return d;
}
export function compassPoint(deg) {
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return pts[Math.round(deg / 45) % 8];
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}
export function fmtClock(sec) {
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}

// Mix two [r,g,b] colours, return a css rgb() string.
export function mixCss(a, b, t) {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}
