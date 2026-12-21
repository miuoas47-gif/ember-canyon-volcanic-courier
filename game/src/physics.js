// Flight model: lift curve with a real stall break, coordinated turns, energy
// trading between speed and height, gear/flap drag, canyon thermals and gusts.
import { terrainHeight, lavaProximity, clamp } from './world.js';

export function freshPlane() {
  return {
    x: 0, y: 2.2, z: -430, heading: 0, pitch: 0, roll: 0,
    speed: 0, vspeed: 0, throttle: 0, gear: true, flaps: 0,
    fuel: 100, damage: 0, onGround: true, stalled: false,
    aoa: 0, gLoad: 1, thermal: 0, touchdown: null,
  };
}

const STALL = 24; // m/s, clean; flaps lower it

export function stepPlane(p, input, dt, time) {
  const stallSpeed = STALL - p.flaps * 3.2;
  // Controls: pitch/roll ease toward stick, throttle spools.
  p.throttle = clamp(p.throttle + input.throttle * dt * 0.55, 0, 1);
  const authority = clamp(p.speed / 34, 0.12, 1);
  const targetRoll = input.roll * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  p.pitch = clamp(p.pitch + input.pitch * dt * 0.62 * authority, -0.62, 0.58);
  if (!input.pitch) p.pitch += (0 - p.pitch) * dt * 0.25;
  p.heading += Math.tan(p.roll) * 9.81 / Math.max(16, p.speed) * dt + input.yaw * dt * 0.16 * authority;

  // Angle of attack from pitch versus flight path; lift collapses past the break.
  const pathAngle = Math.asin(clamp(p.vspeed / Math.max(8, p.speed), -1, 1));
  p.aoa = p.pitch - pathAngle;
  p.stalled = !p.onGround && p.speed < stallSpeed && p.aoa > 0.1;
  const liftCurve = p.stalled ? 0.35 : clamp((p.speed / stallSpeed) ** 2, 0, 1.6);
  p.gLoad = 1 / Math.max(0.35, Math.cos(p.roll)) * liftCurve;

  // Energy: thrust - drag - gravity along the flight path.
  const drag = 0.00042 * p.speed * p.speed + (p.gear ? 0.55 : 0) + p.flaps * 0.5 + Math.abs(p.roll) * 0.35;
  const thrust = p.throttle * 7.4 * (p.fuel > 0 ? 1 : 0);
  p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * 9.81 * 0.82) * dt, 0, 92);
  p.fuel = Math.max(0, p.fuel - p.throttle * dt * 0.16);

  // Lava thermals: rising air over the river and crater, strongest low down.
  const lava = lavaProximity(p.x, p.z);
  const agl = p.y - terrainHeight(p.x, p.z);
  p.thermal = lava * clamp(1 - agl / 620, 0, 1) * 7.5;
  const gust = Math.sin(time * 1.7 + p.z * 0.004) * Math.sin(time * 0.63) * 1.1;

  if (p.onGround) {
    p.vspeed = 0;
    p.pitch = clamp(p.pitch, -0.02, 0.3);
    if (p.speed > stallSpeed * 1.12 && p.pitch > 0.07) { p.onGround = false; p.vspeed = 2.5; }
  } else {
    const sink = p.stalled ? -9.5 : (p.speed - stallSpeed) * 0.16 - 1.4;
    const targetVs = Math.sin(p.pitch) * p.speed * 0.86 + sink * 0.32 + p.thermal + gust;
    p.vspeed += (targetVs - p.vspeed) * Math.min(1, dt * 1.9);
    if (p.stalled) p.pitch = Math.max(-0.4, p.pitch - dt * 0.5); // nose drops
  }

  p.x += Math.sin(p.heading) * p.speed * Math.cos(p.pitch) * dt;
  p.z += Math.cos(p.heading) * p.speed * Math.cos(p.pitch) * dt;
  p.y += p.vspeed * dt;
  p.y = Math.min(p.y, 1500);

  // Ground contact: graded touchdown or a bent airframe.
  const ground = terrainHeight(p.x, p.z);
  const onStrip = Math.abs(p.x) < 40 && p.z > -580 && p.z < 790;
  if (p.y <= ground + 2.2) {
    const sinkRate = -p.vspeed;
    if (!p.onGround) {
      p.touchdown = { sinkRate, speed: p.speed, roll: Math.abs(p.roll), onStrip, gear: p.gear, at: time };
      if (sinkRate > 6.5 || Math.abs(p.roll) > 0.55 || (!p.gear && p.speed > 30)) p.damage += 34;
      else if (sinkRate > 4) p.damage += 12;
      else if (!p.gear) p.damage += 8;
    }
    p.y = ground + 2.2;
    p.onGround = true;
    p.vspeed = 0;
    p.roll *= Math.max(0, 1 - dt * 4);
    if (p.throttle < 0.05) p.speed = Math.max(0, p.speed - dt * 7);
    if (!onStrip && p.speed > 26) p.damage += dt * 5; // rough desert rollout
  } else if (p.y > ground + 6) {
    p.onGround = false;
  }
  return p;
}

export function gradeLanding(td) {
  if (!td) return null;
  if (!td.gear) return { grade: 'BELLY LANDING', score: 150, note: 'The prop is shorter now. The canyon keeps the difference.' };
  if (!td.onStrip) return { grade: 'DESERT ARRIVAL', score: 350, note: 'Down safe in the scrub. The walk home has views.' };
  if (td.sinkRate < 1.1 && td.roll < 0.06) return { grade: 'GREASED IT', score: 2400, note: 'Barely a chirp from the tyres. The tower applauds.' };
  if (td.sinkRate < 2.2) return { grade: 'SMOOTH', score: 1750, note: 'A tidy arrival on the centreline.' };
  if (td.sinkRate < 4) return { grade: 'FIRM', score: 1050, note: 'Arrived, emphatically. Passengers forgive you.' };
  return { grade: 'HEAVY', score: 450, note: 'The gear legs file a formal complaint.' };
}
