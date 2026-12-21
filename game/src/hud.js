// HUD and screens: speed/altitude tapes, heading ribbon, mission panel,
// canyon minimap, warnings, score popups, title / help / pause / results.
import { clamp, terrainHeight, canyonCentre, GATES, DROP_ZONES } from './world.js';

const W = 1280, H = 720;
const FONT = 'Georgia, serif';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(24,13,10,0.62)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
}
function text(ctx, str, x, y, size, colour = '#fff3da', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, G, renderer) {
  const p = G.plane;
  if (G.phase === 'title') return;
  // Heading ribbon.
  const hdg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  panel(ctx, W / 2 - 190, 14, 380, 46, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(W / 2 - 184, 18, 368, 38, 9); ctx.clip();
  for (let d = -60; d <= 60; d += 30) {
    const val = ((Math.round((hdg + d) / 30) * 30) % 360 + 360) % 360;
    const x = W / 2 + (val - hdg > 180 ? val - hdg - 360 : val - hdg < -180 ? val - hdg + 360 : val - hdg) * 3.1;
    const label = val === 0 ? 'N' : val === 90 ? 'E' : val === 180 ? 'S' : val === 270 ? 'W' : String(val / 10);
    text(ctx, label, x, 44, val % 90 === 0 ? 19 : 14, val % 90 === 0 ? '#ffd98a' : '#e8dcc2', 'center');
    ctx.strokeStyle = 'rgba(255,220,170,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, 50); ctx.lineTo(x, 56); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 60); ctx.lineTo(W / 2 + 8, 60); ctx.lineTo(W / 2, 70); ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 88, 15, '#ffd98a', 'center');

  if (G.camera !== 'cockpit') {
    tape(ctx, 26, 190, p.speed * 1.944, 0, 180, 20, 'KT', '#ffb03a');
    tape(ctx, W - 96, 190, p.y * 3.281, 0, 5000, 500, 'FT', '#7ae0d4');
    // Pitch ladder + flight-path marker.
    ctx.strokeStyle = 'rgba(255,243,218,0.55)'; ctx.lineWidth = 1.6;
    for (const deg of [-20, -10, 10, 20]) {
      const y = H / 2 - (p.pitch * 180 / Math.PI - deg) * 4.4;
      if (y < 130 || y > H - 130) continue;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 86, y); ctx.lineTo(W / 2 - 34, y);
      ctx.moveTo(W / 2 + 34, y); ctx.lineTo(W / 2 + 86, y);
      ctx.stroke();
      text(ctx, String(Math.abs(deg)), W / 2 - 96, y + 5, 12, 'rgba(255,243,218,0.75)', 'right');
    }
    const fpmY = H / 2 - clamp(p.vspeed, -18, 18) * 4.2;
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(W / 2, fpmY, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 30, fpmY); ctx.lineTo(W / 2 - 13, fpmY);
    ctx.moveTo(W / 2 + 13, fpmY); ctx.lineTo(W / 2 + 30, fpmY);
    ctx.moveTo(W / 2, fpmY - 13); ctx.lineTo(W / 2, fpmY - 24);
    ctx.stroke();
  }

  drawMissionPanel(ctx, G);
  drawMinimap(ctx, G);
  if (G.camera !== 'cockpit') drawStatusChips(ctx, G);
  drawTargetMarker(ctx, G, renderer);
  drawPopups(ctx, G);
  drawWarnings(ctx, G);
}

function tape(ctx, x, y, value, min, max, step, unit, colour) {
  panel(ctx, x, y, 70, 300, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, 64, 294, 9); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < min || v > max) continue;
    const yy = y + 150 - (v - value) * (step >= 500 ? 0.11 : 2.6);
    ctx.strokeStyle = 'rgba(255,220,170,0.65)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, yy); ctx.lineTo(x + 24, yy); ctx.stroke();
    if (Math.abs(yy - (y + 150)) > 30) text(ctx, String(v), x + 60, yy + 5, 14, '#e8dcc2', 'right');
  }
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + 70, y + 150); ctx.lineTo(x + 56, y + 138); ctx.lineTo(x + 56, y + 162);
  ctx.closePath(); ctx.fill();
  panel(ctx, x + 4, y + 128, 62, 44, 8);
  text(ctx, String(Math.round(value)), x + 35, y + 152, 21, '#fff3da', 'center');
  text(ctx, unit, x + 35, y + 168, 11, colour, 'center');
}

const MISSION_NAMES = { gates: 'CANYON GATES', cargo: 'LAVA COURIER', landing: 'SUNSET LANDING', free: 'FREE FLIGHT' };
function drawMissionPanel(ctx, G) {
  panel(ctx, 26, 14, 300, 118, 14);
  text(ctx, MISSION_NAMES[G.mission], 44, 44, 20, '#ffd98a');
  const mins = Math.floor(G.missionTime / 60), secs = Math.floor(G.missionTime % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 308, 44, 19, '#e8dcc2', 'right');
  text(ctx, `SCORE ${G.score.toLocaleString('en-US')}`, 44, 72, 19, '#fff3da');
  if (G.combo > 1) text(ctx, `COMBO ×${G.combo}`, 308, 72, 17, '#ffb03a', 'right');
  let detail = '', done = 0, total = 0;
  if (G.mission === 'gates') {
    total = GATES.length; done = G.gateIndex;
    detail = done < total ? `Next: ${GATES[done].name}` : 'Course complete — land to finish';
  } else if (G.mission === 'cargo') {
    total = DROP_ZONES.length; done = G.dropIndex;
    detail = done < total ? `Deliver to ${DROP_ZONES[done].name} · SPACE to drop` : 'All delivered — land to finish';
  } else if (G.mission === 'landing') {
    detail = G.plane.onGround && G.plane.speed < 2 ? 'Stopped. Welcome home.' : 'Land on runway 36, gently';
  } else detail = 'Ride the lava thermals. Explore freely.';
  text(ctx, detail, 44, 98, 14.5, '#e8dcc2', 'left', 400);
  if (total) {
    for (let i = 0; i < total; i++) {
      ctx.fillStyle = i < done ? '#ffb03a' : 'rgba(255,220,170,0.28)';
      ctx.beginPath(); ctx.arc(50 + i * 21, 118, 6, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (G.best > 0) text(ctx, `BEST ${G.best.toLocaleString('en-US')}`, 308, 118, 13, 'rgba(232,220,194,0.75)', 'right');
}

function drawMinimap(ctx, G) {
  const x = W - 196, y = 14, w = 170, h = 170;
  panel(ctx, x, y, w, h, 14);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 11); ctx.clip();
  ctx.fillStyle = '#8a5638'; ctx.fillRect(x, y, w, h);
  const map = (wx, wz) => [x + w / 2 + (wx - G.plane.x) * 0.021, y + h / 2 - (wz - G.plane.z) * 0.021];
  // Lava river.
  ctx.strokeStyle = '#ff7a2e'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = G.plane.z - 4200; z <= G.plane.z + 4200; z += 220) {
    const [mx, my] = map(canyonCentre(z), z);
    z === G.plane.z - 4200 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Volcano + town + strip.
  const [vx, vy] = map(2500, 3600);
  ctx.fillStyle = '#4a3436'; ctx.beginPath(); ctx.arc(vx, vy, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8a3a'; ctx.beginPath(); ctx.arc(vx, vy, 6, 0, Math.PI * 2); ctx.fill();
  const [tx, ty] = map(-1150, -1250);
  ctx.fillStyle = '#e8c898'; ctx.fillRect(tx - 8, ty - 6, 16, 12);
  const [sx, sy] = map(0, 100);
  ctx.fillStyle = '#f2ead8'; ctx.fillRect(sx - 2.4, sy - 15, 4.8, 30);
  // Objectives.
  const objectives = G.mission === 'gates' ? GATES.slice(G.gateIndex) : G.mission === 'cargo' ? DROP_ZONES.slice(G.dropIndex) : [];
  objectives.forEach((o, i) => {
    const [ox, oy] = map(o.x, o.z);
    ctx.fillStyle = i === 0 ? '#ffb03a' : 'rgba(122,224,212,0.8)';
    ctx.beginPath(); ctx.arc(ox, oy, i === 0 ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    if (i === 0) { ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(ox, oy, 10 + Math.sin(G.time * 4) * 2, 0, Math.PI * 2); ctx.stroke(); }
  });
  // Plane arrow.
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2); ctx.rotate(G.plane.heading);
  ctx.fillStyle = '#fff3da';
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + w - 16, y + 24, 14, '#ffd98a', 'center');
}

function drawStatusChips(ctx, G) {
  const p = G.plane;
  const chips = [
    [`THR ${Math.round(p.throttle * 100)}%`, p.throttle > 0.02],
    [p.gear ? 'GEAR DOWN' : 'GEAR UP', p.gear],
    [`FLAPS ${p.flaps}`, p.flaps > 0],
    [`FUEL ${Math.round(p.fuel)}%`, p.fuel > 18],
    [`HULL ${Math.max(0, Math.round(100 - p.damage))}%`, p.damage < 45],
  ];
  let x = 26;
  const y = H - 52;
  for (const [label, ok] of chips) {
    ctx.font = `700 14px ${FONT}`;
    const w = ctx.measureText(label).width + 26;
    panel(ctx, x, y, w, 36, 10);
    ctx.fillStyle = ok ? '#39d97a' : '#ff8a3a';
    ctx.beginPath(); ctx.arc(x + 15, y + 18, 4.6, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, x + w / 2 + 7, y + 23, 14, '#fff3da', 'center');
    x += w + 10;
  }
  text(ctx, 'C camera · P pause · H help · M mute', W - 26, H - 26, 13.5, 'rgba(255,243,218,0.72)', 'right', 400);
}

function drawTargetMarker(ctx, G, renderer) {
  const target = G.target;
  if (!target) return;
  const p = renderer.project(target.x, target.y, target.z);
  const dist = Math.hypot(target.x - G.plane.x, target.y - G.plane.y, target.z - G.plane.z);
  const x = clamp(p.x, 90, W - 90), y = clamp(p.y, 120, H - 110);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3;
  ctx.strokeRect(-13, -13, 26, 26);
  ctx.restore();
  text(ctx, `${Math.round(dist)} m`, x, y + 40, 15, '#ffd98a', 'center');
  if (p.behind || p.x !== x || p.y !== y) {
    const angle = Math.atan2(y - H / 2, x - W / 2);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(16, -8); ctx.lineTo(16, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawPopups(ctx, G) {
  G.popups.forEach((pop, i) => {
    const a = clamp(pop.life / 0.5, 0, 1);
    const y = 238 + i * 44 - (2.2 - pop.life) * 16;
    ctx.globalAlpha = a;
    text(ctx, pop.text, W / 2, y, pop.big ? 34 : 24, pop.colour || '#ffd98a', 'center');
    ctx.globalAlpha = 1;
  });
}

function drawWarnings(ctx, G) {
  const p = G.plane;
  const agl = p.y - terrainHeight(p.x, p.z);
  const warnings = [];
  if (p.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff5545']);
  else if (!p.onGround && agl < 55 && p.vspeed < -4) warnings.push(['TERRAIN — PULL UP', '#ff5545']);
  else if (!p.onGround && agl < 90 && !p.gear && p.speed < 46) warnings.push(['CHECK GEAR', '#ffb03a']);
  if (p.fuel <= 0) warnings.push(['FUEL EXHAUSTED — GLIDE HOME', '#ff5545']);
  else if (p.fuel < 15) warnings.push(['LOW FUEL', '#ffb03a']);
  if (p.thermal > 2.2 && !p.onGround) warnings.push([`LAVA THERMAL +${p.thermal.toFixed(1)} m/s`, '#ff9a4a']);
  warnings.slice(0, 2).forEach(([msg, col], i) => {
    const blink = col === '#ff5545' ? (Math.sin(G.time * 9) > -0.2 ? 1 : 0.35) : 1;
    ctx.globalAlpha = blink;
    ctx.font = `700 21px ${FONT}`;
    const w = ctx.measureText(msg).width + 44;
    panel(ctx, W / 2 - w / 2, 104 + i * 50, w, 40, 11);
    text(ctx, msg, W / 2, 131 + i * 50, 21, col, 'center');
    ctx.globalAlpha = 1;
  });
}

export const MISSIONS = [
  { id: 'gates', key: '1', name: 'Canyon Gates', blurb: 'Thread 12 glowing rings up the lava gorge to Ember Crown and back. Clean, centred passes build your combo.' },
  { id: 'cargo', key: '2', name: 'Lava Courier', blurb: 'Drop parachute cargo to five desert outposts. Judge the wind, release with SPACE, land the crate in the rings.' },
  { id: 'landing', key: '3', name: 'Sunset Landing', blurb: 'You are on final into San Brasa strip as the sun touches the mesas. Grease it onto runway 36 for full marks.' },
  { id: 'free', key: '4', name: 'Free Flight', blurb: 'No clock, no course. Ride lava thermals, buzz the balloons, explore the whole ember-lit canyon.' },
];

export function drawTitle(ctx, G) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(20,8,14,0.34)'); grad.addColorStop(0.55, 'rgba(20,8,14,0.06)');
  grad.addColorStop(1, 'rgba(20,8,14,0.62)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text(ctx, 'EMBER CANYON', W / 2, 116, 76, '#fff3da', 'center');
  text(ctx, 'V O L C A N I C   C O U R I E R', W / 2, 152, 21, '#ffb03a', 'center');
  text(ctx, 'Thread the gates. Drop the cargo. Ride the lava thermals home.', W / 2, 186, 18, '#f2e2c4', 'center', 400);
  MISSIONS.forEach((m, i) => {
    const x = 86 + i * 282, y = 452, w = 262, h = 168;
    const hover = G.hoverCard === i;
    ctx.fillStyle = hover ? 'rgba(64,30,18,0.88)' : 'rgba(24,13,10,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = hover ? '#ffb03a' : 'rgba(255,205,140,0.45)';
    ctx.lineWidth = hover ? 2.6 : 1.4; ctx.stroke();
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.arc(x + 34, y + 36, 17, 0, Math.PI * 2); ctx.fill();
    text(ctx, m.key, x + 34, y + 43, 19, '#2a1408', 'center');
    text(ctx, m.name, x + 62, y + 44, 21, '#fff3da');
    ctx.font = `400 14.5px ${FONT}`; ctx.fillStyle = '#e8dcc2'; ctx.textAlign = 'left';
    wrapText(ctx, m.blurb, x + 20, y + 78, w - 40, 20);
  });
  text(ctx, 'Press 1–4 or click a card · W/S throttle · arrows fly · SPACE drop · C camera · H help', W / 2, 668, 16, '#f2e2c4', 'center', 400);
}

function wrapText(ctx, str, x, y, maxW, lineH) {
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += lineH; }
    line += word + ' ';
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(16,7,10,0.72)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, 92, 720, 536, 20);
  text(ctx, 'HOW TO FLY', W / 2, 148, 34, '#ffd98a', 'center');
  const rows = [
    ['W / S', 'Throttle up / down (also Shift / Ctrl)'],
    ['↑ ↓', 'Pitch — pull to climb, push to dive'],
    ['← →', 'Bank and turn (or hold mouse and steer)'],
    ['A / D', 'Rudder — fine heading trim'],
    ['SPACE', 'Drop cargo (Lava Courier)'],
    ['G / F', 'Landing gear / flaps (flaps lower the stall)'],
    ['C', 'Camera: chase · cockpit · wing · tower'],
    ['P / Esc', 'Pause'], ['M', 'Mute'], ['R', 'Restart mission'],
    ['1–4', 'Choose mission from the title screen'],
  ];
  rows.forEach(([key, desc], i) => {
    const y = 196 + i * 37;
    ctx.fillStyle = 'rgba(255,176,58,0.16)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 308, y - 24, 118, 32, 8); ctx.fill();
    text(ctx, key, W / 2 - 249, y - 2, 16, '#ffb03a', 'center');
    text(ctx, desc, W / 2 - 166, y - 2, 16.5, '#f2e2c4', 'left', 400);
  });
  text(ctx, 'Fly slow with the nose high and the wing stalls — lower the nose and add power.', W / 2, 592, 15.5, '#e8dcc2', 'center', 400);
  text(ctx, 'Press H or Esc to return', W / 2, 618, 14, '#ffb03a', 'center');
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(16,7,10,0.55)'; ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, 330, 54, '#fff3da', 'center');
  text(ctx, 'P to resume · R restart · Q back to title', W / 2, 378, 18, '#f2e2c4', 'center', 400);
}

export function drawResults(ctx, G) {
  ctx.fillStyle = 'rgba(16,7,10,0.58)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 320, 128, 640, 448, 22);
  text(ctx, G.resultTitle, W / 2, 198, 40, '#ffd98a', 'center');
  // Stars.
  for (let i = 0; i < 3; i++) {
    const x = W / 2 + (i - 1) * 76, y = 252;
    ctx.fillStyle = i < G.stars ? '#ffb03a' : 'rgba(255,220,170,0.22)';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5;
      const r = k % 2 ? 13 : 30;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
  text(ctx, G.score.toLocaleString('en-US'), W / 2, 344, 58, '#fff3da', 'center');
  text(ctx, 'POINTS', W / 2, 372, 15, '#ffb03a', 'center');
  G.resultLines.forEach((line, i) => text(ctx, line, W / 2, 416 + i * 30, 17, '#f2e2c4', 'center', 400));
  text(ctx, 'ENTER fly again · Q title screen', W / 2, 548, 16, '#ffb03a', 'center');
}
