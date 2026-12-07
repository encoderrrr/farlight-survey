// surface.js — the landing scene: put the little rover down, drive it
// over the regolith, drill ore crystals and get back to the ship before
// the surface clock (and the weather) runs out.

import { makeRng } from './world.js';
import { CARGO_CAP } from './ship.js';

export const SURFACE_SECONDS = 75;

export function createSurface(planet, ship) {
  const rng = makeRng(planet.seed);
  const crystals = [];
  const count = 7 + planet.oreRichness;
  for (let i = 0; i < count; i++) {
    crystals.push({
      x: 140 + rng() * 1500,
      size: 14 + rng() * 26,
      taken: false,
      hue: planet.hues[2],
      seed: rng() * Math.PI * 2,
    });
  }
  const rocks = [];
  for (let i = 0; i < 26; i++) {
    rocks.push({ x: rng() * 1750, r: 8 + rng() * 30, seed: rng() * Math.PI * 2 });
  }
  const hills = [];
  for (let i = 0; i < 9; i++) {
    hills.push({ x: i * 220 + rng() * 90, w: 260 + rng() * 240, h: 60 + rng() * 130 });
  }
  return {
    planet,
    roverX: 90,
    roverVx: 0,
    facing: 1,
    wheelSpin: 0,
    crystals,
    rocks,
    hills,
    collected: 0,
    clock: SURFACE_SECONDS,
    drillT: 0,
    message: `Down on ${planet.name}. Drive with A/D, drill crystals, return to Meridian.`,
    cargoRoom: CARGO_CAP - ship.ore,
  };
}

export function groundHeight(surface, x) {
  let y = 0;
  for (const h of surface.hills) {
    const d = (x - h.x) / h.w;
    y += h.h * 0.16 * Math.exp(-d * d * 2.2);
  }
  return y + Math.sin(x * 0.011 + surface.planet.seed % 7) * 7;
}

// One rover step. Returns 'lift-off' when the player drives back to the
// ship and presses F, 'timeout' when the surface clock ends, else null.
export function stepSurface(surface, input, dt) {
  surface.clock -= dt;
  const accel = 340;
  if (input.left) { surface.roverVx -= accel * dt; surface.facing = -1; }
  if (input.right) { surface.roverVx += accel * dt; surface.facing = 1; }
  surface.roverVx *= Math.pow(0.25, dt);
  surface.roverX = Math.max(46, Math.min(1680, surface.roverX + surface.roverVx * dt));
  surface.wheelSpin += surface.roverVx * dt * 0.09;
  surface.drillT = Math.max(0, surface.drillT - dt);

  for (const c of surface.crystals) {
    if (c.taken) continue;
    if (Math.abs(c.x - surface.roverX) < 34 && Math.abs(surface.roverVx) < 60) {
      if (surface.collected >= surface.cargoRoom) {
        surface.message = 'Hold is full — back to Meridian and lift off (F).';
      } else {
        c.taken = true;
        surface.collected += 1;
        surface.drillT = 0.45;
        surface.message = `Ore crystal drilled (${surface.collected} in the hopper).`;
        surface.justCollected = true;
      }
    }
  }
  if (input.lift && surface.roverX < 190) return 'lift-off';
  if (surface.clock <= 0) return 'timeout';
  return null;
}
