// discoveries.js — scanning, landing rights, derelict loot, the home
// port economy and the captain's log: everything a find changes about
// what you do next.

import { HOME, distance } from './world.js';
import { MAX_FUEL, MAX_HULL, CARGO_CAP, shipSpeed } from './ship.js';

export const SCAN_RANGE = 430;
export const LAND_RANGE = 120;
export const LAND_MAX_SPEED = 95;
export const DOCK_RANGE = 210;
export const ORE_PRICE = 14;
export const FUEL_PRICE = 3;
export const REPAIR_PRICE = 2;

export function createLog() {
  return [
    { day: 1, text: 'Charter signed at Port Vesper. Thirty days to chart the Reach.', tone: 'info' },
    { day: 1, text: 'Tank full, hold empty. The far worlds pay best.', tone: 'info' },
  ];
}

export function logLine(state, text, tone = 'info') {
  state.log.push({ day: state.ship.day, text, tone });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

// A scan answers: it names the world, prices the chart, hints at ore
// and danger, and sometimes turns up something that reroutes you.
export function scanPlanet(state, planet) {
  const ship = state.ship;
  if (planet.scanned) {
    logLine(state, `${planet.name}: already charted. Ore ${planet.oreRichness}/17, hazard ${planet.danger}/4.`, 'dim');
    return { ok: false, reason: 'already' };
  }
  planet.scanned = true;
  ship.charted += 1;
  ship.discoveries += 1;
  ship.credits += planet.chartValue;
  logLine(state, `Charted ${planet.name} (${planet.label.toLowerCase()}): +${planet.chartValue} cr.`, 'good');
  logLine(state, `Found ${planet.finding}. Ore ${planet.oreRichness}/17, hazard ${planet.danger}/4.`, 'find');
  state.banner = { title: planet.name.toUpperCase(), sub: `${planet.label} charted  ·  +${planet.chartValue} credits`, t: 0 };
  state.burst = { x: planet.x, y: planet.y, t: 0, hue: planet.hues[2] };
  return { ok: true };
}

export function canLand(state, planet) {
  if (!planet) return { ok: false, reason: 'No world in reach.' };
  if (!planet.scanned) return { ok: false, reason: `Scan ${planet.name} before landing (E).` };
  const d = distance(planet, state.ship) - planet.radius;
  if (d > LAND_RANGE) return { ok: false, reason: `Too far from ${planet.name} to land.` };
  if (shipSpeed(state.ship) > LAND_MAX_SPEED) return { ok: false, reason: 'Too fast to land — brake with Space.' };
  if (planet.kind === 'gas') return { ok: false, reason: 'A gas giant has no ground to land on.' };
  return { ok: true };
}

// Derelicts and caches: fly close and slow, press F, take what is left.
export function lootSite(state, site) {
  const ship = state.ship;
  site.looted = true;
  ship.discoveries += 1;
  if (site.kind === 'fuel cache') {
    const got = Math.min(MAX_FUEL - ship.fuel, 42);
    ship.fuel += got;
    ship.stranded = ship.fuel <= 0;
    logLine(state, `${site.name}: siphoned ${Math.round(got)} fuel. The tank breathes again.`, 'good');
    state.banner = { title: 'FUEL CACHE', sub: `+${Math.round(got)} fuel from ${site.name}`, t: 0 };
    return 'fuel';
  }
  if (site.kind === 'anomaly') {
    const credits = 420 + site.seed % 380;
    ship.credits += credits;
    ship.hull = Math.max(1, ship.hull - 7);
    logLine(state, `${site.name} sang back at the hull (-7) and paid ${credits} cr in chart data.`, 'find');
    state.banner = { title: 'ANOMALY RECORDED', sub: `+${credits} credits  ·  hull -7`, t: 0 };
    return 'anomaly';
  }
  const ore = Math.min(CARGO_CAP - ship.ore, 9 + (site.seed % 8));
  ship.ore += ore;
  logLine(state, `${site.name}: cut ${ore} ore from the wreck. Someone else's bad day.`, 'good');
  state.banner = { title: 'DERELICT SALVAGED', sub: `+${ore} ore from ${site.name}`, t: 0 };
  return 'ore';
}

// Port Vesper: sell ore, buy fuel, patch the hull. One press does the
// sensible thing in order, and the log itemises it.
export function dockAtPort(state) {
  const ship = state.ship;
  const lines = [];
  if (ship.ore > 0) {
    const earned = ship.ore * ORE_PRICE;
    ship.credits += earned;
    lines.push(`Sold ${ship.ore} ore for ${earned} cr.`);
    ship.ore = 0;
  }
  const fuelWanted = Math.floor(MAX_FUEL - ship.fuel);
  const fuelBought = Math.min(fuelWanted, Math.floor(ship.credits / FUEL_PRICE));
  if (fuelBought > 0) {
    ship.fuel += fuelBought;
    ship.credits -= fuelBought * FUEL_PRICE;
    ship.stranded = false;
    lines.push(`Bought ${fuelBought} fuel for ${fuelBought * FUEL_PRICE} cr.`);
  }
  const hullWanted = Math.floor(MAX_HULL - ship.hull);
  const repaired = Math.min(hullWanted, Math.floor(ship.credits / REPAIR_PRICE));
  if (repaired > 0) {
    ship.hull += repaired;
    ship.credits -= repaired * REPAIR_PRICE;
    lines.push(`Patched ${repaired} hull for ${repaired * REPAIR_PRICE} cr.`);
  }
  if (lines.length === 0) lines.push('Port Vesper: nothing to sell, tank and hull already sound.');
  for (const line of lines) logLine(state, line, 'good');
  state.banner = { title: 'PORT VESPER', sub: lines[0], t: 0 };
  return lines;
}

export function nearPort(ship) {
  return Math.hypot(ship.x - HOME.x, ship.y - HOME.y) < DOCK_RANGE;
}

// Solar weather: a flare warning gives you time to hide behind a world
// or eat the hull damage. Discoveries should change the next move.
export function maybeFlare(state, dt) {
  state.flareTimer -= dt;
  if (state.flareTimer > 0) return null;
  state.flareTimer = 55 + Math.random() * 50;
  if (state.ship.day < 2) return null;
  logLine(state, 'Solar flare inbound! Shelter close behind a world or take hull damage.', 'warn');
  state.flare = { t: 0, warn: 6 };
  return 'warn';
}

export function resolveFlare(state, dt) {
  if (!state.flare) return null;
  state.flare.t += dt;
  if (state.flare.t < state.flare.warn) return null;
  const sheltered = state.system.planets.some(
    (p) => distance(p, state.ship) < p.radius * 1.9,
  );
  state.flare = null;
  if (sheltered) {
    logLine(state, 'The flare broke over the planet\'s shoulder. Meridian rode it out.', 'good');
    return 'sheltered';
  }
  state.ship.hull = Math.max(0, state.ship.hull - 12);
  logLine(state, 'Flare caught Meridian in the open: hull -12.', 'warn');
  return 'hit';
}
