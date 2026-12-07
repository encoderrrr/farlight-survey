// ship.js — the survey ship Meridian: Newtonian thrust and drift,
// gravity wells around every world, and the fuel that makes a route
// a decision instead of a straight line.

import { HOME, WORLD_W, WORLD_H } from './world.js';

export const MAX_FUEL = 100;
export const MAX_HULL = 100;
export const CARGO_CAP = 40;
export const SURVEY_DAYS = 30;

export function createShip() {
  return {
    x: HOME.x + 40, y: HOME.y - 250,
    vx: 0, vy: 0,
    angle: -0.6,
    thrust: 0,          // 0..1, for the plume and the rumble
    thrustAngle: 0,
    fuel: MAX_FUEL,
    hull: MAX_HULL,
    ore: 0,
    credits: 350,
    day: 1,
    dayClock: 0,        // seconds into the current day
    charted: 0,
    discoveries: 0,
    stranded: false,
  };
}

const THRUST_ACCEL = 185;
const BOOST_MULT = 1.85;
const FUEL_PER_SECOND = 4.0;
const DAY_SECONDS = 46;

// One physics step. `input` is {x, y, boost, brake} with x/y in -1..1.
// Returns events the caller turns into log lines and sounds.
export function stepShip(ship, system, input, dt) {
  const events = [];
  const mag = Math.hypot(input.x, input.y);
  ship.thrust = 0;
  if (mag > 0.05 && ship.fuel > 0) {
    const boost = input.boost ? BOOST_MULT : 1;
    const ax = (input.x / mag) * THRUST_ACCEL * boost;
    const ay = (input.y / mag) * THRUST_ACCEL * boost;
    ship.vx += ax * dt;
    ship.vy += ay * dt;
    ship.angle = Math.atan2(input.y, input.x);
    ship.thrustAngle = ship.angle;
    ship.thrust = input.boost ? 1 : 0.62;
    ship.fuel = Math.max(0, ship.fuel - FUEL_PER_SECOND * boost * dt);
    if (ship.fuel === 0 && !ship.stranded) {
      ship.stranded = true;
      events.push({ type: 'fuel-empty' });
    }
  } else if (mag > 0.05 && ship.fuel <= 0) {
    events.push({ type: 'thrust-denied' });
  }
  if (input.brake && ship.fuel > 0) {
    const damp = Math.pow(0.12, dt);
    ship.vx *= damp;
    ship.vy *= damp;
    ship.fuel = Math.max(0, ship.fuel - 1.6 * dt);
    ship.thrust = Math.max(ship.thrust, 0.3);
    ship.thrustAngle = Math.atan2(ship.vy, ship.vx) + Math.PI;
  }
  // Gravity: every world pulls, strongest close in. Slingshots are free;
  // careless approaches are not.
  for (const p of system.planets) {
    const dx = p.x - ship.x;
    const dy = p.y - ship.y;
    const d2 = dx * dx + dy * dy;
    const reach = p.radius * 4.2;
    if (d2 < reach * reach && d2 > 1) {
      const d = Math.sqrt(d2);
      const pull = Math.min(190, (p.radius * 2600) / d2);
      ship.vx += (dx / d) * pull * dt;
      ship.vy += (dy / d) * pull * dt;
    }
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // The chart has edges; bounce softly off them.
  if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > WORLD_W - 40) { ship.x = WORLD_W - 40; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > WORLD_H - 40) { ship.y = WORLD_H - 40; ship.vy = -Math.abs(ship.vy) * 0.4; }
  // The survey clock: thirty days of charter, then the Reach closes.
  ship.dayClock += dt;
  if (ship.dayClock >= DAY_SECONDS) {
    ship.dayClock -= DAY_SECONDS;
    ship.day += 1;
    events.push({ type: 'new-day', day: ship.day });
  }
  return events;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

// Rough fuel to reach a point and stop there — the number that turns
// "shall I push on?" into arithmetic. Shown on the course marker.
export function fuelToReach(ship, target) {
  const d = Math.hypot(target.x - ship.x, target.y - ship.y);
  const cruise = 260;
  // Accelerate to cruise, coast, brake to a stop, plus corrections.
  const burnSeconds = 2 * (cruise / THRUST_ACCEL) + (d / cruise) * 0.35;
  return Math.round(burnSeconds * FUEL_PER_SECOND * 10) / 10;
}

export function scoreOf(ship) {
  return ship.credits + ship.ore * 14 + ship.charted * 250 + ship.discoveries * 120
    + Math.round(ship.hull) + Math.round(ship.fuel);
}
