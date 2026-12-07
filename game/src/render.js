// render.js — drawing the Reach: nebulae, worlds with rings and moons,
// the ship and its plume, the chart-room sidebar with fuel, ore,
// credits, minimap and captain's log, plus title and ending screens.

import { HOME, WORLD_W, WORLD_H, makeRng, distance } from './world.js';
import { MAX_FUEL, MAX_HULL, CARGO_CAP, SURVEY_DAYS, shipSpeed, fuelToReach, scoreOf } from './ship.js';
import { groundHeight } from './surface.js';

export const VIEW_W = 952;
export const VIEW_H = 720;
export const SIDE_X = 952;
export const SIDE_W = 328;

const INK = '#dbe7ff';
const DIM = '#8fa5c9';
const GOLD = '#ffc95e';
const TEAL = '#5ee6c8';
const RED = '#ff7a6b';

function font(size, weight = 600) {
  return `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
}

function panel(ctx, x, y, w, h, fill = 'rgba(10,16,34,0.88)') {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(110,150,230,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, hue) {
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = hue;
  const fw = Math.max(0, Math.min(1, frac)) * w;
  if (fw > 2) { ctx.beginPath(); ctx.roundRect(x, y, fw, h, h / 2); ctx.fill(); }
}

export function cameraFor(state) {
  const ship = state.ship;
  return {
    x: Math.max(0, Math.min(WORLD_W - VIEW_W, ship.x - VIEW_W / 2)),
    y: Math.max(0, Math.min(WORLD_H - VIEW_H, ship.y - VIEW_H / 2)),
  };
}

function drawBackdrop(ctx, state, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#0a1026');
  g.addColorStop(0.55, '#070b1a');
  g.addColorStop(1, '#0d0a20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (const n of state.system.nebulae) {
    const x = n.x - cam.x * 0.82;
    const y = n.y - cam.y * 0.82;
    if (x < -n.r || x > VIEW_W + n.r || y < -n.r || y > VIEW_H + n.r) continue;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, n.r);
    rg.addColorStop(0, `${n.hue}${n.alpha})`);
    rg.addColorStop(1, `${n.hue}0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(x - n.r, y - n.r, n.r * 2, n.r * 2);
  }
  for (const s of state.system.stars) {
    const x = s.x - cam.x;
    const y = s.y - cam.y;
    if (x < -4 || x > VIEW_W + 4 || y < -4 || y > VIEW_H + 4) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * 1.6 + s.tw);
    ctx.fillStyle = `rgba(220,232,255,${0.35 + 0.6 * tw})`;
    ctx.beginPath(); ctx.arc(x, y, s.r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlanet(ctx, p, cam, t, selected) {
  const x = p.x - cam.x;
  const y = p.y - cam.y;
  if (x < -260 || x > VIEW_W + 260 || y < -260 || y > VIEW_H + 260) return;
  // Gravity reach, shown faintly so slingshots can be planned.
  ctx.strokeStyle = selected ? 'rgba(94,230,200,0.5)' : 'rgba(120,160,240,0.13)';
  ctx.setLineDash([5, 9]);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, y, p.radius * 1.85, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Atmosphere glow.
  const glow = ctx.createRadialGradient(x, y, p.radius * 0.7, x, y, p.radius * 1.45);
  glow.addColorStop(0, p.hues[0] + '55');
  glow.addColorStop(1, p.hues[0] + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, p.radius * 1.45, 0, Math.PI * 2); ctx.fill();
  // Ring behind the sphere.
  if (p.ring) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.32);
    ctx.strokeStyle = 'rgba(230,205,160,0.55)';
    ctx.lineWidth = p.radius * 0.16;
    ctx.beginPath(); ctx.ellipse(0, 0, p.radius * 1.72, p.radius * 0.44, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // The sphere: lit from the upper left, terminator to the lower right.
  const body = ctx.createRadialGradient(
    x - p.radius * 0.42, y - p.radius * 0.42, p.radius * 0.1,
    x, y, p.radius * 1.15,
  );
  body.addColorStop(0, p.hues[2]);
  body.addColorStop(0.45, p.hues[0]);
  body.addColorStop(1, p.hues[1]);
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x, y, p.radius, 0, Math.PI * 2); ctx.fill();
  // Surface detail, deterministic per world: bands, continents, craters.
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, p.radius, 0, Math.PI * 2); ctx.clip();
  const rng = makeRng(p.seed);
  if (p.kind === 'gas' || p.kind === 'desert' || p.kind === 'ocean') {
    for (let i = 0; i < 6; i++) {
      const by = y - p.radius + (i / 6) * p.radius * 2 + rng() * 8;
      ctx.fillStyle = `rgba(255,255,255,${0.05 + rng() * 0.10})`;
      ctx.fillRect(x - p.radius, by, p.radius * 2, p.radius * (0.10 + rng() * 0.14));
    }
  } else {
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * p.radius * 0.78;
      const r = p.radius * (0.08 + rng() * 0.2);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, r, r * 0.66, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const shade = ctx.createLinearGradient(x - p.radius, y - p.radius, x + p.radius, y + p.radius);
  shade.addColorStop(0.55, 'rgba(0,0,10,0)');
  shade.addColorStop(1, 'rgba(0,0,16,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - p.radius, y - p.radius, p.radius * 2, p.radius * 2);
  ctx.restore();
  if (p.ring) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.32);
    ctx.strokeStyle = 'rgba(245,224,180,0.8)';
    ctx.lineWidth = p.radius * 0.16;
    ctx.beginPath(); ctx.ellipse(0, 0, p.radius * 1.72, p.radius * 0.44, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,150,110,0.5)';
    ctx.lineWidth = p.radius * 0.05;
    ctx.beginPath(); ctx.ellipse(0, 0, p.radius * 1.95, p.radius * 0.5, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
  }
  // Moons on slow orbits.
  for (let i = 0; i < p.moons; i++) {
    const a = t * (0.12 + i * 0.05) + p.spin + i * 2.2;
    const d = p.radius * (1.9 + i * 0.55);
    const mx = x + Math.cos(a) * d;
    const my = y + Math.sin(a) * d * 0.62;
    ctx.fillStyle = '#c8d2e4';
    ctx.beginPath(); ctx.arc(mx, my, 5 + i * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,20,0.35)';
    ctx.beginPath(); ctx.arc(mx + 2, my + 1, 4 + i * 2, 0, Math.PI * 2); ctx.fill();
  }
  // Name plate: unknown worlds invite a scan; charted ones report back.
  ctx.textAlign = 'center';
  ctx.font = font(15, 700);
  ctx.fillStyle = p.scanned ? INK : '#ffd98a';
  const label = p.scanned ? p.name : '?  Unknown world';
  ctx.fillText(label, x, y + p.radius + 26);
  ctx.font = font(11.5, 600);
  ctx.fillStyle = DIM;
  const sub = p.scanned
    ? `${p.label} · ore ${p.oreRichness} · hazard ${p.danger}${p.landed ? ' · landed ✓' : ''}`
    : 'fly close and press E to scan';
  ctx.fillText(sub, x, y + p.radius + 43);
}

function drawPort(ctx, cam, t) {
  const x = HOME.x - cam.x;
  const y = HOME.y - cam.y;
  if (x < -220 || x > VIEW_W + 220 || y < -220 || y > VIEW_H + 220) return;
  ctx.strokeStyle = 'rgba(94,230,200,0.4)';
  ctx.setLineDash([4, 8]);
  ctx.beginPath(); ctx.arc(x, y, 120, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.save();
  ctx.translate(x, y);
  // Docking ring with spokes, blinking beacons, a lit habitat drum.
  ctx.strokeStyle = '#9fb6dd';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + t * 0.05;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
    ctx.lineTo(Math.cos(a) * 52, Math.sin(a) * 52);
    ctx.stroke();
  }
  const drum = ctx.createRadialGradient(-6, -6, 2, 0, 0, 20);
  drum.addColorStop(0, '#ffe9b8');
  drum.addColorStop(1, '#b07f3a');
  ctx.fillStyle = drum;
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const blink = Math.sin(t * 3 + i) > 0;
    ctx.fillStyle = blink ? GOLD : 'rgba(255,201,94,0.25)';
    ctx.beginPath(); ctx.arc(Math.cos(a) * 52, Math.sin(a) * 52, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  // Solar wings.
  ctx.fillStyle = 'rgba(70,120,220,0.75)';
  ctx.fillRect(-104, -9, 44, 18);
  ctx.fillRect(60, -9, 44, 18);
  ctx.strokeStyle = 'rgba(160,200,255,0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-104, -9, 44, 18);
  ctx.strokeRect(60, -9, 44, 18);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = font(15, 700);
  ctx.fillStyle = TEAL;
  ctx.fillText('PORT VESPER', x, y + 92);
  ctx.font = font(11.5, 600);
  ctx.fillStyle = DIM;
  ctx.fillText('sell ore · buy fuel · repair — press F to dock', x, y + 109);
}

function drawSite(ctx, site, cam, t) {
  const x = site.x - cam.x;
  const y = site.y - cam.y;
  if (x < -160 || x > VIEW_W + 160 || y < -160 || y > VIEW_H + 160) return;
  const pulse = 1 + Math.sin(t * 2.4 + site.seed) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = site.looted ? 'rgba(140,155,185,0.4)' : GOLD;
  ctx.lineWidth = 2;
  const s = 13 * pulse;
  ctx.strokeRect(-s / 2, -s / 2, s, s);
  ctx.restore();
  ctx.fillStyle = site.looted ? DIM : '#ffe2a0';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = font(12, 700);
  ctx.fillStyle = site.looted ? DIM : '#ffd98a';
  ctx.fillText(site.looted ? `${site.name} (salvaged)` : site.name, x, y + 30);
  ctx.font = font(11, 600);
  ctx.fillStyle = DIM;
  if (!site.looted) ctx.fillText(`${site.kind} — slow down, press F`, x, y + 46);
}

function drawBelts(ctx, state, cam) {
  ctx.fillStyle = '#8d94a8';
  for (const belt of state.system.belts) {
    for (const rock of belt.rocks) {
      const x = rock.x - cam.x;
      const y = rock.y - cam.y;
      if (x < -40 || x > VIEW_W + 40 || y < -40 || y > VIEW_H + 40) continue;
      const rng = makeRng(rock.seed);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rock.rot);
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const r = rock.r * (0.7 + rng() * 0.5);
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#4d5570';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.arc(-rock.r * 0.25, -rock.r * 0.25, rock.r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

export function drawShip(ctx, ship, cam, t) {
  const x = ship.x - cam.x;
  const y = ship.y - cam.y;
  // Velocity vector: where the drift is taking you.
  const speed = shipSpeed(ship);
  if (speed > 24) {
    ctx.strokeStyle = 'rgba(94,230,200,0.55)';
    ctx.setLineDash([3, 6]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ship.vx * 0.85, y + ship.vy * 0.85);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ship.angle);
  // Engine plume, length and flicker follow thrust.
  if (ship.thrust > 0.02) {
    const len = 26 + ship.thrust * 46 + Math.sin(t * 47) * 6;
    const plume = ctx.createLinearGradient(-14, 0, -14 - len, 0);
    plume.addColorStop(0, 'rgba(255,240,190,0.95)');
    plume.addColorStop(0.35, 'rgba(255,160,70,0.75)');
    plume.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(-13, -6);
    ctx.lineTo(-14 - len, 0);
    ctx.lineTo(-13, 6);
    ctx.closePath();
    ctx.fill();
  }
  // Wings.
  ctx.fillStyle = '#3d5a96';
  ctx.beginPath();
  ctx.moveTo(-2, -4); ctx.lineTo(-16, -22); ctx.lineTo(-19, -8); ctx.lineTo(-12, -3);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2, 4); ctx.lineTo(-16, 22); ctx.lineTo(-19, 8); ctx.lineTo(-12, 3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(-16, -20, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-16, 20, 2.6, 0, Math.PI * 2); ctx.fill();
  // Hull: a long survey dart with a lit canopy and ore hopper.
  const hull = ctx.createLinearGradient(0, -10, 0, 10);
  hull.addColorStop(0, '#e8eefb');
  hull.addColorStop(0.5, '#aebfe0');
  hull.addColorStop(1, '#64769e');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.quadraticCurveTo(12, -9, -6, -8);
  ctx.lineTo(-15, -5);
  ctx.lineTo(-15, 5);
  ctx.lineTo(-6, 8);
  ctx.quadraticCurveTo(12, 9, 26, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,60,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#2e7fd9';
  ctx.beginPath(); ctx.ellipse(11, 0, 7.5, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(13.5, -1.4, 2.6, 1.4, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#54678f';
  ctx.fillRect(-13, -4, 9, 8);
  ctx.fillStyle = TEAL;
  ctx.fillRect(-11, -2.5, 5, 5);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = font(11, 700);
  ctx.fillStyle = 'rgba(219,231,255,0.85)';
  ctx.fillText('MERIDIAN', x, y - 30);
}

function drawCourse(ctx, state, cam) {
  const target = state.course;
  if (!target) return;
  const ship = state.ship;
  const sx = ship.x - cam.x;
  const sy = ship.y - cam.y;
  const tx = target.x - cam.x;
  const ty = target.y - cam.y;
  ctx.strokeStyle = 'rgba(255,201,94,0.65)';
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(tx, ty, 16, 0, Math.PI * 2); ctx.stroke();
  const fuel = fuelToReach(ship, target);
  const dist = Math.round(distance(ship, target));
  const label = `${target.name} · ${dist} km · ≈${fuel} fuel${fuel > ship.fuel ? ' — NOT ENOUGH' : ''}`;
  ctx.font = font(13, 700);
  const w = ctx.measureText(label).width + 20;
  const lx = Math.max(8, Math.min(VIEW_W - w - 8, (sx + tx) / 2 - w / 2));
  const ly = Math.max(8, Math.min(VIEW_H - 40, (sy + ty) / 2 - 34));
  panel(ctx, lx, ly, w, 26, 'rgba(24,20,8,0.9)');
  ctx.fillStyle = fuel > ship.fuel ? RED : '#ffe2a0';
  ctx.textAlign = 'center';
  ctx.fillText(label, lx + w / 2, ly + 18);
}

function drawEffects(ctx, state, cam, t) {
  if (state.scanRing) {
    const r = state.scanRing;
    const x = r.x - cam.x;
    const y = r.y - cam.y;
    ctx.strokeStyle = `rgba(94,230,200,${Math.max(0, 0.85 - r.t * 0.8)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 30 + r.t * 340, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(94,230,200,${Math.max(0, 0.4 - r.t * 0.4)})`;
    ctx.beginPath(); ctx.arc(x, y, 12 + r.t * 220, 0, Math.PI * 2); ctx.stroke();
  }
  for (const p of state.particles) {
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    ctx.fillStyle = p.hue;
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.beginPath(); ctx.arc(x, y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (state.flare) {
    const warn = state.flare.warn - state.flare.t;
    ctx.fillStyle = `rgba(255,120,60,${0.05 + 0.04 * Math.sin(t * 9)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(ctx, VIEW_W / 2 - 250, 18, 500, 44, 'rgba(50,18,8,0.92)');
    ctx.textAlign = 'center';
    ctx.font = font(19, 800);
    ctx.fillStyle = '#ffb08a';
    ctx.fillText(`⚠ SOLAR FLARE IN ${Math.max(0, warn).toFixed(0)}s — SHELTER BEHIND A WORLD`, VIEW_W / 2, 47);
  }
  if (state.banner) {
    const b = state.banner;
    const alpha = b.t < 0.25 ? b.t / 0.25 : b.t > 2.6 ? Math.max(0, 1 - (b.t - 2.6) / 0.6) : 1;
    ctx.globalAlpha = alpha;
    panel(ctx, VIEW_W / 2 - 270, 74, 540, 74, 'rgba(8,20,26,0.92)');
    ctx.textAlign = 'center';
    ctx.font = font(30, 800);
    ctx.fillStyle = TEAL;
    ctx.fillText(b.title, VIEW_W / 2, 112);
    ctx.font = font(15, 600);
    ctx.fillStyle = INK;
    ctx.fillText(b.sub, VIEW_W / 2, 136);
    ctx.globalAlpha = 1;
  }
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

function drawSidebar(ctx, state) {
  const ship = state.ship;
  ctx.fillStyle = '#0a0f22';
  ctx.fillRect(SIDE_X, 0, SIDE_W, VIEW_H);
  ctx.strokeStyle = 'rgba(110,150,230,0.4)';
  ctx.beginPath(); ctx.moveTo(SIDE_X + 0.5, 0); ctx.lineTo(SIDE_X + 0.5, VIEW_H); ctx.stroke();
  const x = SIDE_X + 18;
  const w = SIDE_W - 36;
  ctx.textAlign = 'left';
  ctx.font = font(23, 800);
  ctx.fillStyle = INK;
  ctx.fillText('FARLIGHT SURVEY', x, 36);
  ctx.font = font(12.5, 600);
  ctx.fillStyle = DIM;
  ctx.fillText('Chart the Vesper Reach · 12 worlds · 30 days', x, 56);

  // Day clock.
  ctx.font = font(15, 700);
  ctx.fillStyle = ship.day >= SURVEY_DAYS - 4 ? RED : GOLD;
  ctx.fillText(`DAY ${Math.min(ship.day, SURVEY_DAYS)} / ${SURVEY_DAYS}`, x, 86);
  bar(ctx, x + 118, 76, w - 118, 9, ship.dayClock / 46, GOLD);

  const rows = [
    { label: '▲ FUEL', value: `${Math.round(ship.fuel)} / ${MAX_FUEL}`, frac: ship.fuel / MAX_FUEL, hue: ship.fuel < 22 ? RED : '#ffb84e' },
    { label: '⬢ HULL', value: `${Math.round(ship.hull)} / ${MAX_HULL}`, frac: ship.hull / MAX_HULL, hue: ship.hull < 30 ? RED : TEAL },
    { label: '◆ ORE', value: `${ship.ore} / ${CARGO_CAP}`, frac: ship.ore / CARGO_CAP, hue: '#c9a2ff' },
  ];
  let y = 104;
  for (const row of rows) {
    ctx.font = font(14, 700);
    ctx.fillStyle = INK;
    ctx.fillText(row.label, x, y + 13);
    ctx.textAlign = 'right';
    ctx.fillText(row.value, x + w, y + 13);
    ctx.textAlign = 'left';
    bar(ctx, x, y + 19, w, 10, row.frac, row.hue);
    y += 42;
  }
  ctx.font = font(16, 800);
  ctx.fillStyle = GOLD;
  ctx.fillText(`◉ ${ship.credits.toLocaleString('en-US')} credits`, x, y + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = TEAL;
  ctx.fillText(`charted ${ship.charted}/12`, x + w, y + 14);
  ctx.textAlign = 'left';
  y += 30;
  ctx.font = font(12.5, 600);
  ctx.fillStyle = DIM;
  const objective = ship.charted >= 12
    ? 'Objective: return to Port Vesper to close the charter.'
    : `Objective: chart all 12 worlds, mine ore, sell at Port Vesper.`;
  for (const line of wrapText(ctx, objective, w)) {
    ctx.fillText(line, x, y + 12);
    y += 16;
  }

  // Minimap: the whole Reach at a glance.
  y += 8;
  const mapH = 168;
  panel(ctx, x, y, w, mapH, 'rgba(6,10,24,0.95)');
  ctx.font = font(11, 700);
  ctx.fillStyle = DIM;
  ctx.fillText('CHART OF THE VESPER REACH', x + 10, y + 17);
  const mx = (wx) => x + 10 + (wx / WORLD_W) * (w - 20);
  const my = (wy) => y + 24 + (wy / WORLD_H) * (mapH - 34);
  for (const p of state.system.planets) {
    ctx.fillStyle = p.scanned ? p.hues[0] : 'rgba(160,175,205,0.55)';
    ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), p.scanned ? 5 : 4, 0, Math.PI * 2); ctx.fill();
    if (p.scanned) {
      ctx.strokeStyle = 'rgba(94,230,200,0.7)';
      ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), 7.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  for (const s of state.system.sites) {
    if (s.looted) continue;
    ctx.fillStyle = GOLD;
    ctx.fillRect(mx(s.x) - 2.5, my(s.y) - 2.5, 5, 5);
  }
  ctx.fillStyle = TEAL;
  ctx.beginPath(); ctx.arc(mx(HOME.x), my(HOME.y), 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = font(10, 700);
  ctx.fillText('PORT', mx(HOME.x) - 4, my(HOME.y) + 16);
  // Ship marker with a heading tick.
  ctx.save();
  ctx.translate(mx(ship.x), my(ship.y));
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(8, 0); ctx.lineTo(-6, -4.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 4.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  if (state.course) {
    ctx.strokeStyle = 'rgba(255,201,94,0.7)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(mx(ship.x), my(ship.y));
    ctx.lineTo(mx(state.course.x), my(state.course.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  y += mapH + 14;

  // Captain's log.
  ctx.font = font(13, 800);
  ctx.fillStyle = INK;
  ctx.fillText("CAPTAIN'S LOG", x, y + 12);
  y += 20;
  const logTop = y;
  const logH = VIEW_H - logTop - 46;
  panel(ctx, x, logTop, w, logH, 'rgba(6,10,24,0.8)');
  ctx.font = font(12, 600);
  const tones = { info: '#b9c9e8', good: '#8ff0d2', find: '#ffe2a0', warn: '#ffb08a', dim: '#7e90b5' };
  const wrapped = [];
  for (const entry of state.log) {
    const lines = wrapText(ctx, `Day ${entry.day} — ${entry.text}`, w - 20);
    lines.forEach((line, i) => wrapped.push({ line, tone: entry.tone, first: i === 0 }));
  }
  const maxLines = Math.floor((logH - 14) / 15.5);
  const shown = wrapped.slice(-maxLines);
  let ly = logTop + 20;
  for (const item of shown) {
    ctx.fillStyle = tones[item.tone] || tones.info;
    ctx.fillText(item.line, x + 10, ly);
    ly += 15.5;
  }
  ctx.font = font(11.5, 600);
  ctx.fillStyle = DIM;
  ctx.fillText('WASD thrust · Shift boost · Space brake', x, VIEW_H - 26);
  ctx.fillText('E scan · F land/dock · click world = course', x, VIEW_H - 10);
}

function drawTargetCard(ctx, state) {
  const card = state.targetCard;
  if (!card) return;
  const w = 430;
  const h = 86;
  const x = 16;
  const y = VIEW_H - h - 16;
  panel(ctx, x, y, w, h, 'rgba(8,14,30,0.92)');
  ctx.textAlign = 'left';
  ctx.font = font(19, 800);
  ctx.fillStyle = card.hue || INK;
  ctx.fillText(card.title, x + 16, y + 30);
  ctx.font = font(13.5, 600);
  ctx.fillStyle = DIM;
  ctx.fillText(card.line1, x + 16, y + 52);
  ctx.font = font(14, 700);
  ctx.fillStyle = card.promptHue || TEAL;
  ctx.fillText(card.prompt, x + 16, y + 74);
}

function drawSurface(ctx, state, t) {
  const s = state.surface;
  const p = s.planet;
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#0b1030');
  sky.addColorStop(0.55, p.hues[1] + 'cc');
  sky.addColorStop(1, p.hues[0] + '99');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const camX = Math.max(0, Math.min(1750 - VIEW_W, s.roverX - VIEW_W * 0.42));
  // Stars and a sister world hanging in the sky.
  const rng = makeRng(p.seed + 5);
  ctx.fillStyle = 'rgba(230,240,255,0.8)';
  for (let i = 0; i < 130; i++) {
    const sx = (rng() * 1900 - camX * 0.25) % VIEW_W;
    const sy = rng() * 300;
    ctx.globalAlpha = 0.25 + rng() * 0.7;
    ctx.beginPath(); ctx.arc((sx + VIEW_W) % VIEW_W, sy, 0.8 + rng() * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const sister = ctx.createRadialGradient(760, 108, 8, 790, 130, 86);
  sister.addColorStop(0, '#f4e7ff');
  sister.addColorStop(0.5, '#9a6ae0');
  sister.addColorStop(1, '#4a2c84');
  ctx.fillStyle = sister;
  ctx.beginPath(); ctx.arc(790, 130, 74, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(230,205,255,0.6)';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(790, 130, 118, 30, -0.28, 0, Math.PI * 2); ctx.stroke();
  // Hill layers.
  for (const [par, alpha] of [[0.45, 0.35], [0.7, 0.55]]) {
    ctx.fillStyle = `rgba(10,14,34,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let sx = 0; sx <= VIEW_W; sx += 16) {
      const wx = sx + camX * par;
      ctx.lineTo(sx, 470 - groundHeight(s, wx) * 1.5 - Math.sin(wx * 0.004 + par * 9) * 36);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath();
    ctx.fill();
  }
  // Ground.
  const groundY = (wx) => 558 - groundHeight(s, wx);
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let sx = 0; sx <= VIEW_W; sx += 10) ctx.lineTo(sx, groundY(sx + camX));
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  const gg = ctx.createLinearGradient(0, 500, 0, VIEW_H);
  gg.addColorStop(0, p.hues[1]);
  gg.addColorStop(1, '#141126');
  ctx.fillStyle = gg;
  ctx.fill();
  ctx.strokeStyle = p.hues[2];
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx = 0; sx <= VIEW_W; sx += 10) {
    const y = groundY(sx + camX);
    if (sx === 0) ctx.moveTo(sx, y); else ctx.lineTo(sx, y);
  }
  ctx.stroke();
  // Rocks and ore crystals.
  for (const rock of s.rocks) {
    const x = rock.x - camX;
    if (x < -60 || x > VIEW_W + 60) continue;
    ctx.fillStyle = '#3c3f55';
    ctx.beginPath();
    ctx.ellipse(x, groundY(rock.x) - rock.r * 0.3, rock.r, rock.r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath();
    ctx.ellipse(x - rock.r * 0.3, groundY(rock.x) - rock.r * 0.55, rock.r * 0.45, rock.r * 0.3, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const c of s.crystals) {
    if (c.taken) continue;
    const x = c.x - camX;
    if (x < -60 || x > VIEW_W + 60) continue;
    const gy = groundY(c.x);
    const glowPulse = 0.6 + 0.4 * Math.sin(t * 3 + c.seed);
    const glow = ctx.createRadialGradient(x, gy - c.size * 0.6, 2, x, gy - c.size * 0.6, c.size * 2.1);
    glow.addColorStop(0, `rgba(160,240,255,${0.35 * glowPulse})`);
    glow.addColorStop(1, 'rgba(160,240,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, gy - c.size * 0.6, c.size * 2.1, 0, Math.PI * 2); ctx.fill();
    for (const [dx, hgt, lean] of [[-9, 0.72, -0.3], [0, 1, 0], [9, 0.6, 0.32]]) {
      ctx.fillStyle = dx === 0 ? '#b8f4ff' : '#6fd3e8';
      ctx.beginPath();
      ctx.moveTo(x + dx - 6, gy);
      ctx.lineTo(x + dx + lean * c.size, gy - c.size * hgt * 2.05);
      ctx.lineTo(x + dx + 6, gy);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Meridian, landed on the left with its ramp down.
  const shipX = 120 - camX;
  if (shipX > -180) {
    const gy = groundY(120);
    ctx.save();
    ctx.translate(shipX, gy - 34);
    ctx.strokeStyle = '#8fa5c9';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-34, 22); ctx.lineTo(-48, 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(46, 38); ctx.stroke();
    const hull = ctx.createLinearGradient(0, -26, 0, 26);
    hull.addColorStop(0, '#e8eefb');
    hull.addColorStop(1, '#64769e');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(74, 6);
    ctx.quadraticCurveTo(40, -26, -30, -22);
    ctx.lineTo(-52, -8);
    ctx.lineTo(-52, 16);
    ctx.quadraticCurveTo(20, 28, 74, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e7fd9';
    ctx.beginPath(); ctx.ellipse(34, -8, 17, 9, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(-34 + i * 17, 6, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#54678f';
    ctx.beginPath();
    ctx.moveTo(-8, 22); ctx.lineTo(26, 22); ctx.lineTo(52, 40); ctx.lineTo(8, 40);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = font(12, 700);
    ctx.fillStyle = INK;
    ctx.fillText('MERIDIAN — press F here to lift off', shipX + 6, gy - 78);
  }
  // The rover.
  const rx = s.roverX - camX;
  const ry = groundY(s.roverX);
  ctx.save();
  ctx.translate(rx, ry - 16);
  ctx.scale(s.facing * 1.45, 1.45);
  ctx.fillStyle = '#d8b25e';
  ctx.beginPath(); ctx.roundRect(-26, -20, 52, 17, 5); ctx.fill();
  ctx.fillStyle = '#8a6a2e';
  ctx.fillRect(-26, -8, 52, 4);
  ctx.fillStyle = '#2e7fd9';
  ctx.beginPath(); ctx.roundRect(2, -32, 20, 13, 4); ctx.fill();
  ctx.strokeStyle = '#c8d2e4';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-18, -20); ctx.lineTo(-30, -46); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 5) > 0 ? RED : '#7a2e28';
  ctx.beginPath(); ctx.arc(-30, -48, 3.6, 0, Math.PI * 2); ctx.fill();
  // Drill arm reaches for a crystal when one is being cut.
  if (s.drillT > 0) {
    ctx.strokeStyle = '#e8eefb';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(24, -10); ctx.lineTo(42, 8); ctx.stroke();
    ctx.fillStyle = '#b8f4ff';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(42 + Math.sin(t * 40 + i * 2) * 9, 10 - Math.abs(Math.cos(t * 31 + i)) * 12, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const wx of [-17, 0, 17]) {
    ctx.save();
    ctx.translate(wx, 2);
    ctx.rotate(s.wheelSpin);
    ctx.fillStyle = '#23263a';
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9fb6dd';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  // Surface HUD strip.
  panel(ctx, 16, 14, 640, 66, 'rgba(8,14,30,0.92)');
  ctx.textAlign = 'left';
  ctx.font = font(21, 800);
  ctx.fillStyle = INK;
  ctx.fillText(`${p.name} — surface survey`, 34, 44);
  ctx.font = font(14, 700);
  ctx.fillStyle = s.clock < 15 ? RED : TEAL;
  ctx.fillText(`Surface clock ${Math.max(0, Math.ceil(s.clock))}s   ·   ore in hopper ${s.collected}   ·   A/D drive · F lift off at the ship`, 34, 68);
  panel(ctx, 16, VIEW_H - 58, 700, 42, 'rgba(8,14,30,0.9)');
  ctx.font = font(14.5, 600);
  ctx.fillStyle = '#ffe2a0';
  ctx.fillText(s.message, 34, VIEW_H - 31);
}

function drawOverlay(ctx, state) {
  const ship = state.ship;
  ctx.fillStyle = 'rgba(4,6,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  if (state.mode === 'title') {
    ctx.font = font(64, 800);
    ctx.fillStyle = INK;
    ctx.fillText('FARLIGHT SURVEY', VIEW_W / 2, 168);
    ctx.font = font(20, 600);
    ctx.fillStyle = GOLD;
    ctx.fillText('Chart the twelve worlds of the Vesper Reach in thirty days.', VIEW_W / 2, 206);
    ctx.font = font(16.5, 600);
    ctx.fillStyle = '#c3d2f2';
    const lines = [
      'You captain Meridian, a one-ship survey charter out of Port Vesper.',
      'Thrust is Newtonian: you drift until you brake, gravity bends every route,',
      'and fuel is the price of curiosity. Scan worlds to chart them, land the',
      'rover to mine ore, salvage derelicts, and sell it all back at port.',
      'The far worlds pay best — if the tank gets you home.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 252 + i * 26));
    panel(ctx, VIEW_W / 2 - 300, 404, 600, 128, 'rgba(8,14,30,0.94)');
    ctx.font = font(15.5, 700);
    ctx.fillStyle = TEAL;
    const controls = [
      'WASD / arrows — thrust        Shift — boost        Space — brake',
      'E — scan a world        F — land, salvage or dock',
      'Click a world — plot a course with its fuel cost',
      'On the surface: A/D drive the rover, F lifts off at the ship',
    ];
    controls.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 438 + i * 26));
    ctx.font = font(24, 800);
    ctx.fillStyle = GOLD;
    ctx.fillText('Press ENTER to launch', VIEW_W / 2, 596);
  } else if (state.mode === 'paused') {
    ctx.font = font(46, 800);
    ctx.fillStyle = INK;
    ctx.fillText('PAUSED', VIEW_W / 2, 330);
    ctx.font = font(17, 600);
    ctx.fillStyle = DIM;
    ctx.fillText('Press P to resume the survey.', VIEW_W / 2, 368);
  } else if (state.mode === 'ended') {
    const won = state.ending === 'won';
    ctx.font = font(52, 800);
    ctx.fillStyle = won ? TEAL : RED;
    ctx.fillText(won ? 'THE REACH IS CHARTED' : 'THE CHARTER ENDS', VIEW_W / 2, 196);
    ctx.font = font(18, 600);
    ctx.fillStyle = '#c3d2f2';
    ctx.fillText(state.endingLine, VIEW_W / 2, 234);
    panel(ctx, VIEW_W / 2 - 240, 272, 480, 216, 'rgba(8,14,30,0.94)');
    const stats = [
      ['Worlds charted', `${ship.charted} / 12`],
      ['Discoveries logged', `${ship.discoveries}`],
      ['Credits banked', `${ship.credits.toLocaleString('en-US')} cr`],
      ['Ore in hold', `${ship.ore}`],
      ['Days flown', `${Math.min(ship.day, SURVEY_DAYS)} / ${SURVEY_DAYS}`],
      ['FINAL SCORE', `${scoreOf(ship).toLocaleString('en-US')}`],
    ];
    ctx.font = font(17, 700);
    stats.forEach(([label, value], i) => {
      const y = 312 + i * 31;
      ctx.textAlign = 'left';
      ctx.fillStyle = i === stats.length - 1 ? GOLD : DIM;
      ctx.fillText(label, VIEW_W / 2 - 200, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === stats.length - 1 ? GOLD : INK;
      ctx.fillText(value, VIEW_W / 2 + 200, y);
    });
    ctx.textAlign = 'center';
    ctx.font = font(22, 800);
    ctx.fillStyle = GOLD;
    ctx.fillText('Press ENTER to fly a new charter', VIEW_W / 2, 556);
  }
}

export function render(ctx, state, t) {
  ctx.clearRect(0, 0, 1280, 720);
  if (state.mode === 'surface' && state.surface) {
    drawSurface(ctx, state, t);
  } else {
    const cam = cameraFor(state);
    drawBackdrop(ctx, state, cam, t);
    drawBelts(ctx, state, cam);
    for (const site of state.system.sites) drawSite(ctx, site, cam, t);
    for (const p of state.system.planets) drawPlanet(ctx, p, cam, t, state.course === p);
    drawPort(ctx, cam, t);
    drawCourse(ctx, state, cam);
    drawShip(ctx, state.ship, cam, t);
    drawEffects(ctx, state, cam, t);
    drawTargetCard(ctx, state);
  }
  drawSidebar(ctx, state);
  if (state.mode === 'title' || state.mode === 'paused' || state.mode === 'ended') {
    drawOverlay(ctx, state);
  }
}
