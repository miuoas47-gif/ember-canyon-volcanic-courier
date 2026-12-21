// Software-3D renderer: projected heightfield terrain with strata shading,
// landmark props, glowing lava, gates, balloons and a detailed courier plane.
// No libraries, no images — every pixel is drawn from the world model.
import { terrainHeight, canyonCentre, lavaProximity, noise, clamp, lerp, PROPS, BALLOONS, CLOUDS, GATES, DROP_ZONES, WORLD } from './world.js';

const W = 1280, H = 720;
function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function css(c, a = 1) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }

// Sky palettes across the flying day: dawn, noon, golden hour, ember dusk.
const SKIES = [
  { t: 0.0, top: [58, 74, 138], mid: [232, 150, 110], hor: [255, 205, 150], sun: [255, 190, 120], fog: [238, 178, 138], amb: 0.72 },
  { t: 0.42, top: [52, 126, 196], mid: [140, 196, 232], hor: [224, 238, 240], sun: [255, 248, 220], fog: [205, 226, 232], amb: 1.0 },
  { t: 0.78, top: [70, 84, 160], mid: [238, 140, 92], hor: [255, 190, 110], sun: [255, 170, 80], fog: [240, 178, 128], amb: 0.82 },
  { t: 1.0, top: [18, 20, 58], mid: [96, 52, 96], hor: [232, 110, 76], sun: [255, 120, 70], fog: [128, 84, 96], amb: 0.5 },
];
export function skyAt(t) {
  for (let i = 1; i < SKIES.length; i++) {
    if (t <= SKIES[i].t) {
      const a = SKIES[i - 1], b = SKIES[i], k = (t - a.t) / (b.t - a.t);
      const out = { t };
      for (const key of ['top', 'mid', 'hor', 'sun', 'fog']) out[key] = mix(a[key], b[key], k);
      out.amb = lerp(a.amb, b.amb, k);
      return out;
    }
  }
  return SKIES[SKIES.length - 1];
}

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 100, z: -600, yaw: 0, pitch: 0, roll: 0 };
    this.focal = H * 1.02;
  }

  placeCamera(G) {
    const p = G.plane, c = this.cam;
    if (G.camera === 'cockpit') {
      c.x = p.x; c.y = p.y + 1.6; c.z = p.z;
      c.yaw = p.heading; c.pitch = p.pitch * 0.92; c.roll = p.roll * 0.92;
    } else if (G.camera === 'wing') {
      const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
      c.x = p.x + rx * 7.5; c.y = p.y + 1.4; c.z = p.z + rz * 7.5;
      c.yaw = p.heading + 0.32; c.pitch = p.pitch * 0.8 - 0.04; c.roll = p.roll * 0.85;
    } else if (G.camera === 'tower') {
      c.x = 150; c.y = 95; c.z = -60;
      const dx = p.x - c.x, dz = p.z - c.z;
      c.yaw = Math.atan2(dx, dz);
      c.pitch = Math.atan2(p.y - c.y, Math.hypot(dx, dz)) * 0.9;
      c.roll = 0;
    } else { // chase
      const back = 30 + p.speed * 0.16;
      const tx = p.x - Math.sin(p.heading) * back;
      const tz = p.z - Math.cos(p.heading) * back;
      const ty = p.y + 8.5 - p.pitch * 16;
      if (!this.chaseInit || G.snapCamera) { c.x = tx; c.y = ty; c.z = tz; this.chaseInit = true; }
      else { const k = 0.16; c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; c.z += (tz - c.z) * k; }
      c.y = Math.max(c.y, terrainHeight(c.x, c.z) + 4);
      c.yaw = p.heading; c.pitch = p.pitch * 0.55 - 0.045; c.roll = p.roll * 0.55;
    }
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    this.fwd = [sy * cp, sp, cy * cp];
    let right = [cy, 0, -sy];
    let up = [this.fwd[1] * right[2] - this.fwd[2] * right[1],
              this.fwd[2] * right[0] - this.fwd[0] * right[2],
              this.fwd[0] * right[1] - this.fwd[1] * right[0]];
    const cr = Math.cos(c.roll), sr = Math.sin(c.roll);
    this.right = right.map((v, i) => v * cr - up[i] * sr);
    this.up = right.map((v, i) => v * sr + up[i] * cr);
  }

  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cz = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
    const cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    const cyy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
    if (cz < 2) return { x: W / 2 + (cx < 0 ? -1 : 1) * W, y: H / 2 - cyy * 4, depth: cz, behind: true };
    return { x: W / 2 + (cx / cz) * this.focal, y: H / 2 - (cyy / cz) * this.focal, depth: cz, behind: false, scale: this.focal / cz };
  }

  poly(pts, fill) {
    const ctx = this.ctx;
    ctx.beginPath();
    pts.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }

  draw(G) {
    const ctx = this.ctx;
    const sky = skyAt(G.dayT);
    this.sky = sky;
    this.placeCamera(G);
    this.drawSky(G, sky);
    this.drawTerrain(G, sky, 460, 13, 3050); // far ring only, outside the fine field
    this.drawTerrain(G, sky, 118, 27);   // detailed near field
    this.drawLava(G, sky);
    this.drawStrip(G, sky);
    this.drawProps(G, sky);
    this.drawGates(G, sky);
    this.drawDropZones(G, sky);
    this.drawCrates(G);
    this.drawClouds(G, sky);
    this.drawPlume(G, sky);
    this.drawParticles(G);
    if (G.camera === 'chase' || G.camera === 'tower') this.drawPlane(G, sky);
    if (G.camera === 'wing') this.drawWingView(G, sky);
    if (G.camera === 'cockpit') this.drawCockpit(G, sky);
    // Warm grade + speed streaks sell velocity.
    if (G.plane.speed > 52 && G.phase === 'fly') {
      ctx.strokeStyle = 'rgba(255,240,220,0.16)'; ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + G.time * 0.7;
        const r0 = 330 + ((i * 67 + G.time * 900) % 260);
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.56);
        ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 46), H / 2 + Math.sin(a) * (r0 + 46) * 0.56);
        ctx.stroke();
      }
    }
  }

  drawSky(G, sky) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, css(sky.top)); g.addColorStop(0.52, css(sky.mid)); g.addColorStop(0.74, css(sky.hor));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Sun disc + halo, low in the west as the day burns down.
    const sunAz = lerp(-0.9, -2.35, G.dayT), sunEl = lerp(0.5, 0.035, Math.pow(G.dayT, 1.25));
    const sx = W / 2 + Math.tan(sunAz - this.cam.yaw) * this.focal * 0.72;
    const sy = H / 2 - Math.tan(sunEl - this.cam.pitch) * this.focal;
    if (sx > -260 && sx < W + 260) {
      const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 300);
      halo.addColorStop(0, css(sky.sun, 0.95)); halo.addColorStop(0.16, css(sky.sun, 0.5)); halo.addColorStop(1, css(sky.sun, 0));
      ctx.fillStyle = halo; ctx.fillRect(sx - 300, sy - 300, 600, 600);
      ctx.fillStyle = css(mix(sky.sun, [255, 255, 255], 0.55));
      ctx.beginPath(); ctx.arc(sx, sy, 23, 0, Math.PI * 2); ctx.fill();
    }
    // Early stars at dusk.
    if (G.dayT > 0.72) {
      ctx.fillStyle = `rgba(255,255,255,${(G.dayT - 0.72) * 2.4})`;
      for (let i = 0; i < 130; i++) {
        const x = ((i * 397.3) % W), y = ((i * 173.7) % (H * 0.46));
        ctx.fillRect(x, y, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
      }
    }
    this.sunDir = [Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl) + 0.35, Math.cos(sunAz) * Math.cos(sunEl)];
  }

  terrainColour(x, z, h, slope, sky, G) {
    // Sedimentary strata: bands of sand, rust, maroon and basalt by elevation.
    const phase = 0.5 + 0.5 * Math.sin((h + noise(x * 0.0012, z * 0.0012) * 34) * 0.055);
    const strata = mix([206, 138, 88], [150, 84, 64], phase);
    let c = mix([230, 184, 120], strata, clamp((h + 30) / 300, 0, 0.92));
    if (h > 330) c = mix(c, [74, 58, 62], clamp((h - 330) / 320, 0, 1));       // basalt cap
    if (h > 560) c = mix(c, [240, 238, 244], clamp((h - 560) / 160, 0, 1) * 0.75); // ash/snow dusting
    const scrub = noise(x * 0.0016 + 40, z * 0.0016);
    if (h < 130 && scrub > 0.62) c = mix(c, [104, 122, 70], (scrub - 0.62) * 1.5);
    const lava = lavaProximity(x, z);
    if (lava > 0.45) {
      const pulse = 0.82 + 0.18 * Math.sin(G.time * 2.4 + x * 0.02 + z * 0.015);
      c = mix(c, [255 * pulse, 96 * pulse, 26], clamp((lava - 0.45) * 1.8, 0, 0.95));
    }
    const shade = clamp(0.62 + slope * 0.75, 0.42, 1.22) * sky.amb;
    return [c[0] * shade, c[1] * shade, c[2] * shade];
  }

  drawTerrain(G, sky, step, radius, innerSkip = 0) {
    const ctx = this.ctx;
    const cx = Math.round(this.cam.x / step) * step;
    const cz = Math.round(this.cam.z / step) * step;
    const n = radius * 2 + 1;
    const verts = new Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx + (i - radius) * step, z = cz + (j - radius) * step;
      const y = terrainHeight(x, z);
      verts[j * n + i] = { x, y, z, p: this.project(x, y, z) };
    }
    const quads = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = verts[j * n + i], b = verts[j * n + i + 1], c = verts[(j + 1) * n + i + 1], d = verts[(j + 1) * n + i];
      const depth = (a.p.depth + b.p.depth + c.p.depth + d.p.depth) / 4;
      if (depth < 4) continue;
      if (innerSkip && Math.max(Math.abs((a.x + c.x) / 2 - this.cam.x), Math.abs((a.z + c.z) / 2 - this.cam.z)) < innerSkip) continue;
      if (a.p.behind && b.p.behind && c.p.behind && d.p.behind) continue;
      quads.push({ a, b, c, d, depth });
    }
    quads.sort((p, q) => q.depth - p.depth);
    for (const q of quads) {
      const mx = (q.a.x + q.c.x) / 2, mz = (q.a.z + q.c.z) / 2, mh = (q.a.y + q.b.y + q.c.y + q.d.y) / 4;
      // Face normal for sun shading.
      const ux = q.b.x - q.a.x, uy = q.b.y - q.a.y, uz = q.b.z - q.a.z;
      const vx = q.d.x - q.a.x, vy = q.d.y - q.a.y, vz = q.d.z - q.a.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const slope = nx * this.sunDir[0] + ny * this.sunDir[1] + nz * this.sunDir[2];
      let col = this.terrainColour(mx, mz, mh, slope, sky, G);
      const fogK = clamp((q.depth - 1400) / 5200, 0, 0.88);
      col = mix(col, sky.fog, fogK);
      ctx.beginPath();
      ctx.moveTo(q.a.p.x, q.a.p.y); ctx.lineTo(q.b.p.x, q.b.p.y);
      ctx.lineTo(q.c.p.x, q.c.p.y); ctx.lineTo(q.d.p.x, q.d.p.y);
      ctx.closePath();
      ctx.fillStyle = css(col); ctx.fill();
      ctx.strokeStyle = css(col, 0.55); ctx.lineWidth = 1; ctx.stroke();
    }
  }

  drawLava(G, sky) {
    const ctx = this.ctx;
    // Glowing river ribbon down the gorge, plus the crater lake.
    for (let z = Math.floor((this.cam.z - 3400) / 160) * 160; z < this.cam.z + 3800; z += 160) {
      const seg = [];
      for (const zz of [z, z + 160]) {
        const cx = canyonCentre(zz);
        seg.push([cx - 23, zz], [cx + 23, zz]);
      }
      const pts = [seg[0], seg[1], seg[3], seg[2]].map(([x, zz]) => this.project(x, terrainHeight(x, zz) + 3, zz));
      if (pts.some((p) => p.behind)) continue;
      const pulse = 0.8 + 0.2 * Math.sin(G.time * 3 + z * 0.01);
      this.poly(pts, `rgba(255,${(110 * pulse) | 0},30,0.9)`);
      const core = [seg[0], seg[1], seg[3], seg[2]].map(([x, zz]) => {
        const cx = canyonCentre(zz);
        return this.project(cx + (x - cx) * 0.42, terrainHeight(cx, zz) + 4, zz);
      });
      this.poly(core, `rgba(255,${(205 * pulse) | 0},90,0.95)`);
    }
    const crater = this.project(WORLD.volcano.x, terrainHeight(WORLD.volcano.x, WORLD.volcano.z) + 6, WORLD.volcano.z);
    if (!crater.behind && crater.depth < 7000) {
      const r = 190 * crater.scale;
      const g = ctx.createRadialGradient(crater.x, crater.y, 2, crater.x, crater.y, r);
      g.addColorStop(0, 'rgba(255,220,120,0.95)'); g.addColorStop(0.6, 'rgba(255,110,30,0.9)'); g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(crater.x, crater.y, r, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawStrip(G, sky) {
    const ctx = this.ctx;
    const { x, z0, z1, width } = WORLD.strip;
    const corners = [[x - width / 2, z0], [x + width / 2, z0], [x + width / 2, z1], [x - width / 2, z1]]
      .map(([px, pz]) => this.project(px, 0.6, pz));
    if (!corners.every((p) => p.behind)) this.poly(corners, css(mix([52, 50, 56], sky.fog, 0.12)));
    // Centreline dashes, threshold bars, touchdown zone.
    ctx.fillStyle = 'rgba(245,242,230,0.92)';
    for (let z = z0 + 90; z < z1 - 60; z += 90) {
      const pts = [[-2.2, z], [2.2, z], [2.2, z + 42], [-2.2, z + 42]].map(([px, pz]) => this.project(px, 1, pz));
      if (!pts.some((p) => p.behind)) this.poly(pts, 'rgba(245,242,230,0.9)');
    }
    for (const zz of [z0 + 26, z1 - 26]) for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const pts = [[i * 6 - 1.6, zz - 22], [i * 6 + 1.6, zz - 22], [i * 6 + 1.6, zz + 22], [i * 6 - 1.6, zz + 22]]
        .map(([px, pz]) => this.project(px, 1, pz));
      if (!pts.some((p) => p.behind)) this.poly(pts, 'rgba(245,242,230,0.95)');
    }
    // Edge lights that wake up as dusk falls, plus a windsock and hangar.
    const glow = clamp((G.dayT - 0.45) * 1.8, 0.15, 1);
    for (let z = z0; z <= z1; z += 110) for (const sx of [-width / 2 - 4, width / 2 + 4]) {
      const p = this.project(sx, 2, z);
      if (p.behind) continue;
      const r = clamp(3.2 * p.scale, 1, 7);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
      g.addColorStop(0, `rgba(255,214,130,${glow})`); g.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
    }
    this.box(-120, 0, -180, 90, 26, 70, 0.2, [150, 92, 66], sky);
    this.box(130, 0, 240, 60, 18, 46, -0.15, [176, 128, 88], sky);
    const sockBase = this.project(58, 0, -320), sockTop = this.project(58, 17, -320);
    if (!sockBase.behind) {
      ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = Math.max(1.5, 1.1 * sockBase.scale);
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const flutter = Math.sin(G.time * 6) * 0.16;
      const tip = this.project(58 + Math.cos(flutter) * 13, 16.2 + Math.sin(G.time * 7) * 0.7, -320 + Math.sin(flutter) * 13);
      ctx.strokeStyle = '#ff7a2e'; ctx.lineWidth = Math.max(2.5, 2.6 * sockBase.scale);
      ctx.beginPath(); ctx.moveTo(sockTop.x, sockTop.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
  }

  box(x, y, z, w, h, d, rot, colour, sky) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const corner = (lx, ly, lz) => this.project(x + lx * cs - lz * sn, y + ly, z + lx * sn + lz * cs);
    const faces = [
      { pts: [[-w / 2, h, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2]], shade: 1.12 },
      { pts: [[-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2]], shade: 0.86 },
      { pts: [[w / 2, 0, -d / 2], [w / 2, 0, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2]], shade: 0.66 },
      { pts: [[-w / 2, 0, -d / 2], [-w / 2, 0, d / 2], [-w / 2, h, d / 2], [-w / 2, h, -d / 2]], shade: 0.74 },
    ];
    for (const f of faces) {
      const pts = f.pts.map(([lx, ly, lz]) => corner(lx, ly, lz));
      if (pts.some((p) => p.behind)) continue;
      const c = colour.map((v) => v * f.shade * sky.amb);
      this.poly(pts, css(c));
    }
    return corner;
  }

  drawProps(G, sky) {
    const ctx = this.ctx;
    const items = [];
    for (const pr of PROPS) {
      const dx = pr.x - this.cam.x, dz = pr.z - this.cam.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3600) continue;
      items.push({ pr, dist });
    }
    items.sort((a, b) => b.dist - a.dist);
    for (const { pr } of items) {
      const base = this.project(pr.x, pr.y, pr.z);
      if (base.behind || base.x < -160 || base.x > W + 160 || base.y < -200 || base.y > H + 160) continue;
      const s = base.scale;
      if (pr.kind === 'cactus') {
        const hgt = 11 * pr.s * s;
        ctx.strokeStyle = css(mix([46, 112, 62], sky.fog, clamp(base.depth / 6000, 0, 0.6)));
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(1.6, 2.4 * pr.s * s);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - hgt); ctx.stroke();
        ctx.lineWidth = Math.max(1.2, 1.7 * pr.s * s);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - hgt * 0.55); ctx.lineTo(base.x - hgt * 0.3, base.y - hgt * 0.55); ctx.lineTo(base.x - hgt * 0.3, base.y - hgt * 0.82);
        ctx.moveTo(base.x, base.y - hgt * 0.68); ctx.lineTo(base.x + hgt * 0.3, base.y - hgt * 0.68); ctx.lineTo(base.x + hgt * 0.3, base.y - hgt * 0.94);
        ctx.stroke();
      } else if (pr.kind === 'rock' || pr.kind === 'hoodoo') {
        const wdt = (pr.kind === 'hoodoo' ? 7 : 13) * pr.s * s, hgt = (pr.kind === 'hoodoo' ? 34 : 9) * pr.s * s;
        const col = mix([150, 92, 66], [196, 140, 96], pr.tone).map((v) => v * sky.amb);
        this.poly([
          { x: base.x - wdt, y: base.y }, { x: base.x - wdt * 0.45, y: base.y - hgt },
          { x: base.x + wdt * 0.35, y: base.y - hgt * 1.06 }, { x: base.x + wdt, y: base.y },
        ], css(col));
        if (pr.kind === 'hoodoo') this.poly([
          { x: base.x - wdt * 0.7, y: base.y - hgt * 1.02 }, { x: base.x + wdt * 0.62, y: base.y - hgt * 1.02 },
          { x: base.x + wdt * 0.45, y: base.y - hgt * 1.22 }, { x: base.x - wdt * 0.5, y: base.y - hgt * 1.22 },
        ], css(col.map((v) => v * 0.8)));
      } else if (pr.kind === 'shrub') {
        ctx.fillStyle = css(mix([96, 110, 62], sky.fog, 0.2).map((v) => v * sky.amb));
        ctx.beginPath(); ctx.ellipse(base.x, base.y - 2.4 * pr.s * s, 6 * pr.s * s, 3 * pr.s * s, 0, 0, Math.PI * 2); ctx.fill();
      } else if (pr.kind === 'adobe') {
        const tone = mix([196, 150, 108], [226, 188, 142], pr.tone);
        const corner = this.box(pr.x, pr.y, pr.z, pr.s, pr.hgt, pr.s * 0.85, pr.rot, tone, sky);
        // Lit windows after golden hour.
        if (G.dayT > 0.55 && base.depth < 2200) {
          ctx.fillStyle = `rgba(255,206,110,${clamp((G.dayT - 0.55) * 2.2, 0, 0.95)})`;
          for (let wy = 0.3; wy < 0.9; wy += 0.3) for (let wx = -0.3; wx <= 0.3; wx += 0.3) {
            if (noise(pr.x + wx * 10, pr.z + wy * 10) < 0.42) continue;
            const p = corner(wx * pr.s, wy * pr.hgt, pr.s * 0.43);
            if (!p.behind) ctx.fillRect(p.x - 1.6 * s, p.y - 2.2 * s, 3.2 * s, 4.4 * s);
          }
        }
      } else if (pr.kind === 'tower') {
        this.box(pr.x, pr.y, pr.z, 20, 62, 20, 0.1, [214, 178, 134], sky);
        this.box(pr.x, pr.y + 62, pr.z, 15, 20, 15, 0.1, [232, 200, 152], sky);
        const apex = this.project(pr.x, pr.y + 98, pr.z);
        const eaveL = this.project(pr.x - 12, pr.y + 82, pr.z), eaveR = this.project(pr.x + 12, pr.y + 82, pr.z);
        if (!apex.behind) this.poly([eaveL, eaveR, apex], css([150, 70, 52].map((v) => v * sky.amb)));
        const bell = this.project(pr.x, pr.y + 72, pr.z + 8);
        if (!bell.behind) { ctx.fillStyle = '#8a6a2e'; ctx.beginPath(); ctx.arc(bell.x, bell.y, Math.max(2, 3.4 * s), 0, Math.PI * 2); ctx.fill(); }
      } else if (pr.kind === 'watertower') {
        ctx.strokeStyle = css([96, 78, 70].map((v) => v * sky.amb));
        ctx.lineWidth = Math.max(1.4, 1.6 * s);
        for (const [ox, oz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
          const foot = this.project(pr.x + ox, pr.y, pr.z + oz);
          const top = this.project(pr.x + ox * 0.55, pr.y + 44, pr.z + oz * 0.55);
          if (!foot.behind && !top.behind) { ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(top.x, top.y); ctx.stroke(); }
        }
        this.box(pr.x, pr.y + 44, pr.z, 26, 20, 26, 0.4, [168, 116, 82], sky);
      } else if (pr.kind === 'windmill') {
        const top = this.project(pr.x, pr.y + 30, pr.z);
        ctx.strokeStyle = css([110, 100, 96].map((v) => v * sky.amb));
        ctx.lineWidth = Math.max(1.2, 1.3 * s);
        for (const ox of [-7, 7]) {
          const foot = this.project(pr.x + ox, pr.y, pr.z);
          if (!foot.behind && !top.behind) { ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(top.x, top.y); ctx.stroke(); }
        }
        if (!top.behind) {
          const R = 11 * s, spin = G.time * 2.6 + pr.rot;
          ctx.strokeStyle = 'rgba(230,226,216,0.9)';
          for (let i = 0; i < 8; i++) {
            const a = spin + (i / 8) * Math.PI * 2;
            ctx.beginPath(); ctx.moveTo(top.x, top.y);
            ctx.lineTo(top.x + Math.cos(a) * R, top.y + Math.sin(a) * R); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(top.x, top.y, R, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(230,226,216,0.35)'; ctx.stroke();
        }
      }
    }
    // Hot-air balloons drifting over the mesas.
    for (const b of BALLOONS) {
      const bx = b.x + Math.sin(G.time * b.drift) * 260;
      const by = b.y + Math.sin(G.time * 0.24 + b.hue) * 16;
      const p = this.project(bx, by, b.z);
      if (p.behind || p.depth > 6500) continue;
      const r = 34 * p.scale;
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = `hsl(${(b.hue + i * 26) % 360} 72% ${52 - Math.abs(i - 2.5) * 5}%)`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r * (1 - Math.abs(i - 2.5) * 0.16), r * 1.18, 0, Math.PI * (i / 6 - 0.5), Math.PI * ((i + 1) / 6 - 0.5));
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(60,40,30,0.8)'; ctx.lineWidth = Math.max(1, p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.4, p.y + r * 0.95); ctx.lineTo(p.x - r * 0.22, p.y + r * 1.5);
      ctx.moveTo(p.x + r * 0.4, p.y + r * 0.95); ctx.lineTo(p.x + r * 0.22, p.y + r * 1.5);
      ctx.stroke();
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(p.x - r * 0.26, p.y + r * 1.5, r * 0.52, r * 0.36);
    }
  }

  ringPoints(cx, cy, cz, r, heading) {
    // Ring plane faces the course direction so you fly through it.
    const rx = Math.cos(heading), rz = -Math.sin(heading);
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      pts.push(this.project(cx + rx * Math.cos(a) * r, cy + Math.sin(a) * r, cz + rz * Math.cos(a) * r));
    }
    return pts;
  }

  drawGates(G, sky) {
    if (G.mission !== 'gates' && G.phase !== 'title') return;
    const ctx = this.ctx;
    GATES.forEach((gate, i) => {
      const done = i < G.gateIndex, next = i === G.gateIndex;
      if (done && G.phase !== 'title') return;
      if (G.phase !== 'title' && i > G.gateIndex + 2) return;
      const heading = i + 1 < GATES.length
        ? Math.atan2(GATES[i + 1].x - gate.x, GATES[i + 1].z - gate.z) : 0;
      const pulse = next ? 1 + Math.sin(G.time * 4) * 0.045 : 1;
      const pts = this.ringPoints(gate.x, gate.y, gate.z, gate.r * pulse, heading);
      if (pts.some((p) => p.behind)) return;
      const depth = pts[0].depth;
      if (depth > 3400) return;
      ctx.lineJoin = 'round';
      const passes = next
        ? [[16, 'rgba(255,176,40,0.22)'], [7, 'rgba(255,196,64,0.95)'], [2.6, 'rgba(255,246,214,1)']]
        : [[5, 'rgba(64,224,208,0.5)'], [2, 'rgba(190,255,246,0.75)']];
      for (const [wdt, col] of passes) {
        ctx.strokeStyle = col;
        ctx.lineWidth = clamp(wdt * pts[0].scale * 2.2, 1.2, next ? 15 : 6);
        ctx.beginPath();
        pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.stroke();
      }
      if (next) {
        // Light column so the active gate reads from across the canyon.
        const top = this.project(gate.x, gate.y + 340, gate.z);
        const bot = this.project(gate.x, gate.y - gate.r, gate.z);
        if (!top.behind && !bot.behind) {
          const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
          g.addColorStop(0, 'rgba(255,196,64,0)'); g.addColorStop(1, 'rgba(255,196,64,0.34)');
          ctx.fillStyle = g;
          const wdt = clamp(9 * bot.scale, 3, 26);
          ctx.fillRect(bot.x - wdt / 2, top.y, wdt, bot.y - top.y);
        }
        const label = this.project(gate.x, gate.y + gate.r + 26, gate.z);
        if (!label.behind && depth < 2600) {
          ctx.font = '700 17px Georgia, serif'; ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(30,16,8,0.55)';
          const tw = ctx.measureText(gate.name.toUpperCase()).width + 22;
          ctx.beginPath(); ctx.roundRect(label.x - tw / 2, label.y - 15, tw, 26, 13); ctx.fill();
          ctx.fillStyle = '#ffd98a';
          ctx.fillText(gate.name.toUpperCase(), label.x, label.y + 3);
        }
      }
    });
  }

  drawDropZones(G, sky) {
    if (G.mission !== 'cargo') return;
    const ctx = this.ctx;
    DROP_ZONES.forEach((zone, i) => {
      if (i < G.dropIndex) return;
      const next = i === G.dropIndex;
      const pts = [];
      for (let j = 0; j <= 30; j++) {
        const a = (j / 30) * Math.PI * 2;
        pts.push(this.project(zone.x + Math.cos(a) * zone.r, zone.y + 2, zone.z + Math.sin(a) * zone.r));
      }
      if (pts.some((p) => p.behind)) return;
      ctx.strokeStyle = next ? 'rgba(255,196,64,0.95)' : 'rgba(64,224,208,0.45)';
      ctx.lineWidth = clamp((next ? 5 : 3) * pts[0].scale * 2, 1.4, 9);
      ctx.beginPath(); pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      const inner = [];
      for (let j = 0; j <= 24; j++) {
        const a = (j / 24) * Math.PI * 2;
        inner.push(this.project(zone.x + Math.cos(a) * zone.r * 0.38, zone.y + 2, zone.z + Math.sin(a) * zone.r * 0.38));
      }
      ctx.strokeStyle = next ? 'rgba(255,246,214,0.9)' : 'rgba(190,255,246,0.4)';
      ctx.beginPath(); inner.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      if (next) {
        const top = this.project(zone.x, zone.y + 380, zone.z);
        const bot = this.project(zone.x, zone.y, zone.z);
        if (!top.behind && !bot.behind) {
          const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
          g.addColorStop(0, 'rgba(255,196,64,0)'); g.addColorStop(1, 'rgba(255,196,64,0.3)');
          ctx.fillStyle = g;
          const wdt = clamp(10 * bot.scale, 3, 28);
          ctx.fillRect(bot.x - wdt / 2, top.y, wdt, bot.y - top.y);
        }
      }
    });
  }

  drawCrates(G) {
    const ctx = this.ctx;
    for (const crate of G.crates) {
      const p = this.project(crate.x, crate.y, crate.z);
      if (p.behind) continue;
      const s = p.scale;
      if (!crate.landed) {
        // Striped parachute canopy + shroud lines.
        const r = 7.5 * s;
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 ? '#f2ead8' : '#e2543e';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - 9 * s, r, r * 0.52, 0, Math.PI + (i / 5) * Math.PI, Math.PI + ((i + 1) / 5) * Math.PI);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(40,30,24,0.75)'; ctx.lineWidth = Math.max(1, 0.7 * s);
        ctx.beginPath();
        ctx.moveTo(p.x - r, p.y - 9 * s); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + r, p.y - 9 * s); ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      const wdt = 5.4 * s;
      ctx.fillStyle = '#9a6b3a'; ctx.fillRect(p.x - wdt / 2, p.y, wdt, wdt * 0.85);
      ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = Math.max(1, 0.8 * s);
      ctx.strokeRect(p.x - wdt / 2, p.y, wdt, wdt * 0.85);
      ctx.beginPath();
      ctx.moveTo(p.x - wdt / 2, p.y); ctx.lineTo(p.x + wdt / 2, p.y + wdt * 0.85);
      ctx.moveTo(p.x + wdt / 2, p.y); ctx.lineTo(p.x - wdt / 2, p.y + wdt * 0.85);
      ctx.stroke();
    }
  }

  drawClouds(G, sky) {
    const ctx = this.ctx;
    const tint = mix(sky.hor, [255, 255, 255], 0.45);
    const items = CLOUDS.map((c) => ({ c, p: this.project(c.x + Math.sin(G.time * 0.004 + c.z) * 120, c.y, c.z) }))
      .filter((i) => !i.p.behind && i.p.depth < 9000)
      .sort((a, b) => b.p.depth - a.p.depth);
    for (const { c, p } of items) {
      const r = c.s * p.scale;
      if (r < 6 || p.x < -r * 2 || p.x > W + r * 2) continue;
      for (let i = 0; i < 6; i++) {
        const ox = (noise(c.x + i * 9, c.z) - 0.5) * r * 1.7;
        const oy = (noise(c.z + i * 7, c.x) - 0.5) * r * 0.34;
        const rr = r * (0.42 + noise(i * 3.1, c.x) * 0.4);
        const g = ctx.createRadialGradient(p.x + ox, p.y + oy - rr * 0.3, rr * 0.1, p.x + ox, p.y + oy, rr);
        g.addColorStop(0, css(tint, 0.3)); g.addColorStop(1, css(tint, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy, rr, rr * 0.44, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Condors riding the canyon thermals.
    ctx.strokeStyle = 'rgba(38,26,24,0.6)'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = G.time * 0.14 + i * 0.9;
      const bx = canyonCentre(1500 + i * 320) + Math.cos(a) * 190;
      const bz = 1500 + i * 320 + Math.sin(a) * 190;
      const p = this.project(bx, 430 + i * 34 + Math.sin(G.time + i) * 9, bz);
      if (p.behind || p.depth > 3200) continue;
      const wdt = clamp(7 * p.scale, 2.5, 15);
      const flap = Math.sin(G.time * 3.2 + i * 1.7) * wdt * 0.32;
      ctx.beginPath();
      ctx.moveTo(p.x - wdt, p.y - flap); ctx.quadraticCurveTo(p.x - wdt * 0.4, p.y + 2, p.x, p.y);
      ctx.quadraticCurveTo(p.x + wdt * 0.4, p.y + 2, p.x + wdt, p.y - flap);
      ctx.stroke();
    }
  }

  drawPlume(G, sky) {
    const ctx = this.ctx;
    // Ember Peak breathes: ash puffs climb and shear east, lit from below by the crater.
    for (let i = 0; i < 26; i++) {
      const life = ((G.time * 0.045 + i / 26) % 1);
      const x = WORLD.volcano.x + life * life * 900 + Math.sin(i * 7.3) * 60;
      const y = terrainHeight(WORLD.volcano.x, WORLD.volcano.z) + 40 + life * 620;
      const z = WORLD.volcano.z + Math.cos(i * 5.1) * 70 - life * 160;
      const p = this.project(x, y, z);
      if (p.behind || p.depth > 9000) continue;
      const r = (60 + life * 300) * p.scale;
      const ash = mix([88, 76, 84], sky.hor, life * 0.55);
      const g = ctx.createRadialGradient(p.x, p.y, r * 0.08, p.x, p.y, r);
      g.addColorStop(0, css(ash, 0.34 * (1 - life * 0.6)));
      g.addColorStop(1, css(ash, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      if (life < 0.22) { // ember glow at the vent
        const eg = ctx.createRadialGradient(p.x, p.y + r * 0.4, 1, p.x, p.y + r * 0.4, r * 0.8);
        eg.addColorStop(0, 'rgba(255,140,50,0.5)'); eg.addColorStop(1, 'rgba(255,100,30,0)');
        ctx.fillStyle = eg;
        ctx.beginPath(); ctx.arc(p.x, p.y + r * 0.4, r * 0.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawParticles(G) {
    const ctx = this.ctx;
    for (const pt of G.particles) {
      const p = this.project(pt.x, pt.y, pt.z);
      if (p.behind) continue;
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.colour.replace('A', (a * 0.9).toFixed(3));
      const r = clamp(pt.size * p.scale, 1, 12);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawPlane(G, sky) {
    const ctx = this.ctx, p = G.plane;
    // Ground shadow first.
    const gy = terrainHeight(p.x, p.z);
    const sh = this.project(p.x + (p.y - gy) * 0.35, gy + 1.5, p.z);
    if (!sh.behind && p.y - gy < 420) {
      ctx.fillStyle = `rgba(30,14,10,${clamp(0.34 - (p.y - gy) / 1400, 0.05, 0.34)})`;
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, clamp(15 * sh.scale, 4, 90), clamp(4.4 * sh.scale, 1.5, 26), -p.roll * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    const pos = this.project(p.x, p.y, p.z);
    if (pos.behind) return;
    const s = G.camera === 'tower' ? clamp(pos.scale, 0.4, 6) : 2.3;
    ctx.save();
    ctx.translate(pos.x, pos.y + (G.camera === 'chase' ? 26 : 0));
    ctx.rotate(-p.roll * 0.82);
    const bob = Math.sin(G.time * 9) * 0.7 * (p.throttle > 0.05 ? 1 : 0.3);
    ctx.translate(0, bob);
    const cream = css(mix([246, 232, 204], sky.hor, 0.14));
    const red = '#c63c2a', teal = '#177e7a', dark = '#2c2320';
    // Chase view from behind-above: nose away at top, tail nearest the camera.
    const wingY = -16 * s + p.pitch * 8 * s;
    // Tailplane + fin (foreground, below the wing line).
    this.poly([{ x: -30 * s, y: 20 * s }, { x: 30 * s, y: 20 * s }, { x: 23 * s, y: 27 * s }, { x: -23 * s, y: 27 * s }], red);
    this.poly([{ x: -3 * s, y: 26 * s }, { x: 3 * s, y: 26 * s }, { x: 2.4 * s, y: 2 * s }, { x: -2.4 * s, y: 2 * s }], red);
    ctx.fillStyle = cream; ctx.font = `700 ${10 * s}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillText('E', 0, 17 * s);
    // Main wing with teal tips and aileron deflection.
    this.poly([{ x: -68 * s, y: wingY + 4 * s }, { x: 68 * s, y: wingY + 4 * s }, { x: 58 * s, y: wingY - 4 * s }, { x: -58 * s, y: wingY - 4 * s }], cream);
    this.poly([{ x: -68 * s, y: wingY + 4 * s }, { x: -50 * s, y: wingY + 4 * s }, { x: -45 * s, y: wingY - 4 * s }, { x: -58 * s, y: wingY - 4 * s }], teal);
    this.poly([{ x: 68 * s, y: wingY + 4 * s }, { x: 50 * s, y: wingY + 4 * s }, { x: 45 * s, y: wingY - 4 * s }, { x: 58 * s, y: wingY - 4 * s }], teal);
    ctx.strokeStyle = 'rgba(90,60,40,0.55)'; ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(-63 * s, wingY + 3 * s - G.inputAxes.roll * 3 * s); ctx.lineTo(-44 * s, wingY + 3 * s);
    ctx.moveTo(63 * s, wingY + 3 * s + G.inputAxes.roll * 3 * s); ctx.lineTo(44 * s, wingY + 3 * s);
    ctx.stroke();
    // Fuselage tapering from cabin to tail cone, cheatline, cabin glass.
    const body = ctx.createLinearGradient(0, -22 * s, 0, 26 * s);
    body.addColorStop(0, cream); body.addColorStop(0.55, '#ecd8b2'); body.addColorStop(1, '#c09a68');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -23 * s);
    ctx.bezierCurveTo(10 * s, -21 * s, 12 * s, -8 * s, 9 * s, 4 * s);
    ctx.bezierCurveTo(6 * s, 16 * s, 3 * s, 24 * s, 0, 26 * s);
    ctx.bezierCurveTo(-3 * s, 24 * s, -6 * s, 16 * s, -9 * s, 4 * s);
    ctx.bezierCurveTo(-12 * s, -8 * s, -10 * s, -21 * s, 0, -23 * s);
    ctx.fill();
    ctx.fillStyle = red; ctx.fillRect(-9.8 * s, -1 * s, 19.6 * s, 3.2 * s);
    const glass = ctx.createLinearGradient(0, -21 * s, 0, -9 * s);
    glass.addColorStop(0, '#cdeef8'); glass.addColorStop(1, '#3d6d84');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.roundRect(-8 * s, -20.5 * s, 16 * s, 10 * s, 4 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(44,35,32,0.7)'; ctx.lineWidth = 1.1 * s;
    ctx.beginPath(); ctx.moveTo(0, -20.5 * s); ctx.lineTo(0, -10.5 * s); ctx.stroke();
    // Wing struts down to the gear legs.
    ctx.strokeStyle = dark; ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, 6 * s); ctx.lineTo(-38 * s, wingY + 3 * s);
    ctx.moveTo(8 * s, 6 * s); ctx.lineTo(38 * s, wingY + 3 * s);
    ctx.stroke();
    if (p.gear) {
      ctx.lineWidth = 2.1 * s;
      ctx.beginPath();
      ctx.moveTo(-6 * s, 8 * s); ctx.lineTo(-12 * s, 20 * s);
      ctx.moveTo(6 * s, 8 * s); ctx.lineTo(12 * s, 20 * s);
      ctx.stroke();
      for (const sx of [-12, 12]) {
        ctx.fillStyle = teal;
        ctx.beginPath(); ctx.ellipse(sx * s, 21.5 * s, 4.2 * s, 5.8 * s, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1c1c20';
        ctx.beginPath(); ctx.ellipse(sx * s, 25 * s, 3.1 * s, 3.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Nav lights + strobe at the wingtips.
    const strobe = (G.time % 1.1) < 0.07;
    for (const [lx, col] of [[-67, '#ff4444'], [67, '#39ff7a']]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(lx * s, wingY + 1 * s, (strobe ? 3.2 : 1.9) * s, 0, Math.PI * 2); ctx.fill();
      if (strobe || G.dayT > 0.6) {
        const g = ctx.createRadialGradient(lx * s, wingY + s, 0, lx * s, wingY + s, 12 * s);
        g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx * s, wingY + s, 12 * s, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Prop blur shimmering at the nose.
    if (p.throttle > 0.03 || p.speed > 8) {
      ctx.strokeStyle = `rgba(40,32,28,${0.15 + p.throttle * 0.18})`;
      ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.ellipse(0, -21 * s, 24 * s, 4.6 * s, 0, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke();
    }
    ctx.restore();
  }

  drawWingView(G, sky) {
    const ctx = this.ctx, p = G.plane;
    ctx.save();
    ctx.translate(0, H);
    ctx.rotate(-p.roll * 0.25);
    // Wing sweeping in from lower-left, strut, wheel spat, rivet lines.
    const grad = ctx.createLinearGradient(0, -190, 0, 0);
    grad.addColorStop(0, css(mix([246, 232, 204], sky.hor, 0.16)));
    grad.addColorStop(1, '#c8a06c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-60, 30); ctx.lineTo(560, -150); ctx.lineTo(640, -118); ctx.lineTo(120, 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#177e7a';
    ctx.beginPath(); ctx.moveTo(470, -128); ctx.lineTo(560, -150); ctx.lineTo(640, -118); ctx.lineTo(545, -98); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,40,0.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(-60 + i * 105, 30 - i * 30); ctx.lineTo(120 + i * 86, 40 - i * 27);
      ctx.stroke();
    }
    ctx.strokeStyle = '#2c2320'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(150, -52); ctx.lineTo(430, -128); ctx.stroke();
    if (p.gear) {
      ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(210, -66); ctx.lineTo(250, 26); ctx.stroke();
      ctx.fillStyle = '#177e7a';
      ctx.beginPath(); ctx.ellipse(256, 34, 30, 44, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c1c20';
      ctx.beginPath(); ctx.ellipse(262, 62, 22, 26, 0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#39ff7a';
    ctx.beginPath(); ctx.arc(622, -122, 6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  gauge(x, y, r, label, value, min, max, unit, redFrom = null) {
    const ctx = this.ctx;
    ctx.fillStyle = '#17120f';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a7454'; ctx.lineWidth = 2.4; ctx.stroke();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (i / 10) * (a1 - a0);
      const v = min + (i / 10) * (max - min);
      ctx.strokeStyle = redFrom !== null && v >= redFrom ? '#ff5545' : '#e8dcc2';
      ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
      ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
      ctx.stroke();
    }
    const va = a0 + clamp((value - min) / (max - min), 0, 1) * (a1 - a0);
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(va) * r * 0.78, y + Math.sin(va) * r * 0.78); ctx.stroke();
    ctx.fillStyle = '#e8dcc2'; ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#cbb98f';
    ctx.fillText(label, x, y + r * 0.52);
    ctx.font = '700 13px Georgia, serif'; ctx.fillStyle = '#fff3da';
    ctx.fillText(unit, x, y + r * 0.78);
  }

  drawCockpit(G, sky) {
    const ctx = this.ctx, p = G.plane;
    // Windshield pillars + glareshield.
    ctx.fillStyle = '#241a14';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(92, 0); ctx.lineTo(252, 470); ctx.lineTo(0, 560); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W - 92, 0); ctx.lineTo(W - 252, 470); ctx.lineTo(W, 560); ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, W, 34);
    const panel = ctx.createLinearGradient(0, 468, 0, H);
    panel.addColorStop(0, '#3a2c20'); panel.addColorStop(0.14, '#2a1f16'); panel.addColorStop(1, '#191008');
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.moveTo(120, H); ctx.lineTo(250, 478); ctx.quadraticCurveTo(W / 2, 438, W - 250, 478); ctx.lineTo(W - 120, H);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,110,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(250, 478); ctx.quadraticCurveTo(W / 2, 438, W - 250, 478); ctx.stroke();
    // Six-pack gauges, all live.
    const knots = p.speed * 1.944, feet = p.y * 3.281;
    this.gauge(430, 566, 54, 'AIRSPEED', knots, 0, 180, `${Math.round(knots)} kt`, 150);
    // Attitude ball.
    ctx.save();
    ctx.beginPath(); ctx.arc(556, 566, 54, 0, Math.PI * 2); ctx.clip();
    ctx.translate(556, 566); ctx.rotate(-p.roll);
    ctx.fillStyle = '#3f7fb8'; ctx.fillRect(-70, -70 + p.pitch * 90, 140, 70);
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(-70, p.pitch * 90, 140, 70);
    ctx.strokeStyle = '#fff3da'; ctx.lineWidth = 2;
    for (const dy of [-28, -14, 14, 28]) {
      ctx.beginPath(); ctx.moveTo(-16, dy + p.pitch * 90); ctx.lineTo(16, dy + p.pitch * 90); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#8a7454'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(556, 566, 54, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(520, 566); ctx.lineTo(544, 566); ctx.lineTo(556, 576); ctx.lineTo(568, 566); ctx.lineTo(592, 566);
    ctx.stroke();
    this.gauge(682, 566, 54, 'ALTITUDE', feet, 0, 5000, `${Math.round(feet)} ft`);
    this.gauge(430, 676, 40, 'VERT SPEED', p.vspeed * 196.85, -1500, 1500, `${Math.round(p.vspeed * 196.85)}`);
    this.gauge(556, 676, 40, 'FUEL', p.fuel, 0, 100, `${Math.round(p.fuel)}%`, 101);
    this.gauge(682, 676, 40, 'RPM', p.throttle * 24, 0, 30, `${(p.throttle * 24).toFixed(1)}×100`, 26);
    // Annunciators.
    const lamps = [
      ['GEAR', p.gear ? '#39d97a' : '#4a3b2a'],
      ['FLAPS', p.flaps ? '#ffb03a' : '#4a3b2a'],
      ['STALL', p.stalled ? '#ff4438' : '#4a3b2a'],
      ['THERMAL', p.thermal > 1.2 ? '#ff8a3a' : '#4a3b2a'],
    ];
    lamps.forEach(([label, col], i) => {
      const x = 806 + (i % 2) * 104, y = 532 + Math.floor(i / 2) * 52;
      ctx.fillStyle = '#17120f'; ctx.beginPath(); ctx.roundRect(x, y, 94, 40, 7); ctx.fill();
      ctx.strokeStyle = '#8a7454'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 17, y + 20, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.font = '700 13px Georgia, serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#e8dcc2';
      ctx.fillText(label, x + 30, y + 25);
    });
    // Yoke that turns with roll, throttle quadrant.
    ctx.save();
    ctx.translate(360, 668); ctx.rotate(p.roll * 0.75);
    ctx.strokeStyle = '#120c08'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 52, Math.PI * 0.12, Math.PI * 0.88, true); ctx.stroke();
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(0, 4); ctx.stroke();
    ctx.fillStyle = '#c63c2a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#17120f'; ctx.beginPath(); ctx.roundRect(806, 646, 198, 52, 9); ctx.fill();
    ctx.strokeStyle = '#8a7454'; ctx.stroke();
    ctx.fillStyle = '#3a2c20'; ctx.fillRect(824, 668, 150, 8);
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.arc(824 + p.throttle * 150, 672, 13, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 12px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#cbb98f';
    ctx.fillText('THROTTLE', 905, 662);
    // Compass card on the glareshield.
    const hdg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
    ctx.fillStyle = 'rgba(20,14,10,0.82)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 74, 452, 148, 34, 8); ctx.fill();
    ctx.font = '700 19px Georgia, serif'; ctx.fillStyle = '#ffd98a';
    ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 476);
  }
}
