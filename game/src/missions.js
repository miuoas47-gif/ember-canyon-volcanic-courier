// Mission rules: gate scoring with centre-bonus and combo, cargo drop physics
// with wind drift, landing grading, and the particle/popups juice layer.
import { GATES, DROP_ZONES, terrainHeight, clamp } from './world.js';
import { gradeLanding } from './physics.js';

export function popup(G, text, colour = '#ffd98a', big = false) {
  G.popups.push({ text, colour, big, life: 2.2 });
  if (G.popups.length > 3) G.popups.shift();
}

export function burst(G, x, y, z, colour, count = 26, speed = 16) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 1.6;
    G.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * speed * (0.4 + Math.random()),
      vy: Math.sin(e) * speed + 5,
      vz: Math.sin(a) * Math.cos(e) * speed * (0.4 + Math.random()),
      life: 1.1 + Math.random() * 0.7, maxLife: 1.8,
      size: 1.6 + Math.random() * 2.4, colour,
    });
  }
}

export function updateParticles(G, dt) {
  for (const pt of G.particles) {
    pt.life -= dt;
    pt.vy -= 9 * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
  }
  G.particles = G.particles.filter((pt) => pt.life > 0);
  for (const pop of G.popups) pop.life -= dt;
  G.popups = G.popups.filter((pop) => pop.life > 0);
  // Wingtip vapour in hard turns, dust on rough ground rolls.
  const p = G.plane;
  if (G.phase === 'fly' && !p.onGround && Math.abs(p.roll) > 0.62 && p.speed > 34 && Math.random() < 0.75) {
    for (const side of [-1, 1]) {
      const rx = Math.cos(p.heading) * side * 13, rz = -Math.sin(p.heading) * side * 13;
      G.particles.push({ x: p.x + rx, y: p.y, z: p.z + rz, vx: 0, vy: -0.6, vz: 0,
        life: 0.85, maxLife: 0.85, size: 1.5, colour: 'rgba(255,250,240,A)' });
    }
  }
  if (G.phase === 'fly' && p.onGround && p.speed > 14 && Math.random() < 0.8) {
    G.particles.push({ x: p.x + (Math.random() - 0.5) * 8, y: p.y - 1.6, z: p.z + (Math.random() - 0.5) * 8,
      vx: -Math.sin(p.heading) * 6, vy: 2.4, vz: -Math.cos(p.heading) * 6,
      life: 1.0, maxLife: 1.0, size: 2.6, colour: 'rgba(216,172,116,A)' });
  }
}

export function currentTarget(G) {
  if (G.mission === 'gates' && G.gateIndex < GATES.length) return GATES[G.gateIndex];
  if (G.mission === 'cargo' && G.dropIndex < DROP_ZONES.length) {
    const z = DROP_ZONES[G.dropIndex];
    return { x: z.x, y: z.y + 30, z: z.z };
  }
  if (G.mission === 'landing' || (G.mission !== 'free' && objectivesDone(G)))
    return { x: 0, y: 26, z: 60 };
  return null;
}
export function objectivesDone(G) {
  return (G.mission === 'gates' && G.gateIndex >= GATES.length) ||
    (G.mission === 'cargo' && G.dropIndex >= DROP_ZONES.length);
}

export function updateMissions(G, dt, sound) {
  const p = G.plane;
  if (G.mission === 'gates' && G.gateIndex < GATES.length && !p.onGround) {
    const gate = GATES[G.gateIndex];
    const dist = Math.hypot(p.x - gate.x, p.y - gate.y, p.z - gate.z);
    if (dist < gate.r * 0.92) {
      const centre = clamp(1 - dist / gate.r, 0, 1);
      G.combo = Math.min(8, G.combo + 1);
      const points = Math.round((500 + centre * 900) * (1 + (G.combo - 1) * 0.25));
      G.score += points;
      G.gatesHit++;
      popup(G, centre > 0.72 ? `DEAD CENTRE +${points}` : `${gate.name} +${points}`,
        centre > 0.72 ? '#ffe9a8' : '#ffd98a', centre > 0.72);
      burst(G, gate.x, gate.y, gate.z, 'rgba(255,196,64,A)', 34, 20);
      burst(G, gate.x, gate.y, gate.z, 'rgba(122,224,212,A)', 18, 13);
      sound.gate(G.combo);
      G.gateIndex++;
      if (G.gateIndex >= GATES.length) popup(G, 'COURSE COMPLETE — LAND AT SAN BRASA', '#7ae0d4', true);
    } else if (dist > 1500) {
      G.combo = Math.max(1, G.combo); // combo survives the transit; time is the pressure
    }
  }

  // Cargo crates fall under canopy, drifting with the canyon wind.
  for (const crate of G.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 22 * dt, -6.2);
    const windX = 3.4 + Math.sin(G.time * 0.4) * 1.6;
    crate.vx += (windX - crate.vx) * dt * 0.55;
    crate.vz += (1.2 - crate.vz) * dt * 0.55;
    crate.x += crate.vx * dt; crate.y += crate.vy * dt; crate.z += crate.vz * dt;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 1.2) {
      crate.y = ground + 1.2;
      crate.landed = true;
      if (G.mission === 'cargo' && G.dropIndex < DROP_ZONES.length) {
        const zone = DROP_ZONES[G.dropIndex];
        const dist = Math.hypot(crate.x - zone.x, crate.z - zone.z);
        if (dist <= zone.r) {
          const bullseye = dist <= zone.r * 0.38;
          const points = bullseye ? 1600 : Math.round(1100 - dist * 5);
          G.score += points;
          G.dropsHit++;
          popup(G, bullseye ? `BULLSEYE AT ${zone.name.toUpperCase()} +${points}` : `DELIVERED +${points}`,
            bullseye ? '#ffe9a8' : '#ffd98a', bullseye);
          burst(G, crate.x, crate.y + 6, crate.z, 'rgba(255,196,64,A)', 30, 15);
          sound.thump(true);
          G.dropIndex++;
          G.cargoReady = true;
          if (G.dropIndex >= DROP_ZONES.length) popup(G, 'ALL DELIVERED — LAND AT SAN BRASA', '#7ae0d4', true);
        } else {
          popup(G, `MISSED ${zone.name.toUpperCase()} BY ${Math.round(dist - zone.r)} m — TRY AGAIN`, '#ff9a7a');
          sound.thump(false);
          G.cargoReady = true;
          G.combo = 1;
        }
      }
    }
  }

  // Finish: objectives done (or landing mission) and stopped on the ground.
  const landed = p.onGround && p.speed < 2.5 && G.missionTime > 6;
  if (landed && G.phase === 'fly') {
    if (G.mission === 'landing' || objectivesDone(G)) finishMission(G, sound);
    else if (G.mission !== 'free' && p.touchdown && !G.landedOnce) {
      G.landedOnce = true;
      popup(G, 'TOUCHDOWN — OBJECTIVES REMAIN, TAKE OFF AGAIN', '#7ae0d4');
    }
  }
  if (p.damage >= 100 && G.phase === 'fly') {
    G.resultTitle = 'AIRFRAME RETIRED';
    G.resultLines = ['The canyon wins this round. The courier walks home under a huge sky.'];
    G.stars = 0;
    G.phase = 'results';
    sound.thump(false);
  }
}

export function dropCargo(G, sound) {
  if (G.mission !== 'cargo' || !G.cargoReady || G.plane.onGround) return;
  const p = G.plane;
  G.crates.push({
    x: p.x, y: p.y - 3, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.82,
    vy: p.vspeed - 1,
    vz: Math.cos(p.heading) * p.speed * 0.82,
    landed: false,
  });
  G.cargoReady = false;
  popup(G, 'CARGO AWAY', '#7ae0d4');
  sound.drop();
}

function finishMission(G, sound) {
  const p = G.plane;
  const grade = gradeLanding(p.touchdown);
  if (grade) {
    G.score += grade.score;
    G.landingGrade = grade;
  }
  const timeBonus = Math.max(0, Math.round(1500 - G.missionTime * 2.2));
  if (G.mission !== 'landing') G.score += timeBonus;
  const hullBonus = Math.round(Math.max(0, 100 - p.damage) * 6);
  G.score += hullBonus;
  const par = { gates: 15000, cargo: 8000, landing: 2400, free: 1 }[G.mission];
  G.stars = G.score >= par ? 3 : G.score >= par * 0.62 ? 2 : G.score >= par * 0.34 ? 1 : 0;
  G.resultTitle = { gates: 'CANYON CONQUERED', cargo: 'EVERY OUTPOST FED', landing: 'HOME BEFORE DARK', free: 'FREE FLIGHT' }[G.mission];
  G.resultLines = [];
  if (G.mission === 'gates') G.resultLines.push(`${G.gatesHit} of ${GATES.length} gates threaded`);
  if (G.mission === 'cargo') G.resultLines.push(`${G.dropsHit} of ${DROP_ZONES.length} deliveries in the rings`);
  if (grade) G.resultLines.push(`Landing: ${grade.grade} (+${grade.score}) — ${grade.note}`);
  if (G.mission !== 'landing') G.resultLines.push(`Time bonus +${timeBonus} · hull bonus +${hullBonus}`);
  const mins = Math.floor(G.missionTime / 60), secs = Math.floor(G.missionTime % 60);
  G.resultLines.push(`Flight time ${mins}:${String(secs).padStart(2, '0')} · hull ${Math.max(0, Math.round(100 - p.damage))}%`);
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem('ember-canyon-best-' + G.mission, String(G.best)); } catch { /* offline/private mode */ }
    G.resultLines.push('New personal best for this mission.');
  }
  G.phase = 'results';
  sound.fanfare();
}
