// plane.js — the little Skyhaven trainer, drawn as vector art.
//
// The chase camera sits behind and above her, so she is drawn from
// the rear three-quarter: broad tapered wings with ailerons that
// deflect against the roll, a lit bubble canopy (you can see the
// pilot's helmet and the glow of the panel), tailplane and fin with
// the club's sunburst, spatted gear, blinking nav lights, and a
// translucent prop disc shimmering at the nose. Everything is
// parameterised by roll / pitch / throttle / time so she feels
// alive: wings flex in the turn, exhaust puffs at full power, and
// the whole airframe shudders gently in a stall.

import { clamp, lerp } from './util.js';

const CREAM = '#f7efdd';
const RED = '#c8402e';
const RED_DARK = '#9c2f21';
const TEAL = '#17707c';
const INK = '#22303c';

function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

// Draw the aircraft centred at (cx, cy) with wingspan ~2*halfSpan.
// roll/pitch in radians, throttle 0..1, t = seconds for blink/shimmer.
export function drawPlane(ctx, cx, cy, halfSpan, roll, pitch, throttle, t, opts = {}) {
  const s = halfSpan / 150;               // design space: span 300 units
  const flex = clamp(Math.abs(roll), 0, 1.2) * 7 * s;   // wing flex in a turn
  const shudder = opts.stall ? Math.sin(t * 47) * 1.6 * s : 0;
  const bob = Math.sin(t * 2.1) * 1.1 * s;

  ctx.save();
  ctx.translate(cx, cy + bob + shudder);
  ctx.rotate(roll * 0.92);
  ctx.scale(s, s * (1 - clamp(pitch, -0.5, 0.6) * 0.16));

  // ---- exhaust haze behind the cowling -----------------------------------
  if (throttle > 0.55 && !opts.crashed) {
    const g = ctx.createRadialGradient(0, 26, 2, 0, 44, 46);
    g.addColorStop(0, `rgba(210,220,228,${0.20 * throttle})`);
    g.addColorStop(1, 'rgba(210,220,228,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 40, 17, 30, 0, 0, Math.PI * 2); ctx.fill();
  }

  // ---- wings (drawn first, fuselage over the roots) -----------------------
  for (const side of [-1, 1]) {
    const tipY = -6 - flex / s + (side * Math.sin(roll) * 2);
    // main wing with sunburst tip
    const grad = ctx.createLinearGradient(side * 14, 0, side * 150, 0);
    grad.addColorStop(0, CREAM); grad.addColorStop(0.72, '#f3e3c2'); grad.addColorStop(1, RED);
    ctx.fillStyle = grad;
    path(ctx, [
      [side * 12, -13], [side * 146, tipY - 7], [side * 150, tipY + 1],
      [side * 138, tipY + 12], [side * 16, 15],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,30,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
    // teal cheatline along the wing
    ctx.strokeStyle = TEAL; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(side * 20, 6); ctx.lineTo(side * 128, tipY + 7); ctx.stroke();
    // aileron: deflects against the roll, hinge line + surface
    const defl = clamp(-roll * side, -0.9, 0.9) * 7;
    ctx.fillStyle = side * roll > 0 ? '#e9d9b8' : '#fbf4e2';
    path(ctx, [
      [side * 88, tipY + 9], [side * 136, tipY + 11],
      [side * 134, tipY + 17 + defl], [side * 90, tipY + 16 + defl * 0.7],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,30,.3)'; ctx.lineWidth = 1; ctx.stroke();
    // roundel
    ctx.beginPath(); ctx.arc(side * 104, tipY + 1, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = TEAL; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 104, tipY + 1, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = CREAM; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 104, tipY + 1, 3.1, 0, Math.PI * 2);
    ctx.fillStyle = RED; ctx.fill();
    // nav light: red port, green starboard, strobe blink
    const blink = (t * 1.4 + (side > 0 ? 0.5 : 0)) % 1 < 0.12;
    ctx.beginPath(); ctx.arc(side * 149, tipY - 2, blink ? 4.6 : 2.8, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff3b30' : '#2ee66b';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = blink ? 16 : 6;
    ctx.fill(); ctx.shadowBlur = 0;
  }

  // ---- tailplane + elevators ----------------------------------------------
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#f3e3c2';
    path(ctx, [[side * 6, 52], [side * 56, 44], [side * 58, 52], [side * 10, 62]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,30,.3)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = RED;
    path(ctx, [[side * 46, 45.5], [side * 56, 44], [side * 58, 52], [side * 48, 53.5]]);
    ctx.fill();
  }

  // ---- fuselage: tapered body from spinner to tail post --------------------
  const body = ctx.createLinearGradient(-20, 0, 20, 0);
  body.addColorStop(0, '#e7d6b4'); body.addColorStop(0.38, CREAM);
  body.addColorStop(0.62, '#fffaf0'); body.addColorStop(1, '#dfcba6');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.bezierCurveTo(15, -58, 19, -38, 18, -14);
  ctx.bezierCurveTo(17, 14, 12, 44, 5, 66);
  ctx.lineTo(-5, 66);
  ctx.bezierCurveTo(-12, 44, -17, 14, -18, -14);
  ctx.bezierCurveTo(-19, -38, -15, -58, 0, -62);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,30,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  // cheatlines sweeping to the tail
  for (const side of [-1, 1]) {
    ctx.strokeStyle = RED; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(side * 15, -30);
    ctx.bezierCurveTo(side * 16, 4, side * 11, 38, side * 4.5, 62);
    ctx.stroke();
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 11.5, -30);
    ctx.bezierCurveTo(side * 12.5, 4, side * 8, 38, side * 3, 62);
    ctx.stroke();
  }
  // registration on the rear fuselage
  ctx.fillStyle = INK;
  ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save(); ctx.translate(0, 34); ctx.fillText('SKY·01', 0, 0); ctx.restore();

  // ---- fin with sunburst ----------------------------------------------------
  ctx.fillStyle = RED;
  path(ctx, [[-3, 34], [0, 6], [4.5, 34], [4, 64], [-3.5, 64]]);
  ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.beginPath(); ctx.arc(0.5, 30, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f6c453'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(0.5 + Math.cos(a) * 8, 30 + Math.sin(a) * 8);
    ctx.lineTo(0.5 + Math.cos(a) * 12.5, 30 + Math.sin(a) * 12.5);
    ctx.stroke();
  }
  // rudder hinge + white tail light
  ctx.strokeStyle = 'rgba(70,20,10,.45)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(1, 38); ctx.lineTo(0.5, 63); ctx.stroke();
  const tailBlink = (t * 1.4) % 1 < 0.1;
  ctx.beginPath(); ctx.arc(0, 66, tailBlink ? 3.6 : 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = tailBlink ? 14 : 4;
  ctx.fill(); ctx.shadowBlur = 0;

  // ---- canopy: lit bubble, pilot helmet, glowing panel ---------------------
  const canopy = ctx.createLinearGradient(-13, -44, 13, -8);
  canopy.addColorStop(0, '#bfe6f2'); canopy.addColorStop(0.45, '#5d93ad');
  canopy.addColorStop(1, '#2c5468');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.bezierCurveTo(11, -44, 14, -30, 13, -16);
  ctx.bezierCurveTo(12, -4, 6, 3, 0, 3);
  ctx.bezierCurveTo(-6, 3, -12, -4, -13, -16);
  ctx.bezierCurveTo(-14, -30, -11, -44, 0, -46);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,40,55,.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  // instrument glow spilling from the panel
  const glow = ctx.createRadialGradient(0, -34, 1, 0, -34, 15);
  glow.addColorStop(0, 'rgba(140,255,190,.85)');
  glow.addColorStop(0.5, 'rgba(90,220,170,.35)');
  glow.addColorStop(1, 'rgba(90,220,170,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.ellipse(0, -33, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
  // pilot: helmet + shoulders silhouette
  ctx.fillStyle = '#31424f';
  ctx.beginPath(); ctx.ellipse(0, -13, 8.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -20, 6.2, 0, Math.PI * 2);
  ctx.fillStyle = '#f3f0e6'; ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.arc(0, -20, 6.2, Math.PI * 1.08, Math.PI * 1.92); ctx.fill();
  ctx.fillStyle = '#22303c';
  ctx.beginPath(); ctx.ellipse(0, -19, 4.6, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  // canopy frame + sky glint
  ctx.strokeStyle = 'rgba(240,248,252,.75)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-12, -22); ctx.quadraticCurveTo(0, -27, 12, -22); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-8, -40); ctx.quadraticCurveTo(-11, -28, -9, -16); ctx.stroke();

  // ---- cowling, spinner and prop disc ---------------------------------------
  ctx.fillStyle = RED_DARK;
  ctx.beginPath(); ctx.ellipse(0, -56, 13.5, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.beginPath(); ctx.ellipse(0, -60, 5.5, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  if (!opts.crashed) {
    const spin = 0.25 + throttle * 0.75;
    ctx.save();
    ctx.translate(0, -60);
    ctx.scale(1, 0.34);
    const disc = ctx.createRadialGradient(0, 0, 8, 0, 0, 58);
    disc.addColorStop(0, 'rgba(40,45,52,0)');
    disc.addColorStop(0.75, `rgba(40,45,52,${0.10 * spin})`);
    disc.addColorStop(0.97, `rgba(40,45,52,${0.20 * spin})`);
    disc.addColorStop(1, 'rgba(40,45,52,0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(0, 0, 58, 0, Math.PI * 2); ctx.fill();
    // two blurred blade ghosts sweeping round
    for (let i = 0; i < 2; i++) {
      const a = t * (14 + throttle * 46) + i * Math.PI;
      ctx.strokeStyle = `rgba(35,40,48,${0.28 * spin})`;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 55, Math.sin(a) * 55);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- spatted landing gear --------------------------------------------------
  if (opts.gear !== false) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#5a6a75'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(side * 13, 8); ctx.lineTo(side * 30, 30); ctx.stroke();
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.ellipse(side * 32, 36, 7, 13, side * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f7efdd';
      ctx.beginPath(); ctx.ellipse(side * 32, 33, 4.4, 8.5, side * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c262e';
      ctx.beginPath(); ctx.ellipse(side * 32, 46, 5.6, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    // tailwheel
    ctx.fillStyle = '#1c262e';
    ctx.beginPath(); ctx.ellipse(0, 69, 3.4, 3, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();
}

// Soft elliptical shadow, projected by render.js onto the ground.
// alpha fades with height; stretch grows as the sun gets low.
export function drawShadow(ctx, x, y, w, alpha, roll) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(roll * 0.35);
  ctx.fillStyle = `rgba(18,32,24,${alpha})`;
  ctx.beginPath(); ctx.ellipse(0, 0, w, w * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, w * 0.16, w * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export { lerp };
