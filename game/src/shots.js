// shots.js — frozen scenes for screenshots (?shot=cover|scan|surface|charted).
// Each one is a real mid-game state of the game's own code, set up so a
// single frame shows the ship, the worlds, the resources and the log.

import { createSurface } from './surface.js';

function richLog(state) {
  state.log = [
    { day: 1, text: 'Charter signed at Port Vesper: 30 days.', tone: 'info' },
    { day: 3, text: 'Charted Vesper Prime (verdant world): +322 cr.', tone: 'good' },
    { day: 3, text: 'Found singing ice that hums at dawn.', tone: 'find' },
    { day: 5, text: 'Wreck of the Calliope: salvaged 12 ore.', tone: 'good' },
    { day: 7, text: 'Charted Kestrel (ocean world): +419 cr.', tone: 'good' },
    { day: 8, text: 'Landed on Ondine: rover drilled 9 ore crystals.', tone: 'find' },
    { day: 10, text: 'Solar flare: sheltered behind Ondine.', tone: 'warn' },
    { day: 11, text: 'Course set for Aurelia, rich and far.', tone: 'info' },
  ];
}

function trailParticles(state, ship, count, hue) {
  for (let i = 0; i < count; i++) {
    const back = i * 7;
    state.particles.push({
      x: ship.x - Math.cos(ship.angle) * (18 + back) + (Math.sin(i * 7.3) * 5),
      y: ship.y - Math.sin(ship.angle) * (18 + back) + (Math.cos(i * 5.1) * 5),
      vx: -Math.cos(ship.angle) * 60, vy: -Math.sin(ship.angle) * 60,
      t: i * 0.03, life: 0.85, size: 3.4 - i * 0.12, hue,
    });
  }
}

export function applyShot(state, name) {
  const ship = state.ship;
  const planets = state.system.planets;
  state.mode = 'flying';
  richLog(state);
  ship.day = 11;
  ship.dayClock = 18;
  ship.fuel = 63;
  ship.hull = 86;
  ship.ore = 21;
  ship.credits = 2480;
  ship.charted = 5;
  ship.discoveries = 8;
  for (const i of [0, 1, 2, 3, 5]) planets[i].scanned = true;
  planets[1].landed = true;
  state.system.sites[0].looted = true;

  if (name === 'cover') {
    // Mid-burn between Ondine and Vesper Prime, course plotted onward.
    ship.x = 1550; ship.y = 2405;
    ship.angle = -0.72;
    ship.vx = 150; ship.vy = -128;
    ship.thrust = 1;
    state.course = planets[5];
    trailParticles(state, ship, 16, '#ffb84e');
    state.targetCard = {
      title: 'Ondine — desert world',
      line1: 'Ore 5/17 · hazard 1/4 · charted +356 cr · landed ✓',
      prompt: '[F] Land the rover again   ·   course: Aurelia, ≈17 fuel',
      hue: '#f2c078',
    };
  } else if (name === 'scan') {
    // The scan answers: ring expanding off Kestrel, banner up.
    const kestrel = planets[2];
    ship.x = kestrel.x - 265; ship.y = kestrel.y + 185;
    ship.angle = -0.6;
    ship.vx = 42; ship.vy = -30;
    ship.thrust = 0.35;
    ship.charted = 6;
    ship.credits = 2899;
    state.scanRing = { x: ship.x, y: ship.y, t: 0.62 };
    state.banner = { title: 'KESTREL', sub: 'Ocean world charted  ·  +419 credits', t: 0.7 };
    state.log.push({ day: 11, text: 'Charted Kestrel (ocean world): +419 cr.', tone: 'good' });
    state.log.push({ day: 11, text: 'Found tide pools full of silver fry. Ore 5/17, hazard 0/4.', tone: 'find' });
    state.targetCard = {
      title: 'Kestrel — ocean world',
      line1: 'Ore 5/17 · hazard 0/4 · slow below 95 km/s to land',
      prompt: '[F] Land the rover   ·   [E] scan again for detail',
      hue: '#7cc0f2',
    };
  } else if (name === 'surface') {
    // Down on Aurelia, hopper filling with crystal ore.
    const aurelia = planets[5];
    aurelia.landed = true;
    ship.x = aurelia.x - 130; ship.y = aurelia.y + 60;
    ship.ore = 24;
    state.surface = createSurface(aurelia, ship);
    state.surface.roverX = 396;
    state.surface.facing = 1;
    state.surface.collected = 6;
    state.surface.clock = 47;
    state.surface.drillT = 0.4;
    state.surface.message = 'Ore crystal drilled (6 in the hopper). Richer seams further east.';
    state.surface.crystals[0].x = 452;
    state.surface.crystals[0].taken = false;
    state.surface.crystals[1].x = 596;
    state.surface.crystals[2].x = 726;
    state.surface.crystals[3].x = 286;
    state.surface.crystals[3].taken = true;
    state.mode = 'surface';
    state.log.push({ day: 11, text: 'Down on Aurelia. Crystal seams everywhere — mind the clock.', tone: 'find' });
  } else if (name === 'charted') {
    // The charter complete: all twelve charted, homeward bound.
    for (const p of planets) p.scanned = true;
    ship.charted = 12;
    ship.discoveries = 19;
    ship.credits = 9640;
    ship.ore = 34;
    ship.fuel = 41;
    ship.hull = 78;
    ship.day = 27;
    const giant = planets[6];
    ship.x = giant.x - 330; ship.y = giant.y + 240;
    ship.angle = 2.55;
    ship.vx = -120; ship.vy = 66;
    ship.thrust = 0.8;
    trailParticles(state, ship, 14, '#ffb84e');
    state.mode = 'ended';
    state.ending = 'won';
    state.endingLine = 'All twelve worlds charted and Meridian home with ore in the hold.';
    state.log.push({ day: 27, text: 'The Long Dark charted. That is all twelve. Turning for home.', tone: 'good' });
    state.log.push({ day: 27, text: 'Docked at Port Vesper: sold 34 ore, charter closed in profit.', tone: 'good' });
  }
  return state;
}
