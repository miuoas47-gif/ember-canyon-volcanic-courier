// Ember Canyon world: deterministic volcanic-desert terrain, landmarks and props.
// Coordinates are metres: +x east, +z north, +y up. The home strip runs north from the origin.

export const WORLD = {
  strip: { x: 0, z0: -560, z1: 760, width: 46, heading: 0 },
  volcano: { x: 2500, z: 3600, peak: 660 },
  town: { x: -1150, z: -1250 },
  ceiling: 1500,
};

function hash(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) {
  return noise(x, z) * 0.55 + noise(x * 2.13 + 7.3, z * 2.13 + 2.9) * 0.28 + noise(x * 4.7 + 13.1, z * 4.7 + 5.7) * 0.17;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
export { clamp, lerp };

// The lava river snakes north through the canyon; everything scenic keys off this centreline.
export function canyonCentre(z) {
  return 560 * Math.sin(z * 0.00052) + 270 * Math.sin(z * 0.00131 + 1.7) - 120;
}

export function terrainHeight(x, z) {
  // Rolling desert floor with stepped mesa plateaus.
  let h = 26 + fbm(x * 0.00045, z * 0.00045) * 90;
  const mesa = fbm(x * 0.00022 + 31, z * 0.00022 + 8);
  if (mesa > 0.58) {
    const t = clamp((mesa - 0.58) / 0.2, 0, 1);
    h += smooth(t) * 210;
    h = lerp(h, Math.round(h / 34) * 34, 0.35 * t); // sedimentary benches
  }
  // The canyon itself: a deep carved channel with steep strata walls.
  const d = Math.abs(x - canyonCentre(z));
  const carve = Math.exp(-((d / 300) ** 2));
  h -= carve * 150;
  h -= Math.exp(-((d / 95) ** 2)) * 42; // inner gorge holding the lava
  // Ember Peak, the volcano, plus a basalt shoulder to the west.
  const dv = Math.hypot(x - WORLD.volcano.x, z - WORLD.volcano.z);
  h += WORLD.volcano.peak * Math.exp(-((dv / 1050) ** 2));
  h -= 150 * Math.exp(-((dv / 210) ** 2)); // crater bowl
  const dw = Math.hypot(x + 2750, z - 1950);
  h += 380 * Math.exp(-((dw / 900) ** 2));
  // Flatten the home strip and the adobe town pad.
  const stripT = clamp(1 - Math.max(0, Math.abs(x) - 90) / 260, 0, 1) *
    clamp(1 - Math.max(0, Math.abs(z - 100) - 760) / 320, 0, 1);
  h = lerp(h, 0, smooth(stripT));
  const townD = Math.hypot(x - WORLD.town.x, z - WORLD.town.z);
  h = lerp(h, 34, smooth(clamp(1 - (townD - 260) / 420, 0, 1)));
  return h;
}

export function lavaProximity(x, z) {
  const d = Math.abs(x - canyonCentre(z));
  const dv = Math.hypot(x - WORLD.volcano.x, z - WORLD.volcano.z);
  return Math.max(Math.exp(-((d / 80) ** 2)), Math.exp(-((dv / 260) ** 2)));
}

// Seeded scatter so every visit (and every screenshot) sees the same canyon.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export const PROPS = (() => {
  const r = rng(20261221);
  const props = [];
  for (let i = 0; i < 520; i++) {
    const x = (r() - 0.5) * 9000, z = (r() - 0.42) * 9800;
    const h = terrainHeight(x, z);
    if (h < -60 || lavaProximity(x, z) > 0.25) continue;
    if (Math.abs(x) < 160 && z > -800 && z < 1100) continue;
    const kind = r();
    props.push({ kind: kind < 0.42 ? 'cactus' : kind < 0.72 ? 'rock' : kind < 0.9 ? 'shrub' : 'hoodoo',
      x, z, y: h, s: 0.7 + r() * 1.5, rot: r() * Math.PI * 2, tone: r() });
  }
  // Adobe town: flat-roofed blocks around a plaza, plus a water tower and mission bell tower.
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, rad = 60 + r() * 330;
    const x = WORLD.town.x + Math.cos(a) * rad, z = WORLD.town.z + Math.sin(a) * rad * 0.8;
    props.push({ kind: 'adobe', x, z, y: terrainHeight(x, z), s: 14 + r() * 26, hgt: 12 + r() * 30, rot: (r() - 0.5) * 0.7, tone: r() });
  }
  props.push({ kind: 'tower', x: WORLD.town.x + 40, z: WORLD.town.z + 30, y: terrainHeight(WORLD.town.x + 40, WORLD.town.z + 30), s: 1, rot: 0, tone: 0.5 });
  props.push({ kind: 'watertower', x: WORLD.town.x - 260, z: WORLD.town.z - 140, y: terrainHeight(WORLD.town.x - 260, WORLD.town.z - 140), s: 1, rot: 0, tone: 0.5 });
  // Windmill pumps and a rusted rail trestle across a side wash.
  for (const [x, z] of [[-620, 420], [880, -420], [-1500, 900], [1350, 1500], [-420, -1900]])
    props.push({ kind: 'windmill', x, z, y: terrainHeight(x, z), s: 1, rot: r() * 3, tone: r() });
  return props;
})();

export const BALLOONS = [
  { x: -700, z: 1600, y: 520, hue: 8, drift: 0.011 },
  { x: 1150, z: 2400, y: 640, hue: 190, drift: 0.008 },
  { x: -1900, z: -300, y: 470, hue: 42, drift: 0.013 },
  { x: 600, z: -2100, y: 560, hue: 320, drift: 0.009 },
];

export const CLOUDS = (() => {
  const r = rng(777);
  return Array.from({ length: 42 }, () => ({
    x: (r() - 0.5) * 11000, z: (r() - 0.4) * 11000, y: 950 + r() * 560,
    s: 170 + r() * 330, tone: r(),
  }));
})();

// Gate course threading the canyon north, climbing toward Ember Peak, then home.
export const GATES = (() => {
  const gates = [];
  const zs = [900, 1450, 2000, 2550, 3100, 3650, 4200];
  zs.forEach((z, i) => gates.push({
    x: canyonCentre(z) + (i % 2 ? 90 : -90), z, y: 190 + i * 52,
    r: 62, name: ['Cinder Mouth', 'Strata Bend', 'Hoodoo Slalom', 'Lava Falls', 'Ash Shelf', 'Crater Rim', 'Ember Crown'][i],
  }));
  gates.push({ x: 1500, z: 2900, y: 560, r: 66, name: 'Basalt Dive' });
  gates.push({ x: 700, z: 1900, y: 430, r: 66, name: 'Mesa Shoulder' });
  gates.push({ x: -350, z: 1050, y: 300, r: 66, name: 'Town Overlook' });
  gates.push({ x: -120, z: 350, y: 185, r: 70, name: 'Finals Gate' });
  gates.push({ x: 0, z: -250, y: 120, r: 76, name: 'Home Gate' });
  return gates;
})();

export const DROP_ZONES = [
  { x: WORLD.town.x + 120, z: WORLD.town.z + 90, name: 'San Brasa plaza' },
  { x: -620, z: 470, name: 'Windmill ranch' },
  { x: 920, z: -380, name: 'Rail siding' },
  { x: canyonCentre(2300) + 330, z: 2300, name: 'Geologist camp' },
  { x: 1500, z: 1150, name: 'Prospector claim' },
].map((d) => ({ ...d, y: terrainHeight(d.x, d.z), r: 95 }));
