// world.js — the Vesper Reach: a seeded star system of twelve worlds,
// derelict sites, asteroid belts and one home port, laid out so that
// going further from home pays better and costs more fuel to reach.

export const WORLD_W = 5200;
export const WORLD_H = 3600;
export const HOME = { x: 700, y: 2950 };

// Small deterministic RNG so every survey starts from the same chart
// for a given seed (and screenshots are reproducible).
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WORLD_KINDS = [
  { kind: 'verdant', label: 'Verdant world', hues: ['#3fae6a', '#2b7a4b', '#79d69a'], ore: 3, danger: 0 },
  { kind: 'desert', label: 'Desert world', hues: ['#d99a4e', '#b06f2e', '#f2c078'], ore: 5, danger: 1 },
  { kind: 'ocean', label: 'Ocean world', hues: ['#2e7fd9', '#1b4f96', '#7cc0f2'], ore: 4, danger: 0 },
  { kind: 'frozen', label: 'Frozen world', hues: ['#bfe6f2', '#7fb6cc', '#eefaff'], ore: 6, danger: 1 },
  { kind: 'volcanic', label: 'Volcanic world', hues: ['#c24a32', '#7c2618', '#f28a4e'], ore: 9, danger: 3 },
  { kind: 'crystal', label: 'Crystal world', hues: ['#9a6ae0', '#5e3aa8', '#d3b8ff'], ore: 11, danger: 2 },
  { kind: 'gas', label: 'Gas giant', hues: ['#e0b46a', '#a87c3a', '#f7dfae'], ore: 2, danger: 1 },
  { kind: 'ruin', label: 'Ruin world', hues: ['#8a8f7a', '#5c604e', '#c9cdb2'], ore: 8, danger: 2 },
];

const NAMES = [
  'Vesper Prime', 'Ondine', 'Kestrel', 'Marisol', 'Tumbrel', 'Aurelia',
  'Nocturne', 'Pellucid', 'Gannet', 'Ithaca Minor', 'Sorrel', 'The Long Dark',
];

const FINDINGS = [
  'singing ice that hums at dawn',
  'a forest of glass reeds',
  'tide pools full of silver fry',
  'ruins older than the chart office',
  'a river that flows uphill',
  'buried seed vaults, still sealed',
  'storms that spell slow spirals',
  'a moonlet of almost pure iron',
  'caves lit by patient fungi',
  'a beacon repeating prime numbers',
  'fossil reefs on a dry seabed',
  'aurora that answers the radio',
];

// Places the twelve worlds on branching routes out from home port:
// near worlds are safe and poor, far worlds are rich and hazardous,
// and no single straight line visits them all.
const ANCHORS = [
  [1480, 2620], [1820, 2020], [1280, 1420], [2140, 1120],
  [2680, 1780], [2420, 2640], [3220, 880], [3480, 1920],
  [3180, 2880], [4120, 1220], [4380, 2320], [4720, 760],
];

export function generateSystem(seed) {
  const rng = makeRng(seed);
  const planets = [];
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    let x = ANCHORS[i][0] + (rng() - 0.5) * 260;
    let y = ANCHORS[i][1] + (rng() - 0.5) * 220;
    x = Math.max(320, Math.min(WORLD_W - 320, x));
    y = Math.max(300, Math.min(WORLD_H - 300, y));
    const spec = WORLD_KINDS[i % WORLD_KINDS.length];
    planets.push({
      id: i,
      name: NAMES[i],
      kind: spec.kind,
      label: spec.label,
      hues: spec.hues,
      x, y,
      radius: 46 + rng() * 52 + (spec.kind === 'gas' ? 55 : 0),
      ring: spec.kind === 'gas' || rng() < 0.22,
      moons: Math.floor(rng() * 3),
      oreRichness: spec.ore + Math.floor(t * 6),
      danger: spec.danger + (t > 0.75 ? 1 : 0),
      finding: FINDINGS[i],
      chartValue: 220 + Math.round(t * 780) + Math.floor(rng() * 120),
      scanned: false,
      landed: false,
      seed: Math.floor(rng() * 1e9),
      spin: rng() * Math.PI * 2,
    });
  }
  // Derelicts: one-off sites worth a detour — fuel, ore or a story.
  const sites = [];
  const siteKinds = ['derelict', 'fuel cache', 'anomaly', 'derelict', 'fuel cache', 'anomaly'];
  for (let i = 0; i < siteKinds.length; i++) {
    const near = planets[(i * 2 + 1) % planets.length];
    sites.push({
      id: i,
      kind: siteKinds[i],
      name: ['Wreck of the Calliope', 'Survey cache K-9', 'The Listening Stone',
             'Wreck of the Bantam', 'Survey cache R-2', 'The Hollow Bell'][i],
      x: near.x + (rng() - 0.5) * 900,
      y: near.y + (rng() - 0.5) * 700,
      looted: false,
      seed: Math.floor(rng() * 1e9),
    });
  }
  // Asteroid belts: slow, damaging gravel between the good worlds.
  const belts = [];
  for (let i = 0; i < 5; i++) {
    const rocks = [];
    const cx = 900 + rng() * (WORLD_W - 1800);
    const cy = 500 + rng() * (WORLD_H - 1000);
    for (let j = 0; j < 46; j++) {
      rocks.push({
        x: cx + (rng() - 0.5) * 780,
        y: cy + (rng() - 0.5) * 300,
        r: 4 + rng() * 9,
        rot: rng() * Math.PI * 2,
        seed: Math.floor(rng() * 1e9),
      });
    }
    belts.push({ x: cx, y: cy, rocks });
  }
  // Nebula washes and the starfield are pure scenery, seeded the same way.
  const nebulae = [];
  const nebulaHues = ['rgba(88,60,180,', 'rgba(30,110,160,', 'rgba(180,70,110,', 'rgba(40,150,130,'];
  for (let i = 0; i < 9; i++) {
    nebulae.push({
      x: rng() * WORLD_W, y: rng() * WORLD_H,
      r: 420 + rng() * 700,
      hue: nebulaHues[i % nebulaHues.length],
      alpha: 0.05 + rng() * 0.07,
    });
  }
  const stars = [];
  for (let i = 0; i < 900; i++) {
    stars.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 0.6 + rng() * 1.7, tw: rng() * Math.PI * 2 });
  }
  return { planets, sites, belts, nebulae, stars };
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// The nearest body the ship could scan or land on right now.
export function nearestPlanet(system, ship) {
  let best = null;
  let bestD = Infinity;
  for (const p of system.planets) {
    const d = distance(p, ship) - p.radius;
    if (d < bestD) { bestD = d; best = p; }
  }
  return { planet: best, surfaceDist: bestD };
}
