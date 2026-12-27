// The park: analytic terrain, rails, scenery. Everything is built in code.
import * as THREE from './vendor/three.module.min.js';

export const SLOPE = 0.22;
export const FINISH = 1400;
export const HALF_W = 58;
export const LANE = { jib: -45, box: -32, kick: -18, pro: 8, pipe: 38 };

const sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const FONT = '"Avenir Next Condensed","HelveticaNeue-CondensedBold","Arial Narrow","Roboto Condensed",Impact,sans-serif';

export const heightFeats = [];   // things that change the snow surface
export const rails = [];         // things you slide on
export const bonks = [];         // things you tap in the air
export const feats = [];         // named features: labels and respawn points

// ---------- terrain ----------
export function baseY(s) {
  if (s < 0) return -0.05 * s;
  const E = FINISH - 20;
  if (s < E) return -SLOPE * s;
  const u = s - E, y0 = -SLOPE * E;
  if (u < 70) return y0 - SLOPE * (u - u * u / 140);
  const y1 = y0 - SLOPE * 35;
  if (u < 85) return y1;
  return y1 + 0.004 * (u - 85) * (u - 85);
}

function addOf(f, x, s) {
  const dx = Math.abs(x - f.x);
  if (f.type === 'kicker') {
    const hw = f.w / 2;
    if (dx > hw + 2.5) return 0;
    const lat = dx < hw ? 1 : sm(1 - (dx - hw) / 2.5);
    const sl = s - f.s;
    let a;
    if (sl < f.Lr) { const t = sl / f.Lr; a = f.H * t * t; }
    else if (sl < f.Lr + f.D) a = f.H * f.deck + SLOPE * (sl - f.Lr);
    else { const k = f.H * f.deck + SLOPE * f.D; const t = (sl - f.Lr - f.D) / f.Ll; a = k * Math.pow(Math.max(0, 1 - t), 1.6); }
    return a * lat;
  }
  if (f.type === 'roller') {
    const hw = f.w / 2;
    if (dx > hw + 2) return 0;
    const lat = dx < hw ? 1 : sm(1 - (dx - hw) / 2);
    const q = Math.sin(Math.PI * (s - f.s) / f.L);
    return f.H * q * q * lat;
  }
  if (f.type === 'pipe') {
    const o = f.fb + f.ww + f.deck + f.bank;
    if (dx > o) return 0;
    const ends = sm((s - f.s0) / f.taper) * sm((f.s1 - s) / f.taper);
    let a;
    if (dx < f.fb) a = 0;
    else if (dx < f.fb + f.ww) { const t = (dx - f.fb) / f.ww; a = f.H * t * t; }
    else if (dx < f.fb + f.ww + f.deck) a = f.H;
    else a = f.H * sm(1 - (dx - f.fb - f.ww - f.deck) / f.bank);
    return a * ends;
  }
  return 0;
}

export function groundH(x, z) {
  const s = -z;
  let h = baseY(s);
  const ax = Math.abs(x);
  if (ax > HALF_W + 1) h += 0.13 * Math.pow(ax - HALF_W - 1, 1.35);
  for (let i = 0; i < heightFeats.length; i++) {
    const f = heightFeats[i];
    if (s >= f.s0 && s <= f.s1) h += addOf(f, x, s);
  }
  return h;
}

// ---------- feature definitions ----------
function kicker(name, x, s, H, Lr, D, Ll, w, spawnV) {
  heightFeats.push({ type: 'kicker', x, s, H, Lr, D, Ll, w, deck: 0.72, s0: s, s1: s + Lr + D + Ll });
  feats.push({ name, x, s, spawnV });
}
function roller(x, s, H, L, w) { heightFeats.push({ type: 'roller', x, s, H, L, w, s0: s, s1: s + L }); }

function addRail(name, x, s, pts, o = {}) {
  const P = pts.map(([ds, h]) => new THREE.Vector3(x, baseY(s + ds) + h, -(s + ds)));
  const segs = []; let len = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const d = new THREE.Vector3().subVectors(P[i + 1], P[i]); const l = d.length();
    segs.push({ a: P[i], b: P[i + 1], dir: d.clone().divideScalar(l), len: l, u0: len, ds0: pts[i][0], ds1: pts[i + 1][0] });
    len += l;
  }
  const w = o.w || 0.1, kind = o.kind || 'rail';
  if (o.part) { rails.push({ name, x, s, P, segs, len, dsEnd: pts[pts.length - 1][0], w, kind, rideOn: false, color: o.color || '#19c3ff', tol: w / 2 + (kind === 'box' ? 0.6 : 0.95) }); return; }
  rails.push({ name, x, s, P, segs, len, dsEnd: pts[pts.length - 1][0], w, kind, rideOn: !!o.rideOn, color: o.color || '#19c3ff', tol: w / 2 + (kind === 'box' ? 0.6 : 0.95) });
  if (o.ramp) {
    const Lr = 4, rs = s - Lr - 1.6 - (o.gap || 0);
    heightFeats.push({ type: 'kicker', x, s: rs, H: o.ramp, Lr, D: 0.01, Ll: 0.01, w: 3.2, deck: 0, s0: rs, s1: rs + Lr + 0.02, mini: true });
    feats.push({ name, x, s: rs, spawnV: o.v || 13 });
  } else feats.push({ name, x, s, spawnV: o.v || 12 });
}
export function railAt(r, sl) {
  for (const g of r.segs) if (sl <= g.ds1) { const t = (sl - g.ds0) / (g.ds1 - g.ds0); return { y: g.a.y + (g.b.y - g.a.y) * t, u: g.u0 + t * g.len }; }
  return null;
}
export function railPoint(r, u, out) {
  for (const g of r.segs) if (u <= g.u0 + g.len) { out.lerpVectors(g.a, g.b, Math.max(0, (u - g.u0) / g.len)); return g; }
  const g = r.segs[r.segs.length - 1]; out.copy(g.b); return g;
}
function addBonk(name, x, s, color) {
  const Lr = 4, rs = s - Lr - 4.5;
  heightFeats.push({ type: 'kicker', x, s: rs, H: 0.8, Lr, D: 0.01, Ll: 0.01, w: 3.2, deck: 0, s0: rs, s1: rs + Lr + 0.02, mini: true });
  bonks.push({ name, x, s, top: baseY(s) + 1.35, color });
  feats.push({ name, x, s: rs, spawnV: 13 });
}

const C = { cyan: '#19c3ff', coral: '#ff5a4d', yellow: '#ffd23f', violet: '#9b6bff', mint: '#2ee6a6' };
const CL = [C.cyan, C.coral, C.yellow, C.violet, C.mint];
const J = LANE.jib, BX = LANE.box, K = LANE.kick, PR = LANE.pro, PL = LANE.pipe;
const arc = (len, h0, h, n = 8, waves = 1) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([t * len, h0 + h * Math.abs(Math.sin(Math.PI * waves * t))]); } return pts; };

// Line 1: rail line. Every kind of rail, one every 58 m.
[
  ['Ride-On Box', [[0, 0.02], [1.6, 0.42], [9.5, 0.42]], { kind: 'box', w: 1.0, rideOn: true }],
  ['Flat Rail', [[0, 0.36], [13, 0.36]], {}],
  ['Down Rail', [[0, 0.6], [14, 0.3]], { ramp: 0.5 }],
  ['Flat Down', [[0, 0.6], [4.5, 1.0], [13, 0.3]], { ramp: 0.5 }],
  ['Shoot-Out Rail', [[0, 0.3], [5, 0.9], [9.5, 2.1]], { ramp: 0.4 }],
  ['Round Bar', [[0, 0.4], [14, 0.4]], { kind: 'tube', w: 0.2 }],
  ['Kink Rail', [[0, 0.6], [5, 0.4], [9, 0.9], [15, 0.3]], { ramp: 0.5 }],
  ['Rainbow', arc(11, 0.45, 0.9), { ramp: 0.5 }],
  ['Pole Jam', [[0, 0.3], [6.5, 1.5]], { ramp: 0.4 }],
  ['Down Flat Down', [[0, 1.0], [5, 0.7], [10, 1.1], [16, 0.25]], { ramp: 0.9 }],
  ['Flat Up Rail', [[0, 0.4], [7, 0.4], [12, 2.0]], { ramp: 0.45 }],
  ['Tube', [[0, 0.55], [13, 0.4]], { kind: 'tube', w: 0.44, ramp: 0.5 }],
  ['bonk', 'Bonk Barrel'],
  ['Double Kink', [[0, 1.0], [4, 1.3], [7.5, 0.7], [11.5, 1.0], [15, 0.2]], { ramp: 0.9 }],
  ['A-Frame', [[0, 0.3], [5, 1.3], [8, 1.5], [13, 0.3]], { ramp: 0.4 }],
  ['Launch Tube', [[0, 0.3], [6, 1.2], [11, 2.8]], { kind: 'tube', w: 0.36, ramp: 0.4 }],
  ['Long Rail', [[0, 0.5], [26, 0.45]], { ramp: 0.5 }],
  ['Wave Rail', arc(16, 0.45, 0.7, 14, 2), { ramp: 0.5 }],
  ['Gap To Rail', [[0, 0.7], [13, 0.4]], { ramp: 1.0, gap: 2.6, v: 14 }],
  ['Cannon Tube', [[0, 0.35], [7.5, 1.8]], { kind: 'tube', w: 0.4, ramp: 0.4 }],
  ['Close-Out Rail', [[0, 1.3], [12, 1.1]], { ramp: 1.2, v: 14 }],
  ['Triple Kink', [[0, 1.3], [3.5, 1.5], [6.5, 0.9], [10, 1.1], [13, 0.5], [16.5, 0.7], [19.5, 0.15]], { ramp: 1.2, v: 14 }],
  ['bonk', 'Pole Bonk'],
  ['Big Shoot-Out', [[0, 0.3], [7, 1.3], [13, 3.2]], { ramp: 0.4, v: 14 }],
  ['Mega Rainbow', arc(16, 0.5, 1.6, 12), { ramp: 0.6 }],
  ['Finish Rail', [[0, 0.7], [22, 0.3]], { ramp: 0.6 }],
].forEach((d, i) => { const s = 70 + i * 50; if (d[0] === 'bonk') addBonk(d[1], J, s, CL[i % 5]); else addRail(d[0], J, s, d[1], { color: CL[i % 5], ...d[2] }); });

// Line 2: box line. Wide, easy to ride on, good for presses and slides.
[
  ['Wide Box', [[0, 0.02], [1.6, 0.45], [11, 0.45]], { w: 1.5, rideOn: true }],
  ['Butter Box', [[0, 0.02], [1.6, 0.4], [11, 0.4]], { w: 1.7, rideOn: true }],
  ['Dance Floor', [[0, 0.02], [1.8, 0.45], [12, 0.45]], { w: 3.0, rideOn: true }],
  ['Up Box', [[0, 0.02], [2, 0.5], [8.5, 1.4]], { w: 1.2, rideOn: true }],
  ['Battleship', [[0, 0.02], [4, 1.0], [9, 1.2], [13.5, 0.3]], { w: 1.1, rideOn: true }],
  ['Picnic Table', [[0, 0.85], [4.5, 0.85]], { w: 1.7, ramp: 0.8 }],
  ['Down Box', [[0, 0.7], [12, 0.3]], { w: 1.0, ramp: 0.6 }],
  ['Flat Down Box', [[0, 0.7], [5, 1.0], [13, 0.3]], { w: 1.0, ramp: 0.6 }],
  ['Launch Box', [[0, 0.02], [2, 0.45], [6, 0.9], [10.5, 2.2]], { w: 1.2, rideOn: true }],
  ['Skinny Box', [[0, 0.02], [1.6, 0.4], [16, 0.4]], { w: 0.5, rideOn: true }],
  ['Stair Box', [[0, 1.0], [4, 1.2], [5, 0.75], [9, 0.9], [10, 0.4], [14, 0.5]], { w: 1.0, ramp: 0.9 }],
  ['Rainbow Box', arc(12, 0.4, 0.9), { w: 0.9, ramp: 0.5 }],
  ['bonk', 'Twin Barrel'],
  ['Long Box', [[0, 0.02], [1.6, 0.42], [24, 0.42]], { w: 1.1, rideOn: true }],
  ['Kinked Box', [[0, 0.02], [2, 0.5], [7, 0.9], [12, 0.4], [17, 0.6]], { w: 1.0, rideOn: true }],
  ['Gap Box', [[0, 0.02], [1.6, 0.5], [6, 0.6]], { w: 1.2, rideOn: true, second: [[9.5, 0.55], [16, 0.45]] }],
  ['Up Down Box', [[0, 0.02], [2, 0.45], [7, 1.3], [12.5, 0.35]], { w: 1.1, rideOn: true }],
  ['Shoot-Out Box', [[0, 0.02], [2, 0.45], [8, 0.6], [13, 2.4]], { w: 1.0, rideOn: true }],
  ['Fat Tube', [[0, 0.6], [14, 0.4]], { kind: 'tube', w: 0.7, ramp: 0.6 }],
  ['Mailbox', [[0, 1.05], [9, 0.95]], { w: 0.4, ramp: 1.0 }],
  ['Flat Bar', [[0, 0.45], [15, 0.4]], { kind: 'rail', w: 0.32, ramp: 0.45 }],
  ['Dance Floor 2', [[0, 0.02], [1.8, 0.5], [15, 0.5]], { w: 3.4, rideOn: true }],
  ['Last Box', [[0, 0.02], [1.6, 0.42], [14, 0.42]], { w: 1.2, rideOn: true }],
].forEach((d, i) => {
  const s = 95 + i * 53, col = CL[(i + 2) % 5];
  if (d[0] === 'bonk') { addBonk(d[1], BX, s, col); return; }
  const o = { kind: 'box', color: col, ...d[2] };
  addRail(d[0], BX, s, d[1], o);
  if (o.second) addRail(d[0], BX, s, o.second, { ...o, rideOn: false, part: true });
});

// Line 3: kicker line, growing in size
const kick = (name, x, s, H, w, v, big) => kicker(name, x, s, H, 6.5 + 1.6 * H, (big ? 2.9 : 2.6) * H + (big ? 3 : 2.4), 4.5 * H + 5, w, v);
[['Kicker 1', 95, 1.5], ['Kicker 2', 205, 1.9], ['Kicker 3', 325, 2.3], ['Kicker 4', 455, 2.7], ['Kicker 5', 595, 3.0], ['Kicker 6', 740, 3.2], ['Kicker 7', 885, 3.4], ['Kicker 8', 1035, 3.6], ['Money Booter', 1190, 3.8]]
  .forEach(([n, s, H], i) => kick(n, K, s, H, 8 + Math.min(2, i * 0.4), 15.5 + i * 0.5));
addRail('Closer Rail', K, 1322, [[0, 0.6], [14, 0.3]], { ramp: 0.5, color: C.mint });

// Line 4: pro line. Big tables, long landings, then two heavy rails.
roller(PR, 70, 0.8, 10, 10); roller(PR, 84, 0.8, 10, 10);
[['Pro Kicker 1', 175, 3.6], ['Pro Kicker 2', 335, 4.1], ['Pro Kicker 3', 505, 4.5], ['Pro Kicker 4', 685, 4.9], ['Pro Kicker 5', 870, 5.2], ['The Monster', 1060, 5.6]]
  .forEach(([n, s, H]) => kick(n, PR, s, H, 12, 19.5, true));
addRail('Pro Down Flat Down', PR, 1235, [[0, 1.5], [6, 1.2], [12, 1.7], [20, 0.3]], { ramp: 1.4, v: 15, color: C.coral });
addRail('Pro Long Tube', PR, 1310, [[0, 0.9], [24, 0.5]], { kind: 'tube', w: 0.36, ramp: 0.9, v: 15, color: C.yellow });

// Line 5: pipe line. Easy features, a long halfpipe, more hits, a mini pipe.
roller(PL, 72, 0.7, 9, 7); roller(PL, 84, 0.7, 9, 7); roller(PL, 96, 0.7, 9, 7);
feats.push({ name: 'Rollers', x: PL, s: 72, spawnV: 12 });
kick('Medium Kicker', PL, 150, 1.3, 6, 15);
addRail('Pipe Box', PL, 215, [[0, 0.02], [1.6, 0.4], [11, 0.4]], { kind: 'box', w: 1.6, rideOn: true, color: C.yellow });
kick('Hip Jump', PL, 275, 1.8, 6, 16);
addRail('Pipe Rail', PL, 345, [[0, 0.36], [13, 0.36]], { color: C.cyan });
export const PIPE = { type: 'pipe', x: PL, fb: 3.4, ww: 5, deck: 3, bank: 4, H: 4, taper: 14, s0: 410, s1: 610 };
export const PIPE2 = { type: 'pipe', x: PL, fb: 3.0, ww: 4, deck: 3, bank: 4, H: 3, taper: 12, s0: 900, s1: 1030 };
export const PIPES = [PIPE, PIPE2];
heightFeats.push(PIPE, PIPE2);
feats.push({ name: 'Halfpipe', x: PL, s: 418, spawnV: 14 });
kick('Exit Kicker', PL, 665, 1.7, 6, 16);
roller(PL, 742, 0.8, 9, 7); roller(PL, 754, 0.8, 9, 7); roller(PL, 766, 0.8, 9, 7);
feats.push({ name: 'Rollers 2', x: PL, s: 742, spawnV: 13 });
addRail('Quarter Box', PL, 820, [[0, 0.02], [1.6, 0.45], [12, 0.45]], { kind: 'box', w: 1.3, rideOn: true, color: C.violet });
feats.push({ name: 'Mini Pipe', x: PL, s: 908, spawnV: 14 });
kick('Step Down', PL, 1085, 2.0, 6, 16);
addRail('Pipe Down Rail', PL, 1165, [[0, 0.6], [14, 0.3]], { ramp: 0.5, color: C.mint });
kick('Last Kicker', PL, 1235, 2.4, 7, 17);
addRail('Final Box', PL, 1318, [[0, 0.02], [1.6, 0.42], [12, 0.42]], { kind: 'box', w: 1.2, rideOn: true, color: C.coral });

feats.sort((a, b) => a.s - b.s);

// ---------- scenery ----------
function merge(list) {
  let n = 0;
  const gs = list.map(([g, c]) => { const ng = g.index ? g.toNonIndexed() : g; n += ng.attributes.position.count; return [ng, new THREE.Color(c)]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c] of gs) {
    const cnt = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    const own = g.attributes.color;
    for (let i = 0; i < cnt; i++) {
      col[(o + i) * 3] = own ? own.array[i * 3] : c.r; col[(o + i) * 3 + 1] = own ? own.array[i * 3 + 1] : c.g; col[(o + i) * 3 + 2] = own ? own.array[i * 3 + 2] : c.b;
    }
    o += cnt;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
function boxAt(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  g.applyMatrix4(_m.compose(new THREE.Vector3(x, y, z), _q, _one));
  return g;
}
function along(g, a, b, axis, drop) {
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  _q.setFromUnitVectors(axis, dir);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5); mid.y -= drop;
  g.applyMatrix4(_m.compose(mid, _q, _one));
  return g;
}

function snowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#f3f7fb'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 32; i++) { g.fillStyle = `rgba(150,180,215,${0.10 + 0.12 * ((i * 7) % 3) / 2})`; g.fillRect(i * 8 + 1, 0, 2, 256); }
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(140,172,212,0.13)'; g.fillRect(0, i * 64 + 6, 256, 5); }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(120,155,200,${0.10 + rnd() * 0.18})`; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 10, 1 + rnd() * 2); }
  for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function bannerMesh(text, w, h, bg, fg, accent) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = accent; g.beginPath(); g.moveTo(0, c.height); g.lineTo(60, c.height); g.lineTo(110, 0); g.lineTo(50, 0); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(c.width - 110, c.height); g.lineTo(c.width - 50, c.height); g.lineTo(c.width, 0); g.lineTo(c.width - 60, 0); g.closePath(); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = Math.round(c.height * 0.62); g.font = `italic 900 ${px}px ${FONT}`;
  while (g.measureText(text).width > c.width - 150 && px > 10) { px -= 2; g.font = `italic 900 ${px}px ${FONT}`; }
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
}

export function buildPark(scene) {
  // --- snow surface ---
  const xs = [127, 87, 57, 37, 23, 13, 7, 3].map(d => -HALF_W - d);
  const px0 = PIPE.x - 16.5, px1 = PIPE.x + 16.5;
  for (let x = -HALF_W; x < px0 - 0.1; x += 1.5) xs.push(+x.toFixed(2));
  for (let x = px0; x <= px1 + 0.01; x += 0.8) xs.push(+x.toFixed(2));
  for (let x = px1 + 1.2; x < HALF_W + 0.9; x += 1.2) xs.push(+x.toFixed(2));
  xs.push(...[2.2, 5, 9, 15, 25, 39, 59, 89, 129].map(d => HALF_W + d));
  const rowSet = new Set();
  for (let s = -40; s <= FINISH + 100; s += 4) rowSet.add(s);
  for (const f of heightFeats) {
    const step = f.type === 'pipe' ? 2 : f.type === 'kicker' && !f.mini ? 1.5 : 1;
    for (let s = Math.floor(f.s0) - 1; s <= f.s1 + 1; s += step) rowSet.add(s);
    if (f.type === 'kicker') { rowSet.add(+(f.s + f.Lr - 0.02).toFixed(2)); rowSet.add(+(f.s + f.Lr + 0.03).toFixed(2)); if (!f.mini) rowSet.add(+(f.s + f.Lr + f.D).toFixed(2)); }
  }
  const ss = [...rowSet].sort((a, b) => a - b);
  const nx = xs.length, ns = ss.length;
  const pos = new Float32Array(nx * ns * 3), uv = new Float32Array(nx * ns * 2);
  for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], z = -ss[j];
    pos[k * 3] = x; pos[k * 3 + 1] = groundH(x, z); pos[k * 3 + 2] = z;
    uv[k * 2] = x / 5; uv[k * 2 + 1] = ss[j] / 5;
  }
  const idx = new Uint32Array((nx - 1) * (ns - 1) * 6); let o = 0;
  for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[o++] = a; idx[o++] = b; idx[o++] = c; idx[o++] = b; idx[o++] = d; idx[o++] = c;
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(new THREE.BufferAttribute(idx, 1));
  tg.computeVertexNormals();
  const snow = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ map: snowTexture() }));
  snow.matrixAutoUpdate = false;
  scene.add(snow);

  // --- painted lines on the snow (lips, start, finish) ---
  const decals = [];
  const gq = (x0, x1, sA, sB, color) => {
    const g = new THREE.BufferGeometry(); const n = Math.max(1, Math.round((x1 - x0) / 1.25)); const p = [];
    for (let i = 0; i < n; i++) {
      const xa = x0 + (x1 - x0) * i / n, xb = x0 + (x1 - x0) * (i + 1) / n;
      const v = (x, s) => [x, groundH(x, -s) + 0.04, -s];
      p.push(...v(xa, sA), ...v(xb, sA), ...v(xa, sB), ...v(xb, sA), ...v(xb, sB), ...v(xa, sB));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
    decals.push([g, color]);
  };
  for (const f of heightFeats) if (f.type === 'kicker') gq(f.x - f.w / 2, f.x + f.w / 2, f.s + f.Lr - 0.5, f.s + f.Lr - 0.12, f.mini ? '#ff5a4d' : '#1f6bff');
  gq(-HALF_W + 2, HALF_W - 2, 0.2, 0.6, '#1f6bff');
  gq(-HALF_W + 2, HALF_W - 2, FINISH, FINISH + 0.8, '#ff5a4d');
  for (const PP of PIPES) for (const sgn of [-1, 1]) gq(PP.x + sgn * (PP.fb + PP.ww) - 0.2, PP.x + sgn * (PP.fb + PP.ww) + 0.2, PP.s0 + PP.taper, PP.s1 - PP.taper, '#1f6bff');
  const decalMesh = new THREE.Mesh(merge(decals), new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  scene.add(decalMesh);

  // --- props: rails, boxes, barrels, fence posts, lift pylons, hut ---
  const props = [];
  const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  const STEEL = '#3a4250';
  for (const r of rails) {
    for (const g of r.segs) {
      if (r.kind === 'box') {
        props.push([along(new THREE.BoxGeometry(r.w, 0.06, g.len), g.a, g.b, Z, 0.03), '#e9eef5']);
        props.push([along(new THREE.BoxGeometry(r.w - 0.04, 0.3, g.len), g.a, g.b, Z, 0.21), r.color]);
      } else if (r.kind === 'tube') {
        props.push([along(new THREE.CylinderGeometry(r.w / 2, r.w / 2, g.len, 8), g.a, g.b, Y, r.w / 2), r.color]);
      } else {
        props.push([along(new THREE.BoxGeometry(Math.max(0.1, r.w), 0.1, g.len + 0.05), g.a, g.b, Z, 0.05), r.color]);
      }
    }
    for (const p of r.P) {
      const gy = groundH(p.x, p.z), h = p.y - gy - 0.05;
      if (h < 0.15) continue;
      if (r.kind === 'box') { for (const sx of [-1, 1]) props.push([boxAt(0.1, h, 0.1, p.x + sx * (r.w / 2 - 0.1), gy + h / 2 - 0.1, p.z), STEEL]); }
      else props.push([boxAt(0.09, h, 0.09, p.x, gy + h / 2 - 0.05, p.z), STEEL]);
    }
  }
  for (const b of bonks) {
    const gy = groundH(b.x, -b.s), h = b.top - gy;
    const cyl = new THREE.CylinderGeometry(0.36, 0.36, h, 10); cyl.translate(b.x, gy + h / 2, -b.s); props.push([cyl, b.color]);
    for (const f of [0.3, 0.7]) { const band = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 10); band.translate(b.x, gy + h * f, -b.s); props.push([band, '#f4f6fa']); }
  }
  // fences
  const FX = HALF_W + 1.2;
  const netPos = [];
  for (const sgn of [-1, 1]) for (let s = -30; s < FINISH + 70; s += 10) {
    const x = sgn * FX, y0 = groundH(x, -s), y1 = groundH(x, -(s + 10));
    props.push([boxAt(0.09, 1.3, 0.09, x, y0 + 0.6, -s), '#2b3340']);
    netPos.push(x, y0 + 0.15, -s, x, y1 + 0.15, -(s + 10), x, y0 + 1.15, -s, x, y1 + 0.15, -(s + 10), x, y1 + 1.15, -(s + 10), x, y0 + 1.15, -s);
  }
  const netG = new THREE.BufferGeometry(); netG.setAttribute('position', new THREE.Float32BufferAttribute(netPos, 3));
  scene.add(new THREE.Mesh(netG, new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })));
  // chairlift alongside the park
  const LX = -HALF_W - 10, towers = [];
  for (let s = -20; s <= FINISH + 60; s += 78) {
    const y = groundH(LX, -s);
    props.push([boxAt(0.55, 10, 0.55, LX, y + 5, -s), '#56606e']);
    props.push([boxAt(4.2, 0.35, 0.5, LX, y + 10, -s), '#56606e']);
    towers.push(new THREE.Vector3(LX, y + 10, -s));
  }
  for (const off of [-1.8, 1.8]) {
    const lg = new THREE.BufferGeometry().setFromPoints(towers.map(t => new THREE.Vector3(t.x + off, t.y - 0.1, t.z)));
    scene.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x2b3340 })));
  }
  // lift stations and a hut at the bottom
  const HS = FINISH + 45, yb = groundH(-30, -HS), yt = groundH(LX, 22);
  props.push([boxAt(9, 3.2, 6, -30, yb + 1.6, -HS), '#7a5236']);
  props.push([boxAt(10, 0.5, 7, -30, yb + 3.4, -HS), '#f4f6fa']);
  props.push([boxAt(6, 3.5, 8, LX, groundH(LX, -(HS + 20)) + 1.75, -(HS + 20)), '#2f3947']);
  props.push([boxAt(6, 3.5, 8, LX, yt + 1.75, 22), '#2f3947']);
  // start gate and finish arch posts
  for (const [s, hw] of [[-1, 9], [FINISH, 14]]) for (const sx of [-1, 1]) props.push([boxAt(0.35, 6, 0.35, sx * hw, groundH(sx * hw, -s) + 3, -s), '#1b2536']);
  const propMesh = new THREE.Mesh(merge(props), new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(propMesh);

  // chairs
  const chairG = merge([[boxAt(1.9, 0.12, 0.6, 0, -2.6, 0), '#20293a'], [boxAt(1.9, 0.7, 0.1, 0, -2.25, 0.3), '#19c3ff'], [boxAt(0.08, 2.4, 0.08, 0, -1.2, 0), '#56606e']]);
  const NCH = 26, chairs = new THREE.InstancedMesh(chairG, new THREE.MeshLambertMaterial({ vertexColors: true }), NCH);
  chairs.frustumCulled = false; scene.add(chairs);
  const cableY = s => { // interpolate tower heights
    const t = (s + 20) / 78, i = Math.max(0, Math.min(towers.length - 2, Math.floor(t))), f = t - i;
    return towers[i].y + (towers[i + 1].y - towers[i].y) * f;
  };

  // --- banners (own texts, no brands) ---
  const B = (text, w, h, x, s, lift, rotY, bg = '#0b1830', fg = '#ffffff', acc = '#19c3ff') => {
    const m = bannerMesh(text, w, h, bg, fg, acc);
    m.position.set(x, groundH(x, -s) + lift, -s); m.rotation.y = rotY; scene.add(m); return m;
  };
  B('KUBA: PARK LAPS', 18, 2.6, 0, -1, 5.2, 0);
  B('FINISH', 24, 3, 0, FINISH, 5.6, 0, '#ff5a4d', '#ffffff', '#0b1830');
  B('RAIL LINE', 6, 1.2, J, 40, 3.4, 0, '#ffd23f', '#0b1830', '#0b1830');
  B('BOX LINE', 6, 1.2, BX, 46, 3.4, 0, '#2ee6a6', '#0b1830', '#0b1830');
  B('KICKER LINE', 7, 1.2, K, 52, 3.6, 0, '#19c3ff', '#0b1830', '#0b1830');
  B('PRO LINE', 9, 1.6, PR, 46, 4.2, 0, '#0b1830', '#ffd23f', '#ff5a4d');
  B('PIPE LINE', 6, 1.2, PL, 40, 3.4, 0, '#ff5a4d', '#ffffff', '#0b1830');
  const side = ['SEND IT', 'LAPS ALL DAY', 'ONE MORE LAP', 'KUBA WAS HERE', 'STAY LOW, GO BIG', 'POP. SPIN. STOMP.', 'PRO LINE ONLY IF YOU MEAN IT', 'FIVE LINES, ONE PARK', 'KEEP IT ROLLING', 'STYLE FIRST', 'HALFWAY THERE', 'LAST HITS', 'ALMOST HOME'];
  side.forEach((t, i) => {
    const sgn = i % 2 ? 1 : -1, s = 110 + i * 100;
    B(t, 9, 1.3, sgn * (HALF_W + 0.9), s, 1.0, -sgn * Math.PI / 2, i % 3 === 0 ? '#0b1830' : (i % 3 === 1 ? '#ffd23f' : '#19c3ff'), i % 3 === 0 ? '#ffffff' : '#0b1830', i % 3 === 0 ? '#ff5a4d' : '#0b1830');
  });
  B('CHILL HUT', 6, 1, -30, HS - 3.1, 2.4, 0, '#0b1830', '#ffd23f', '#19c3ff');

  // --- trees ---
  const cone = (r, h, y, c) => { const g = new THREE.ConeGeometry(r, h, 6); g.translate(0, y, 0); return [g, c]; };
  const treeG = merge([cone(1.7, 3.6, 2.6, '#1f4d3a'), cone(1.3, 3, 4.6, '#2a5f47'), cone(0.85, 2.3, 6.3, '#e8f1f6'), [boxAt(0.35, 1.2, 0.35, 0, 0.5, 0), '#4a3626']]);
  const NT = 420, trees = new THREE.InstancedMesh(treeG, new THREE.MeshLambertMaterial({ vertexColors: true }), NT);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d = new THREE.Object3D();
  for (let i = 0; i < NT; i++) {
    let x, s;
    do { x = (rnd() < 0.5 ? -1 : 1) * (HALF_W + 7 + Math.pow(rnd(), 1.4) * 105); s = -80 + rnd() * (FINISH + 230); } while (x > LX - 5 && x < LX + 5);
    d.position.set(x, groundH(x, -s) - 0.2, -s); const sc = 0.8 + rnd() * 1.1; d.scale.set(sc, sc * (0.9 + rnd() * 0.4), sc); d.rotation.y = rnd() * 6; d.updateMatrix();
    trees.setMatrixAt(i, d.matrix);
  }
  scene.add(trees);

  // --- mountains and sky ---
  const mts = [];
  const spots = [[-650, -200, 440, 340, -190], [-800, -820, 580, 480, -330], [-760, -1650, 620, 560, -520], [-330, -2700, 760, 640, -620], [420, -2500, 640, 560, -600], [820, -1700, 640, 560, -520], [840, -900, 620, 500, -340], [680, -150, 450, 350, -190], [-150, 640, 500, 330, -170], [540, 580, 520, 380, -170], [-720, 500, 520, 420, -170], [60, -3200, 900, 780, -660]];
  for (const [x, z, r, h, base] of spots) {
    const g = new THREE.ConeGeometry(r, h, 7, 4).toNonIndexed(); g.rotateY(x * 0.01); g.translate(x, h / 2 + base, z);
    const p = g.attributes.position, col = new Float32Array(p.count * 3); const yb2 = base;
    const rock = new THREE.Color('#6d7f97'), white = new THREE.Color('#f6f9fc'), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const ym = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3; const f = (ym - yb2) / h;
      tmp.copy(rock).lerp(white, sm((f - 0.18) / 0.3 + (Math.sin(i * 1.7) * 0.15)));
      for (let k = 0; k < 3; k++) { col[(i + k) * 3] = tmp.r; col[(i + k) * 3 + 1] = tmp.g; col[(i + k) * 3 + 2] = tmp.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    mts.push([g, '#ffffff']);
  }
  scene.add(new THREE.Mesh(merge(mts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const skyG = new THREE.SphereGeometry(2600, 20, 10).toNonIndexed(); const sp = skyG.attributes.position, sc = new Float32Array(sp.count * 3);
  const top = new THREE.Color('#3f8fe0'), hor = new THREE.Color('#d9ecfa'), t2 = new THREE.Color();
  for (let i = 0; i < sp.count; i++) { t2.copy(hor).lerp(top, sm(sp.getY(i) / 1500)); sc[i * 3] = t2.r; sc[i * 3 + 1] = t2.g; sc[i * 3 + 2] = t2.b; }
  skyG.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyG, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);

  return {
    sky,
    update(time) {
      for (let i = 0; i < NCH; i++) {
        const up = i % 2 === 0; const fr = (i / NCH + time * 0.012) % 1; const f = up ? 1 - fr : fr;
        const s = -15 + f * (FINISH + 70);
        d.position.set(LX + (up ? -1.8 : 1.8), cableY(s) - 0.1, -s); d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); d.updateMatrix();
        chairs.setMatrixAt(i, d.matrix);
      }
      chairs.instanceMatrix.needsUpdate = true;
    }
  };
}
