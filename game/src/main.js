// main.js — boot, input and the game loop for Farlight Survey.
// Modes: title → flying ⇄ surface → ended, with pause over any of them.

import { generateSystem, nearestPlanet, distance, HOME } from './world.js';
import { createShip, stepShip, shipSpeed, SURVEY_DAYS } from './ship.js';
import {
  createLog, logLine, scanPlanet, canLand, lootSite, dockAtPort, nearPort,
  maybeFlare, resolveFlare, SCAN_RANGE,
} from './discoveries.js';
import { createSurface, stepSurface } from './surface.js';
import { render, cameraFor, VIEW_W } from './render.js';
import { ensureAudio, setThrustLevel, toggleMute, sfx } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shotName = params.get('shot');

function freshState() {
  return {
    mode: 'title',
    system: generateSystem(seed),
    ship: createShip(),
    log: createLog(),
    course: null,
    surface: null,
    banner: null,
    burst: null,
    scanRing: null,
    flare: null,
    flareTimer: 70,
    particles: [],
    targetCard: null,
    ending: null,
    endingLine: '',
    hitCooldown: 0,
    deniedCooldown: 0,
  };
}

let state = freshState();
if (shotName) applyShot(state, shotName);
window.__farlight = { get state() { return state; } };

const keys = new Set();
addEventListener('keydown', (event) => {
  const code = event.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(code);
  ensureAudio();
  if (code === 'KeyM') {
    const muted = toggleMute();
    logLine(state, muted ? 'Sound off.' : 'Sound on.', 'dim');
  }
  if (code === 'KeyP' && (state.mode === 'flying' || state.mode === 'surface' || state.mode === 'paused')) {
    state.mode = state.mode === 'paused' ? (state.surface ? 'surface' : 'flying') : 'paused';
  }
  if (code === 'Enter' && state.mode === 'title') {
    state.mode = 'flying';
    sfx.dock();
  } else if (code === 'Enter' && state.mode === 'ended') {
    state = freshState();
    state.mode = 'flying';
    sfx.dock();
  }
  if (state.mode === 'flying') {
    if (code === 'KeyE') doScan();
    if (code === 'KeyF') doInteract();
  } else if (state.mode === 'surface' && code === 'KeyF') {
    // Handled in the surface step via the lift input flag.
  }
});
addEventListener('keyup', (event) => keys.delete(event.code));

// Clicking a world, site or the port plots a course with its fuel cost;
// clicking empty space drops a waypoint.
canvas.addEventListener('click', (event) => {
  ensureAudio();
  if (state.mode !== 'flying') return;
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (1280 / rect.width);
  const py = (event.clientY - rect.top) * (720 / rect.height);
  if (px > VIEW_W) return;
  const cam = cameraFor(state);
  const wx = px + cam.x;
  const wy = py + cam.y;
  let best = null;
  let bestD = 90;
  for (const p of state.system.planets) {
    const d = Math.hypot(p.x - wx, p.y - wy) - p.radius;
    if (d < bestD) { bestD = d; best = { x: p.x, y: p.y, name: p.scanned ? p.name : 'Unknown world' }; }
  }
  for (const s of state.system.sites) {
    const d = Math.hypot(s.x - wx, s.y - wy);
    if (d < bestD) { bestD = d; best = { x: s.x, y: s.y, name: s.name }; }
  }
  if (Math.hypot(HOME.x - wx, HOME.y - wy) < bestD) {
    best = { x: HOME.x, y: HOME.y, name: 'Port Vesper' };
  }
  state.course = best || { x: wx, y: wy, name: 'Waypoint' };
  sfx.scanAnswer();
  logLine(state, `Course plotted: ${state.course.name}.`, 'dim');
});

function readThrustInput() {
  let x = 0;
  let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  return {
    x, y,
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    brake: keys.has('Space'),
  };
}

function spawnBurst(x, y, hue, count = 42) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
    const speed = 60 + Math.random() * 190;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      t: 0, life: 0.9 + Math.random() * 0.7,
      size: 1.8 + Math.random() * 2.6, hue,
    });
  }
}

function doScan() {
  const { planet, surfaceDist } = nearestPlanet(state.system, state.ship);
  state.scanRing = { x: state.ship.x, y: state.ship.y, t: 0 };
  sfx.scanPing();
  if (planet && surfaceDist < SCAN_RANGE) {
    const wasScanned = planet.scanned;
    const result = scanPlanet(state, planet);
    if (result.ok) {
      sfx.discovery();
      spawnBurst(planet.x, planet.y, planet.hues[2]);
      state.course = null;
    } else if (wasScanned) {
      sfx.scanAnswer();
    }
  } else {
    // The scan still answers: bearing and range to the nearest unknown.
    const unknown = state.system.planets.filter((p) => !p.scanned);
    if (unknown.length === 0) {
      logLine(state, 'Scan: every world in the Reach is charted. Home, captain.', 'good');
    } else {
      unknown.sort((a, b) => distance(a, state.ship) - distance(b, state.ship));
      const target = unknown[0];
      const bearing = Math.round(((Math.atan2(target.y - state.ship.y, target.x - state.ship.x) * 180) / Math.PI + 450) % 360);
      logLine(state, `Scan: nearest uncharted world ${Math.round(distance(target, state.ship))} km, bearing ${bearing}°. Click the chart to plot.`, 'info');
      state.course = { x: target.x, y: target.y, name: 'Unknown world' };
    }
    sfx.scanAnswer();
  }
}

function doInteract() {
  const ship = state.ship;
  if (nearPort(ship)) {
    if (shipSpeed(ship) > 130) {
      logLine(state, 'Too fast to dock — brake with Space first.', 'warn');
      sfx.denied();
      return;
    }
    dockAtPort(state);
    sfx.dock();
    sfx.coin();
    if (ship.charted >= 12) endGame('won', 'All twelve worlds charted and Meridian home with ore in the hold.');
    return;
  }
  const site = state.system.sites.find(
    (s) => !s.looted && Math.hypot(s.x - ship.x, s.y - ship.y) < 120,
  );
  if (site) {
    if (shipSpeed(ship) > 110) {
      logLine(state, `Too fast to work ${site.name} — slow down first.`, 'warn');
      sfx.denied();
      return;
    }
    const kind = lootSite(state, site);
    sfx.pickup();
    spawnBurst(site.x, site.y, '#ffc95e', 30);
    if (kind === 'anomaly') sfx.alarm();
    return;
  }
  const { planet } = nearestPlanet(state.system, ship);
  const verdict = canLand(state, planet);
  if (!verdict.ok) {
    logLine(state, verdict.reason, 'warn');
    sfx.denied();
    return;
  }
  if (ship.fuel < 8) {
    logLine(state, 'Landing and lifting off needs 8 fuel in reserve. Not today.', 'warn');
    sfx.denied();
    return;
  }
  ship.fuel -= 4;
  planet.landed = true;
  state.surface = createSurface(planet, ship);
  state.mode = 'surface';
  sfx.thud();
  logLine(state, `Down on ${planet.name}. Rover away; surface clock running.`, 'find');
}

function leaveSurface(reason) {
  const ship = state.ship;
  const surface = state.surface;
  ship.ore += surface.collected;
  ship.fuel = Math.max(0, ship.fuel - 4);
  if (reason === 'timeout') {
    ship.hull = Math.max(0, ship.hull - 8);
    logLine(state, `Surface clock ran out on ${surface.planet.name}: hasty lift-off, hull -8, ${surface.collected} ore aboard.`, 'warn');
    sfx.alarm();
  } else {
    logLine(state, `Lifted off ${surface.planet.name} with ${surface.collected} ore in the hold.`, 'good');
    sfx.dock();
  }
  if (surface.planet.danger >= 3) {
    ship.hull = Math.max(0, ship.hull - 5);
    logLine(state, `${surface.planet.name}'s weather chewed the hull on the way up: -5.`, 'warn');
  }
  state.surface = null;
  state.mode = 'flying';
  ship.vx = 0;
  ship.vy = -40;
}

function endGame(ending, line) {
  state.mode = 'ended';
  state.ending = ending;
  state.endingLine = line;
  setThrustLevel(0);
  if (ending === 'won') sfx.win(); else sfx.lose();
}

function checkEndings() {
  const ship = state.ship;
  if (ship.hull <= 0) {
    endGame('lost', 'Meridian broke up in the Reach. The chart office sends condolences.');
  } else if (ship.day > SURVEY_DAYS) {
    endGame(ship.charted >= 12 ? 'won' : 'lost',
      ship.charted >= 12
        ? 'The Reach is charted, even if the charter ran long.'
        : `Thirty days gone with ${ship.charted} of 12 worlds charted. The Reach keeps its secrets.`);
  } else if (ship.fuel <= 0 && shipSpeed(ship) < 26 && !nearPort(ship)) {
    const cacheNear = state.system.sites.some(
      (s) => s.kind === 'fuel cache' && !s.looted && Math.hypot(s.x - ship.x, s.y - ship.y) < 260,
    );
    if (!cacheNear) {
      endGame('lost', 'Tank dry and drifting. A rescue tug will find Meridian eventually.');
    }
  }
}

function updateTargetCard() {
  const ship = state.ship;
  if (nearPort(ship)) {
    state.targetCard = {
      title: 'Port Vesper — home',
      line1: `Ore sells at 14 cr · fuel 3 cr · repairs 2 cr${ship.charted >= 12 ? ' · charter complete!' : ''}`,
      prompt: shipSpeed(ship) > 130 ? 'Brake with Space, then [F] dock' : '[F] Dock: sell ore, refuel, repair',
      hue: '#5ee6c8',
    };
    return;
  }
  const site = state.system.sites.find(
    (s) => !s.looted && Math.hypot(s.x - ship.x, s.y - ship.y) < 260,
  );
  if (site) {
    state.targetCard = {
      title: site.name,
      line1: `${site.kind} · ${Math.round(Math.hypot(site.x - ship.x, site.y - ship.y))} km away`,
      prompt: shipSpeed(ship) > 110 ? 'Slow below 110 km/s, then [F] salvage' : '[F] Salvage it',
      hue: '#ffc95e',
    };
    return;
  }
  const { planet, surfaceDist } = nearestPlanet(state.system, ship);
  if (planet && surfaceDist < 620) {
    if (!planet.scanned) {
      state.targetCard = {
        title: '?  Unknown world',
        line1: `${Math.round(surfaceDist)} km to the surface · uncharted`,
        prompt: surfaceDist < SCAN_RANGE ? '[E] Scan it and chart it' : 'Close within 430 km, then [E] scan',
        hue: '#ffd98a',
      };
    } else {
      const verdict = canLand(state, planet);
      state.targetCard = {
        title: `${planet.name} — ${planet.label.toLowerCase()}`,
        line1: `Ore ${planet.oreRichness}/17 · hazard ${planet.danger}/4 · speed ${Math.round(shipSpeed(ship))} km/s`,
        prompt: verdict.ok ? '[F] Land the rover and mine' : verdict.reason,
        hue: planet.hues[2],
        promptHue: verdict.ok ? '#5ee6c8' : '#8fa5c9',
      };
    }
    return;
  }
  state.targetCard = null;
}

function stepFlying(dt) {
  const ship = state.ship;
  const input = readThrustInput();
  const events = stepShip(ship, state.system, input, dt);
  for (const event of events) {
    if (event.type === 'fuel-empty') {
      logLine(state, 'Tank dry! Drift, pray, or find a fuel cache.', 'warn');
      sfx.alarm();
    } else if (event.type === 'thrust-denied' && state.deniedCooldown <= 0) {
      state.deniedCooldown = 2.5;
      sfx.denied();
    } else if (event.type === 'new-day') {
      logLine(state, `Day ${event.day} of ${SURVEY_DAYS}. ${12 - ship.charted} worlds still uncharted.`, 'info');
    }
  }
  state.deniedCooldown = Math.max(0, state.deniedCooldown - dt);
  setThrustLevel(ship.thrust);
  if (ship.thrust > 0.05 && Math.random() < 0.85) {
    state.particles.push({
      x: ship.x - Math.cos(ship.thrustAngle) * 20,
      y: ship.y - Math.sin(ship.thrustAngle) * 20,
      vx: -Math.cos(ship.thrustAngle) * 130 + (Math.random() - 0.5) * 40,
      vy: -Math.sin(ship.thrustAngle) * 130 + (Math.random() - 0.5) * 40,
      t: 0, life: 0.55, size: 2.6, hue: '#ffb84e',
    });
  }
  // Asteroid gravel: slow through it or pay hull.
  state.hitCooldown = Math.max(0, state.hitCooldown - dt);
  if (state.hitCooldown <= 0 && shipSpeed(ship) > 55) {
    outer: for (const belt of state.system.belts) {
      for (const rock of belt.rocks) {
        if (Math.hypot(rock.x - ship.x, rock.y - ship.y) < rock.r + 13) {
          ship.hull = Math.max(0, ship.hull - 4);
          ship.vx *= 0.55;
          ship.vy *= 0.55;
          state.hitCooldown = 1.1;
          logLine(state, 'Asteroid strike: hull -4. Slow down in the belts.', 'warn');
          sfx.clank();
          spawnBurst(ship.x, ship.y, '#c8d2e4', 16);
          break outer;
        }
      }
    }
  }
  // Bumping a world.
  for (const p of state.system.planets) {
    const d = Math.hypot(p.x - ship.x, p.y - ship.y);
    if (d < p.radius + 12 && d > 0) {
      const nx = (ship.x - p.x) / d;
      const ny = (ship.y - p.y) / d;
      ship.x = p.x + nx * (p.radius + 12);
      ship.y = p.y + ny * (p.radius + 12);
      const impact = -(ship.vx * nx + ship.vy * ny);
      if (impact > 130) {
        ship.hull = Math.max(0, ship.hull - 9);
        logLine(state, `Hard contact with ${p.scanned ? p.name : 'an uncharted world'}: hull -9.`, 'warn');
        sfx.clank();
      }
      ship.vx += nx * impact * 1.5;
      ship.vy += ny * impact * 1.5;
    }
  }
  if (maybeFlare(state, dt) === 'warn') sfx.alarm();
  const flareResult = resolveFlare(state, dt);
  if (flareResult === 'hit') { sfx.clank(); spawnBurst(ship.x, ship.y, '#ff9a5e', 26); }
  if (state.course && Math.hypot(state.course.x - ship.x, state.course.y - ship.y) < 90) {
    state.course = null;
  }
  updateTargetCard();
  checkEndings();
}

function stepSurfaceMode(dt) {
  const surface = state.surface;
  const result = stepSurface(surface, {
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    lift: keys.has('KeyF'),
  }, dt);
  if (surface.justCollected) {
    surface.justCollected = false;
    sfx.pickup();
  }
  if (result) leaveSurface(result);
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = shotName ? 12.3 : now / 1000;
  if (!shotName) {
    if (state.mode === 'flying') stepFlying(dt);
    else if (state.mode === 'surface') stepSurfaceMode(dt);
    else setThrustLevel(0);
    if (state.banner) {
      state.banner.t += dt;
      if (state.banner.t > 3.3) state.banner = null;
    }
    if (state.scanRing) {
      state.scanRing.t += dt;
      if (state.scanRing.t > 1.3) state.scanRing = null;
    }
    for (const p of state.particles) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    state.particles = state.particles.filter((p) => p.t < p.life);
  }
  render(ctx, state, t);
}
requestAnimationFrame(frame);
