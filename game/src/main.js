// Ember Canyon — Volcanic Courier. Entry point: game state, mission setups,
// the main loop, screen flow, and staged scenes for screenshots (?shot=...).
import { Renderer } from './render.js';
import { drawHud, drawTitle, drawHelp, drawPause, drawResults, MISSIONS } from './hud.js';
import { freshPlane, stepPlane } from './physics.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { updateMissions, updateParticles, dropCargo, currentTarget, burst, popup } from './missions.js';
import { canyonCentre, GATES, clamp } from './world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundBank();
const CAMERAS = ['chase', 'cockpit', 'wing', 'tower'];

const G = {
  phase: 'title', // title | fly | pause | help | results
  mission: 'gates',
  plane: freshPlane(),
  camera: 'chase',
  dayT: 0.72,
  time: 0,
  missionTime: 0,
  score: 0, best: 0, combo: 1,
  gateIndex: 0, gatesHit: 0, dropIndex: 0, dropsHit: 0,
  cargoReady: true, crates: [], particles: [], popups: [],
  target: null, inputAxes: { pitch: 0, roll: 0, yaw: 0, throttle: 0 },
  hoverCard: -1, landedOnce: false, snapCamera: true,
  resultTitle: '', resultLines: [], stars: 0, landingGrade: null,
  frozen: false,
};
window.__ember = G;

function loadBest(mission) {
  try { return Number(localStorage.getItem('ember-canyon-best-' + mission)) || 0; } catch { return 0; }
}

function startMission(id) {
  const p = freshPlane();
  G.mission = id;
  G.plane = p;
  G.score = 0; G.combo = 1; G.missionTime = 0;
  G.gateIndex = 0; G.gatesHit = 0; G.dropIndex = 0; G.dropsHit = 0;
  G.cargoReady = true; G.crates = []; G.particles = []; G.popups = [];
  G.landedOnce = false; G.landingGrade = null;
  G.best = loadBest(id);
  G.camera = 'chase'; G.snapCamera = true;
  if (id === 'gates') {
    G.dayT = 0.6;
    popup(G, 'FULL THROTTLE (W) — ROTATE AT 55 KT', '#7ae0d4');
  } else if (id === 'cargo') {
    G.dayT = 0.36;
    Object.assign(p, { x: -1150, y: 430, z: -2600, heading: 0.12, speed: 47, throttle: 0.72, gear: false, onGround: false });
    popup(G, 'FIRST DELIVERY: SAN BRASA PLAZA', '#7ae0d4');
  } else if (id === 'landing') {
    G.dayT = 0.87;
    Object.assign(p, { x: 26, y: 168, z: -2050, heading: -0.03, speed: 37, throttle: 0.3, gear: true, flaps: 1, onGround: false, pitch: -0.05, vspeed: -3.4 });
    popup(G, 'FINAL: RUNWAY 36 — GEAR DOWN, FLAPS SET', '#7ae0d4');
  } else {
    G.dayT = 0.52;
    Object.assign(p, { x: canyonCentre(700) - 320, y: 470, z: 500, heading: 0.42, speed: 52, throttle: 0.78, gear: false, onGround: false, roll: 0.24 });
    popup(G, 'FREE FLIGHT — THE CANYON IS YOURS', '#7ae0d4');
  }
  G.phase = 'fly';
  input.mouse.steer = true;
}

function toTitle() {
  G.phase = 'title';
  G.mission = 'gates';
  G.gateIndex = 2;
  G.dayT = 0.74;
  input.mouse.steer = false;
}

// Title attract flight: a lazy banked circuit over the gorge.
function attract(dt) {
  const p = G.plane;
  const a = G.time * 0.055;
  const cx = canyonCentre(1750), cz = 1750;
  p.x = cx + Math.cos(a) * 780;
  p.z = cz + Math.sin(a) * 780;
  p.y = 455 + Math.sin(G.time * 0.21) * 42;
  p.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
  p.roll = -0.42;
  p.pitch = Math.sin(G.time * 0.21 + 0.6) * 0.05;
  p.speed = 48; p.throttle = 0.74; p.gear = false; p.onGround = false;
  G.dayT = 0.7 + Math.sin(G.time * 0.02) * 0.08;
}

function handleAction(action) {
  sound.ensure();
  if (typeof action === 'object' && action.click) {
    const [fx, fy] = action.click;
    if (G.phase === 'title' && fy > 452 / 720 && fy < 620 / 720) {
      const i = Math.floor((fx * 1280 - 86) / 282);
      if (i >= 0 && i < 4 && fx * 1280 < 86 + i * 282 + 262) { sound.click(); startMission(MISSIONS[i].id); }
    } else if (G.phase === 'results') startMission(G.mission);
    return;
  }
  const k = action;
  if (k === 'm') { sound.muted = !sound.muted; return; }
  if (G.phase === 'title') {
    const m = MISSIONS.find((mm) => mm.key === k);
    if (m) startMission(m.id);
    else if (k === 'enter') startMission('gates');
    else if (k === 'h') { G.phase = 'help'; G.helpFrom = 'title'; }
    return;
  }
  if (G.phase === 'help') {
    if (k === 'h' || k === 'escape' || k === 'enter') G.phase = G.helpFrom || 'fly';
    return;
  }
  if (G.phase === 'pause') {
    if (k === 'p' || k === 'escape') G.phase = 'fly';
    else if (k === 'r') startMission(G.mission);
    else if (k === 'q') toTitle();
    return;
  }
  if (G.phase === 'results') {
    if (k === 'enter' || k === 'r') startMission(G.mission);
    else if (k === 'q' || k === 'escape') toTitle();
    return;
  }
  // Flying.
  if (k === 'p' || k === 'escape') G.phase = 'pause';
  else if (k === 'h') { G.phase = 'help'; G.helpFrom = 'fly'; }
  else if (k === 'c') { G.camera = CAMERAS[(CAMERAS.indexOf(G.camera) + 1) % CAMERAS.length]; G.snapCamera = true; sound.click(); }
  else if (k === 'g' && !G.plane.onGround) { G.plane.gear = !G.plane.gear; popup(G, G.plane.gear ? 'GEAR DOWN' : 'GEAR UP', '#7ae0d4'); sound.click(); }
  else if (k === 'f') { G.plane.flaps = (G.plane.flaps + 1) % 3; popup(G, `FLAPS ${G.plane.flaps}`, '#7ae0d4'); sound.click(); }
  else if (k === ' ') dropCargo(G, sound);
  else if (k === 'r') startMission(G.mission);
  else if (k === 'q') toTitle();
}

// Staged screenshot scenes: real game state, frozen mid-action for the camera.
function stageShot(name) {
  G.frozen = true;
  G.time = 14.6;
  startMission('gates');
  G.phase = 'fly';
  let p = G.plane;
  if (name === 'cover') {
    G.dayT = 0.79; G.gateIndex = 2; G.gatesHit = 2; G.score = 3420; G.combo = 3; G.missionTime = 74;
    const gate = GATES[2];
    Object.assign(p, { x: gate.x - 330, y: gate.y + 30, z: gate.z - 560, heading: 0.42, pitch: 0.04, roll: -0.44, speed: 54, throttle: 0.86, gear: false, onGround: false, vspeed: 2.2 });
    G.popups = [{ text: 'HOODOO SLALOM — GATE 3 OF 12', colour: '#ffd98a', big: false, life: 2.0 }];
  } else if (name === 'cockpit') {
    startMission('landing');
    p = G.plane;
    G.dayT = 0.85; G.missionTime = 38; G.score = 0;
    Object.assign(p, { x: 8, y: 82, z: -760, heading: -0.012, pitch: -0.055, roll: 0.05, speed: 36, throttle: 0.34, gear: true, flaps: 2, onGround: false, vspeed: -3.1 });
    G.camera = 'cockpit';
    G.popups = [];
  } else if (name === 'gates') {
    G.dayT = 0.66; G.gateIndex = 4; G.gatesHit = 4; G.score = 7860; G.combo = 5; G.missionTime = 132;
    const gate = GATES[4];
    Object.assign(p, { x: gate.x - 170, y: gate.y + 6, z: gate.z - 520, heading: 0.22, pitch: 0.07, roll: 0.38, speed: 58, throttle: 0.92, gear: false, onGround: false, vspeed: 4.6 });
    G.popups = [{ text: 'DEAD CENTRE +1710', colour: '#ffe9a8', big: true, life: 2.0 }];
    burst(G, gate.x, gate.y, gate.z - 300, 'rgba(255,196,64,A)', 40, 15);
    burst(G, gate.x, gate.y, gate.z - 300, 'rgba(122,224,212,A)', 22, 10);
    for (const pt of G.particles) pt.life = pt.maxLife;
  } else if (name === 'dusk') {
    startMission('landing');
    p = G.plane;
    G.dayT = 0.975; G.missionTime = 96; G.score = 1240;
    Object.assign(p, { x: 210, y: 230, z: -1500, heading: -0.06, pitch: -0.02, roll: 0.3, speed: 41, throttle: 0.46, gear: true, flaps: 1, onGround: false, vspeed: -2.4 });
    G.popups = [{ text: 'GEAR DOWN — THREE GREENS', colour: '#7ae0d4', big: false, life: 2.0 }];
  }
  G.snapCamera = true;
  G.target = currentTarget(G);
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot); else toTitle();

let last = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const frameDt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  for (const action of input.drain()) handleAction(action);
  // Title card hover.
  if (G.phase === 'title') {
    const mx = input.mouse.x * 1280, my = input.mouse.y * 720;
    G.hoverCard = -1;
    if (my > 452 && my < 620) {
      const i = Math.floor((mx - 86) / 282);
      if (i >= 0 && i < 4 && mx < 86 + i * 282 + 262) G.hoverCard = i;
    }
  }
  if (!G.frozen && G.phase !== 'pause' && G.phase !== 'help') {
    accumulator += frameDt;
    const step = 1 / 60;
    while (accumulator >= step) {
      accumulator -= step;
      G.time += step;
      if (G.phase === 'title') attract(step);
      else if (G.phase === 'fly') {
        G.missionTime += step;
        G.dayT = Math.min(0.985, G.dayT + step * 0.0011);
        G.inputAxes = input.axes();
        stepPlane(G.plane, G.inputAxes, step, G.time);
        updateMissions(G, step, sound);
      } else if (G.phase === 'results') {
        G.inputAxes = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
        if (G.plane.speed > 0) stepPlane(G.plane, G.inputAxes, step, G.time);
      }
      updateParticles(G, step);
    }
  }
  G.target = G.phase === 'fly' ? currentTarget(G) : null;
  if (G.frozen) G.target = currentTarget(G);
  renderer.draw(G);
  G.snapCamera = false;
  drawHud(ctx, G, renderer);
  if (G.phase === 'title') drawTitle(ctx, G);
  if (G.phase === 'help') drawHelp(ctx);
  if (G.phase === 'pause') drawPause(ctx);
  if (G.phase === 'results') drawResults(ctx, G);
  sound.update(G.phase === 'fly' ? G.plane.throttle : 0, G.plane.speed, G.plane.stalled && G.phase === 'fly');
}
requestAnimationFrame(frame);
