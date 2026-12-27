// KUBA: PARK LAPS. Game loop, physics, camera, HUD.
import * as THREE from './vendor/three.module.min.js';
import { groundH, buildPark, rails, bonks, feats, railAt, railPoint, PIPES, FINISH, HALF_W, SLOPE } from './park.js';
import { makeRider } from './rider.js';
import { input, on, initInput, pollInput } from './input.js';
import { initAudio, updateAudio, sfx, setMuted, isMuted, suspend } from './audio.js';
import { airTrick, railTrick, railOut, grabFromStick } from './tricks.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const G = 12, DT = 1 / 120, SPIN = 600, FLIP = 430, RAD = Math.PI / 180;
const fmt = n => Math.round(n).toLocaleString('en-US');

// ---------- renderer and scene ----------
const canvas = $('c');
const dpr = Math.min(window.devicePixelRatio || 1, 2);
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' }); }
catch (e) {
  // no 3D available (old browser, or graphics switched off): say so instead of a dead start screen
  const m = document.createElement('div');
  m.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;padding:24px;background:#0b1830;color:#fff;font:600 18px/1.4 system-ui,sans-serif;text-align:center';
  m.textContent = 'This game needs 3D graphics (WebGL). Please reload, or open it in another browser.';
  document.body.appendChild(m); throw e;
}
renderer.setPixelRatio(dpr);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd4e8f7, 240, 2300);
const camera = new THREE.PerspectiveCamera(80, 1, 0.3, 5000);
scene.add(new THREE.HemisphereLight(0xffffff, 0xa9c4e6, 1.9));
const sun = new THREE.DirectionalLight(0xfff1dc, 1.9); sun.position.set(-60, 120, 60); scene.add(sun);
const park = buildPark(scene);
const rider = makeRider(); scene.add(rider.root);

let baseFov = 80;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; baseFov = w >= h ? Math.min(78, 2 * Math.atan(Math.tan(52 * RAD) / (w / h)) / RAD) : 98; camera.fov = baseFov; camera.updateProjectionMatrix();
  document.body.classList.toggle('portrait', h > w);
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200)); resize();

// shadow blob, snow spray, board trail
const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b2f4d, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
scene.add(shadow);
const NP = 240, pPos = new Float32Array(NP * 3).fill(-9999), pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP); let pNext = 0;
const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.9, depthWrite: false }));
points.frustumCulled = false; scene.add(points);
function spray(x, y, z, vx, vy, vz, n, spread) {
  for (let i = 0; i < n; i++) {
    const k = pNext; pNext = (pNext + 1) % NP;
    pPos[k * 3] = x + (Math.random() - 0.5) * 0.5; pPos[k * 3 + 1] = y + 0.05; pPos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.5;
    pVel[k * 3] = vx + (Math.random() - 0.5) * spread; pVel[k * 3 + 1] = vy * (0.4 + Math.random()); pVel[k * 3 + 2] = vz + (Math.random() - 0.5) * spread;
    pLife[k] = 0.5 + Math.random() * 0.5;
  }
}
const NTR = 220, trail = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.66).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xa9c0db, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }), NTR);
trail.frustumCulled = false; scene.add(trail);
const trO = new THREE.Object3D(); let trNext = 0; const trLast = new THREE.Vector3(1e9, 0, 0);
function clearTrail() { trO.position.set(0, -9999, 0); trO.updateMatrix(); for (let i = 0; i < NTR; i++) trail.setMatrixAt(i, trO.matrix); trail.instanceMatrix.needsUpdate = true; trLast.set(1e9, 0, 0); }
clearTrail();

// ---------- game state ----------
const R = { mode: 'ground', p: new THREE.Vector3(), vel: new THREE.Vector3(), hdg: 0, v: 0, sw: false, charge: 0, crouching: false, air: null, rail: null, bailT: 0, lastFeat: null, landT: 9 };
const combo = { items: [], sum: 0, timer: 0 };
let state = 'menu', run = 0, best = 0, paused = false, doneT = 0, time = 0, acc = 0;
try { best = +localStorage.getItem('kubaParkLaps.best') || 0; } catch (e) { /* private mode */ }
const hud = { name: '', pts: '', cls: '', t: 0 };
const _g = { gx: 0, gz: 0 }, _v = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const alignQ = new THREE.Quaternion();
const vis = { spin: 0, flip: 0, xOff: 0, tumble: 0 };

function grad(x, z) { const e = 0.35; _g.gx = (groundH(x + e, z) - groundH(x - e, z)) / (2 * e); _g.gz = (groundH(x, z + e) - groundH(x, z - e)) / (2 * e); }

function placeAt(x, s, v) {
  R.mode = 'ground'; R.p.set(x, groundH(x, -s), -s); R.vel.set(0, 0, 0); R.hdg = 0; R.v = v; R.sw = false; R.charge = 0; R.crouching = false; R.air = null; R.rail = null;
  vis.spin = 0; vis.flip = 0; vis.xOff = 0; alignQ.identity(); camSnap = true; clearTrail();
}
function dropCombo() { combo.items.length = 0; combo.sum = 0; combo.timer = 0; }
function bank() {
  if (!combo.sum) { dropCombo(); return; }
  const mult = Math.min(10, combo.items.length), total = Math.round(combo.sum * mult);
  run += total; flash('Banked', '+' + fmt(total), 'bank', 1.6); sfx('bank');
  if (run > best) { best = run; try { localStorage.setItem('kubaParkLaps.best', String(best)); } catch (e) { /* ignore */ } }
  dropCombo();
}
function flash(name, pts, cls, t) { hud.name = name; hud.pts = pts; hud.cls = cls; hud.t = t; }
function addTrick(name, pts) {
  combo.items.push(name); combo.sum += pts; combo.timer = 8;
  flash(name, '+' + fmt(pts), 'land', 2.4); sfx('trick');
}
function restart() {
  if (state === 'menu') return;
  dropCombo(); run = 0; R.lastFeat = null; state = 'play'; doneT = 0; hud.t = 0;
  $('done').classList.add('hidden'); endIntro();
  placeAt(0, 4, 2);
}
function respawn() {
  if (state !== 'play') return;
  dropCombo(); flash('', '', '', 0);
  const f = R.lastFeat;
  if (f) placeAt(f.x, f.s - 26, f.spawnV); else placeAt(0, 4, 2);
}
function bail() {
  if (R.mode === 'rail') { const g = railPoint(R.rail.f, R.rail.u, _v); R.vel.copy(g.dir).multiplyScalar(R.v); }
  if (R.mode === 'ground') R.vel.set(Math.sin(R.hdg) * R.v, 0, -Math.cos(R.hdg) * R.v);
  R.mode = 'bail'; R.bailT = 1.5; R.air = null; R.rail = null; R.crouching = false; R.charge = 0;
  dropCombo(); flash('Bail', 'combo lost', 'bail', 1.5); sfx('bail');
  spray(R.p.x, R.p.y, R.p.z, R.vel.x * 0.3, 3, R.vel.z * 0.3, 40, 5);
}

// ---------- physics ----------
function crouchLogic(dt, ty = input.ty) {
  const down = ty < -0.45; let pop = 0;
  if (down) { R.crouching = true; R.charge = Math.min(1, R.charge + dt / 0.45); }
  else if (R.crouching) { R.crouching = false; pop = 2.8 + 2.6 * R.charge; if (ty > 0.3) pop *= 1.1; R.charge = 0; }
  return pop;
}
// what the trick stick asks for on a rail, by direction (0 = up, clockwise)
const SLIDES = [
  { k: -1, front: true, lip: true },                  // up: front lip
  { k: 1, front: true, lip: false, best: 'nose' },    // up + right: front nose
  { k: 1, front: true, lip: false },                  // right: front board
  { k: -1, front: true, lip: true, best: 'tail' },    // down + right: front tail
  { k: 1, front: false, lip: true },                  // down: back lip
  { k: 1, front: false, lip: true, best: 'tail' },    // down + left: back tail
  { k: -1, front: false, lip: false },                // left: back board
  { k: -1, front: false, lip: false, best: 'nose' },  // up + left: back nose
];
// the sideways board angle (in quarter turns) that fits what was spun so far
// past 135 degrees of spin it carries on to 270, past 315 to 450
function sideK(tot, want) { const m = Math.abs(tot); return m < 45 ? want.k : Math.sign(tot) * (2 * Math.ceil((m / 90 - 1.5) / 2) + 1); }
function newAir(o) {
  R.air = Object.assign({ t: 0, spin: 0, flip: 0, spinRate: 0, flipRate: 0, grabs: [], grabCur: null, grabT: 0, grabHold: 0, base: 0, fromRail: null, popped: false, takeX: R.p.x, usedSpin: false, prevY: R.p.y, bonk: false, carried: R.crouching, grabLock: R.crouching, yaw0: R.hdg }, o);
  R.mode = 'air';
}

function stepGround(dt) {
  const x = R.p.x, z = R.p.z;
  grad(x, z);
  const turn = 2.0 * (0.55 + 0.45 * Math.min(1, R.v / 7));
  R.hdg += input.steer * turn * dt * (R.crouching ? 0.7 : 1);
  const inv = 1 / Math.sqrt(1 + _g.gx * _g.gx + _g.gz * _g.gz);
  const aLat = -G * (_g.gx * Math.cos(R.hdg) + _g.gz * Math.sin(R.hdg)) * inv;
  R.hdg += 0.5 * aLat / Math.max(R.v, 2.5) * dt;
  R.hdg = clamp(R.hdg, -1.5, 1.5);
  const dirx = Math.sin(R.hdg), dirz = -Math.cos(R.hdg);
  // slope behind the board along the direction of travel (never looks past a lip)
  const e = Math.max(R.v * dt, 0.03);
  const d = (R.p.y - groundH(x - dirx * e, z - dirz * e)) / e;
  const cs = 1 / Math.sqrt(1 + d * d);
  const pop = crouchLogic(dt);
  if (pop) {
    R.vel.set(dirx * cs * R.v, d * cs * R.v + pop, dirz * cs * R.v);
    newAir({ popped: true }); sfx('pop'); spray(x, R.p.y, z, 0, 2, 0, 8, 3);
    return;
  }
  const braking = state === 'done' ? 1 : input.brake;
  let a = -G * d * cs - 0.0062 * R.v * R.v - 0.2 - braking * 9 - Math.abs(input.steer) * 0.9;
  R.v = Math.max(0, R.v + a * dt);
  if (R.v < 0.6 && braking < 0.2 && state === 'play') R.v = 0.6;   // never fully stuck
  const step = R.v * dt * cs;
  let nx = x + dirx * step, nz = z + dirz * step;
  if (Math.abs(nx) > HALF_W - 1) { nx = Math.sign(nx) * (HALF_W - 1); R.hdg *= 0.92; }
  if (nz < -(FINISH + 90)) { nz = -(FINISH + 90); R.v = 0; }
  const hN = groundH(nx, nz), yTan = R.p.y + d * step;
  if (step > 1e-6 && yTan - hN > G * dt * dt) {
    R.vel.set(dirx * cs * R.v, d * cs * R.v, dirz * cs * R.v);
    R.p.set(nx, yTan, nz);
    // halfpipe: send the rider back into the pipe instead of out onto the deck
    const s = -nz;
    for (const PIPE of PIPES) { const dx = nx - PIPE.x; if (s > PIPE.s0 + 3 && s < PIPE.s1 - 3 && Math.abs(dx) > PIPE.fb + PIPE.ww - 1 && Math.abs(dx) < PIPE.fb + PIPE.ww + 1 && R.vel.x * dx > 0 && R.vel.y > 2) R.vel.x = -Math.sign(dx) * 1.6; }
    newAir({});
    return;
  }
  R.p.set(nx, hN, nz);
  // ride-on boxes
  for (const f of rails) {
    if (!f.rideOn) continue;
    const sl = -nz - f.s;
    if (sl >= 0 && sl < 1.3 && Math.abs(nx - f.x) < f.w / 2 + 0.3 && R.v > 3 && Math.abs(R.hdg) < 0.7) { snapRail(f, sl, null); return; }
  }
}

function snapRail(f, sl, a) {
  if (a && a.fromRail) scoreRail(a, false);
  const at = railAt(f, sl);
  const tot = a ? a.base + a.spin : 0;
  const k = Math.round(tot / 90);
  const dxT = a ? f.x - a.takeX : 0;
  const hv = a ? Math.hypot(R.vel.x, R.vel.z) : R.v;
  vis.xOff = R.p.x - f.x;
  const w = a && a.want;
  R.rail = { f, u: at.u, k: w ? sideK(tot, w) : k, side: Math.abs(dxT) > 0.3 ? Math.sign(dxT) : 0, sw: R.sw, dist: 0, best: (w && w.best) || null, pre: (w && w.best) || null, cur: null, hold: { nose: 0, tail: 0 }, t: 0, frontO: w ? w.front : null, lipO: w ? w.lip : null, lock: !!w };
  R.v = Math.max(5, hv); R.hdg = 0; R.mode = 'rail'; R.air = null;
  R.crouching = false; R.charge = 0;
  railPoint(f, at.u, R.p);
  sfx('railOn');
}
function exitRail(vy) {
  const r = R.rail, g = railPoint(r.f, Math.min(r.u, r.f.len), R.p);
  R.vel.copy(g.dir).multiplyScalar(R.v); R.vel.y += vy; R.hdg = 0;
  R.crouching = false;
  newAir({ base: r.k * 90, fromRail: r, popped: true, takeX: R.p.x });
  R.rail = null;
}
function stepRail(dt) {
  const r = R.rail, f = r.f;
  const g = railPoint(f, r.u, _v);
  R.v = Math.max(4, R.v + (-G * g.dir.y - 0.3 - input.brake * 3) * dt);
  r.u += R.v * dt; r.dist += R.v * dt; r.t += dt;
  if (r.lock && Math.hypot(input.tx, input.ty) < 0.3) r.lock = false;   // arrow from the air still held
  const ty = r.lock ? 0 : input.ty;
  const pr = ty > 0.45 ? 'nose' : ty < -0.45 ? 'tail' : null;
  if (pr) { r.hold[pr] += dt; if (r.hold[pr] > 0.18) { r.best = pr; r.pre = pr; } }
  r.cur = pr || r.pre;
  const pop = crouchLogic(dt, ty);
  if (pop) { sfx('pop'); exitRail(pop * 0.85); return; }
  if (r.u >= f.len) { exitRail(3.1); return; }
  railPoint(f, r.u, R.p);
}

function scoreRail(a, landSw) {
  const r = a.fromRail, base = railTrick(r), out = railOut(r, a, landSw);
  addTrick(base.name + out.suffix, base.pts + out.pts);
}

function stepAir(dt) {
  const a = R.air; a.t += dt; a.prevY = R.p.y;
  R.vel.y -= G * dt;
  R.p.addScaledVector(R.vel, dt);
  if (Math.abs(R.p.x) > HALF_W - 1) { R.p.x = Math.sign(R.p.x) * (HALF_W - 1); R.vel.x = 0; }
  // late pop: crouch was still held when the snow dropped away
  if (a.carried) {
    if (input.ty > -0.45) { if (a.t < 0.2) { R.vel.y += (2.8 + 2.6 * R.charge) * 0.8; a.popped = true; sfx('pop'); } a.carried = false; R.crouching = false; R.charge = 0; }
    else if (a.t > 0.2) { a.carried = false; R.crouching = false; R.charge = 0; }
  }
  // a rail coming up: the trick stick picks how the board goes on (instead of a grab)
  let target = null;
  for (const f of rails) {
    const sl = -R.p.z - f.s;
    if (sl < -16 || sl > f.dsEnd - 0.25 || Math.abs(R.p.x - f.x) > 3) continue;
    if (a.fromRail && a.fromRail.f === f) continue;
    target = f; break;
  }
  if (a.grabLock && Math.hypot(input.tx, input.ty) < 0.3) a.grabLock = false;
  if (target && !a.grabLock && a.t > 0.05 && Math.hypot(input.tx, input.ty) > 0.55) {
    // eight directions. 0 = up, then clockwise in steps of 45 degrees
    const sec = ((Math.round(Math.atan2(input.tx, input.ty) / (Math.PI / 4)) % 8) + 8) % 8;
    const d = a.wantSec == null ? 9 : Math.min((sec - a.wantSec + 8) % 8, (a.wantSec - sec + 8) % 8);
    // a diagonal stays chosen while one of its two keys is still down
    if (!(a.wantSec % 2 === 1 && sec % 2 === 0 && d === 1)) { a.wantSec = sec; a.want = SLIDES[sec]; }
  } else if (Math.hypot(input.tx, input.ty) < 0.3) a.wantSec = null;
  // spin, flip
  const boost = a.fromRail ? 1.45 : target ? 1.3 : 1;   // spins onto and off rails turn faster
  const sTarget = input.steer * SPIN * boost;
  a.spinRate += (sTarget - a.spinRate) * (1 - Math.exp(-(Math.abs(input.steer) > 0.2 ? 14 : 9) * dt));
  if (Math.abs(input.steer) > 0.3) a.usedSpin = true;
  if (a.fromRail && !a.usedSpin) {
    // no input after a rail: square the board up by itself
    const tot = a.base + a.spin; let target = Math.round(tot / 180) * 180;
    if (Math.abs(Math.round(a.base / 90)) % 2 === 1) target = Math.round(a.base / 360) * 360;
    const diff = target - tot; a.spin += clamp(diff, -480 * dt, 480 * dt);
  } else if (a.want && Math.abs(input.steer) < 0.3) {
    // turn the board to the chosen position
    const tot = a.base + a.spin, goal = sideK(tot, a.want) * 90;
    a.spin += clamp(goal - tot, -620 * dt, 620 * dt); a.spinRate = 0;
  } else if (target && !a.fromRail && Math.abs(input.steer) < 0.3 && Math.abs(a.base + a.spin) > 45) {
    // spin key released before a rail: settle on the nearest quarter turn
    const tot = a.base + a.spin; a.spin += clamp(Math.round(tot / 90) * 90 - tot, -620 * dt, 620 * dt); a.spinRate = 0;
  } else a.spin = clamp(a.spin + a.spinRate * dt, -1300, 1300);
  const fTarget = a.t > 0.08 ? input.flip * FLIP : 0;
  a.flipRate += (fTarget - a.flipRate) * (1 - Math.exp(-(Math.abs(input.flip) > 0.2 ? 12 : 7) * dt));
  a.flip += a.flipRate * dt;
  // grabs
  const gname = (a.grabLock || a.t < 0.1 || target || a.want) ? null : grabFromStick(input.tx, input.ty);
  if (gname) {
    if (a.grabCur !== gname) { a.grabCur = gname; a.grabT = 0; }
    a.grabT += dt;
    if (a.grabT > 0.12) { if (!a.grabs.includes(gname) && a.grabs.length < 3) a.grabs.push(gname); a.grabHold += dt; }
  } else a.grabCur = null;
  // bonks
  if (!a.bonk) for (const b of bonks) {
    if (Math.abs(-R.p.z - b.s) < 1.0 && Math.abs(R.p.x - b.x) < 1.1 && R.p.y > b.top - 0.35 && R.p.y < b.top + 1.3) { a.bonk = true; sfx('bonk'); R.vel.y = Math.max(R.vel.y, 2.2); }
  }
  // rails
  if (R.vel.y < 2.5 && -R.vel.z > 2) for (const f of rails) {
    const sl = -R.p.z - f.s;
    if (sl < 0 || sl > f.dsEnd - 0.25 || Math.abs(R.p.x - f.x) > f.tol) continue;
    if (a.fromRail && a.fromRail.f === f && a.t < 0.35) continue;   // just left this rail
    const at = railAt(f, sl);
    if (R.p.y > at.y && R.p.y < at.y + 0.8 && R.vel.y < 1.5) R.vel.y -= 16 * dt;   // gentle pull onto the rail
    if (R.p.y <= at.y + 0.04 && a.prevY >= at.y - 0.4) {
      const fl = Math.abs(a.flip) % 360;
      if (Math.min(fl, 360 - fl) > 125) { bail(); return; }
      snapRail(f, sl, a); return;
    }
  }
  // snow
  const h = groundH(R.p.x, R.p.z);
  if (R.p.y <= h) land(h);
}

function land(h) {
  const a = R.air;
  grad(R.p.x, R.p.z);
  _n.set(-_g.gx, 1, -_g.gz).normalize();
  const vn = R.vel.dot(_n);
  _v.copy(R.vel).addScaledVector(_n, -vn);
  R.p.y = h;
  R.v = _v.length();
  R.hdg = clamp(Math.atan2(_v.x, -_v.z), -1.5, 1.5);
  const tot = a.base + a.spin, n180 = Math.round(tot / 180), off = Math.abs(tot - n180 * 180);
  const fl = Math.abs(a.flip) % 360, flOff = Math.min(fl, 360 - fl);
  const tiny = a.t < 0.14 && !a.popped && !a.fromRail;
  if (!tiny) R.landT = 0;
  if (!tiny && flOff > 125) { R.vel.copy(_v); bail(); return; }
  if (n180 % 2 !== 0) R.sw = !R.sw;
  R.mode = 'ground'; R.air = null;
  if (tiny) return;
  if (a.fromRail) scoreRail(a, R.sw);
  else { const tr = airTrick(a, R.sw !== (n180 % 2 !== 0), false); if (tr && tr.name) addTrick(tr.name + (off > 60 ? ' (sketchy)' : ''), off > 60 ? Math.round(tr.pts * 0.6 / 10) * 10 : tr.pts); }
  const hard = clamp((-vn - 5) / 14, 0, 1);
  R.v *= 1 - 0.25 * hard;
  sfx('land', 0.4 + 0.6 * hard);
  spray(R.p.x, R.p.y, R.p.z, _v.x * 0.2, 2 + 3 * hard, _v.z * 0.2, 10 + Math.round(26 * hard), 4);
  camKick = 0.25 * hard;
}

function stepBail(dt) {
  R.bailT -= dt;
  const sp = Math.exp(-1.6 * dt); R.vel.x *= sp; R.vel.z *= sp;
  R.vel.y -= G * dt;
  R.p.addScaledVector(R.vel, dt);
  R.p.x = clamp(R.p.x, -HALF_W + 1, HALF_W - 1);
  const h = groundH(R.p.x, R.p.z);
  if (R.p.y <= h) { R.p.y = h; R.vel.y = 0; }
  if (R.bailT <= 0) {
    const v = Math.max(5, Math.hypot(R.vel.x, R.vel.z));
    R.mode = 'ground'; R.hdg = 0; R.v = v; R.sw = false; R.p.y = h; vis.spin = 0; vis.flip = 0;
  }
}

function step(dt) {
  if (R.mode === 'ground') stepGround(dt);
  else if (R.mode === 'air') stepAir(dt);
  else if (R.mode === 'rail') stepRail(dt);
  else stepBail(dt);
  R.landT += dt;
  const s = -R.p.z;
  // remember the last feature for respawns
  for (const f of feats) { if (f.s - 26 > s) break; if (s < f.s + 70 && Math.abs(R.p.x - f.x) < 6.5) R.lastFeat = f; }
  if (R.mode === 'ground' && combo.timer > 0) { combo.timer -= dt; if (combo.timer <= 0) bank(); }
  if (state === 'play' && s >= FINISH && R.mode !== 'air' && R.mode !== 'rail') { state = 'done'; doneT = 0; bank(); }
}

// ---------- visuals ----------
let camSnap = true, camYaw = 0, camKick = 0, camY = 0; const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function lerpAngle(a, b, t) { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return a + d * t; }

function updateVisuals(dt) {
  const a = R.air, r = R.rail;
  // orientation
  let travel = R.hdg, spinT = (R.sw ? 180 : 0), flipT = 0, press = 0, perp = false;
  if (R.mode === 'air') { travel = a.yaw0; spinT += a.base + a.spin; flipT = a.flip; _n.set(0, 1, 0); }
  else if (R.mode === 'rail') {
    const g = railPoint(r.f, r.u, _v); travel = 0; spinT = (r.sw ? 180 : 0) + r.k * 90;
    _n.copy(UP).addScaledVector(g.dir, -g.dir.y).normalize();
    perp = Math.abs(r.k) % 2 === 1; press = r.cur === 'nose' ? 1 : r.cur === 'tail' ? -1 : 0;
  } else { grad(R.p.x, R.p.z); _n.set(-_g.gx, 1, -_g.gz).normalize(); }
  _q.setFromUnitVectors(UP, _n);
  alignQ.slerp(_q, 1 - Math.exp(-(R.mode === 'air' ? 5 : 16) * dt));
  let bailAmt = 0;
  if (R.mode === 'bail') { vis.tumble += dt * 520 * clamp(R.bailT / 1.5, 0.15, 1); flipT = vis.tumble; bailAmt = 1; travel = Math.atan2(R.vel.x, -R.vel.z) || 0; }
  else vis.tumble = 0;
  vis.spin = lerpAngle(vis.spin, spinT, 1 - Math.exp(-55 * dt));
  vis.flip = R.mode === 'air' || R.mode === 'bail' ? flipT : lerpAngle(vis.flip, 0, 1 - Math.exp(-30 * dt));
  vis.xOff *= Math.exp(-14 * dt);
  rider.root.position.copy(R.p); rider.root.position.x += vis.xOff; rider.root.position.y -= 0.5 * bailAmt;
  _qy.setFromAxisAngle(UP, -travel);
  rider.root.quaternion.copy(alignQ).multiply(_qy);
  rider.flipG.rotation.x = vis.flip * RAD;
  rider.spinG.rotation.y = -vis.spin * RAD;
  const onSnow = R.mode === 'ground';
  rider.setPose({
    crouch: R.crouching ? 0.45 + 0.5 * R.charge : R.mode === 'air' ? (Math.abs(a.flipRate) > 80 || Math.abs(a.spinRate) > 200 ? 0.6 : 0.3) : R.mode === 'rail' ? 0.35 : R.landT < 0.25 ? 0.8 : 0.16 + input.brake * 0.3,
    grab: R.mode === 'air' && a.grabT > 0.05 ? a.grabCur : null, press, perp, lean: onSnow ? input.steer * (R.sw ? -1 : 1) * Math.min(1, R.v / 8) : 0, air: R.mode === 'air', bail: bailAmt
  }, dt);

  // shadow
  const gh = groundH(R.p.x, R.p.z), hgt = Math.max(0, R.p.y - gh);
  grad(R.p.x, R.p.z); _n.set(-_g.gx, 1, -_g.gz).normalize();
  shadow.position.set(R.p.x, gh + 0.03, R.p.z); shadow.quaternion.setFromUnitVectors(UP, _n);
  const ss = 1 / (1 + hgt * 0.22); shadow.scale.set(ss, 1, ss * 1.3); shadow.material.opacity = 0.34 * ss;

  // spray and trail
  if (onSnow && state !== 'menu') {
    const carve = Math.abs(input.steer) * Math.min(1, R.v / 10) + input.brake * Math.min(1, R.v / 4);
    if (carve > 0.25 && Math.random() < carve * 0.9) {
      const sd = -Math.sign(input.steer || 1);
      spray(R.p.x, R.p.y, R.p.z, Math.cos(R.hdg) * sd * 3 + Math.sin(R.hdg) * R.v * 0.4, 1.8, Math.sin(R.hdg) * sd * 3 - Math.cos(R.hdg) * R.v * 0.4, 2, 1.5);
    }
    if (trLast.distanceToSquared(R.p) > 0.3) {
      trO.position.copy(R.p).addScaledVector(_n, 0.025);
      _qy.setFromAxisAngle(UP, -(R.hdg + (R.sw ? Math.PI : 0)));
      trO.quaternion.setFromUnitVectors(UP, _n).multiply(_qy); trO.updateMatrix();
      trail.setMatrixAt(trNext, trO.matrix); trNext = (trNext + 1) % NTR; trail.instanceMatrix.needsUpdate = true; trLast.copy(R.p);
    }
  }
  for (let i = 0; i < NP; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt; pVel[i * 3 + 1] -= 9 * dt;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    if (pLife[i] <= 0) pPos[i * 3 + 1] = -9999;
  }
  pGeo.attributes.position.needsUpdate = true;

  // camera: low follow cam, a bit behind and to the side, wide lens
  const sp = R.mode === 'air' ? Math.hypot(R.vel.x, R.vel.z) : R.v;
  if (state === 'menu') {
    const t = time * 0.25;
    camPos.set(R.p.x + 3.2 + Math.sin(t) * 2.2, R.p.y + 2.3, R.p.z + 7.5 + Math.cos(t) * 0.8);
    camLook.set(R.p.x, R.p.y + 0.4, R.p.z - 6);
    camera.fov = baseFov;
  } else {
    const tr = R.mode === 'air' ? Math.atan2(R.vel.x, -R.vel.z) : R.mode === 'rail' ? 0 : R.hdg;
    camYaw += (clamp(tr, -1.2, 1.2) * 0.3 - camYaw) * (1 - Math.exp(-3 * dt));
    const sx = Math.sin(camYaw), cz = Math.cos(camYaw), dist = 5.0, side = 1.5;
    const tx = clamp(R.p.x - sx * dist + cz * side, -HALF_W - 1, HALF_W + 1), tz = R.p.z + cz * dist + sx * side;
    camY += (R.p.y - camY) * (1 - Math.exp(-(R.mode === 'air' ? 3.5 : 9) * dt));
    if (camSnap) camY = R.p.y;
    const ty = Math.max(groundH(tx, tz) + 0.95, camY + 1.25 + SLOPE * dist * 0.8);
    const kx = 1 - Math.exp(-9 * dt);
    if (camSnap) { camPos.set(tx, ty, tz); camSnap = false; }
    else { camPos.x += (tx - camPos.x) * kx; camPos.z += (tz - camPos.z) * kx; camPos.y += (ty - camPos.y) * (1 - Math.exp(-7 * dt)); }
    camPos.y = Math.max(camPos.y, groundH(camPos.x, camPos.z) + 0.8);
    camLook.set(R.p.x + sx * 5, R.p.y + 0.85 - SLOPE * 3, R.p.z - cz * 5);
    camKick *= Math.exp(-8 * dt);
    camera.fov = baseFov + 6 * clamp(sp / 22, 0, 1) + camKick * 6;
  }
  camera.position.copy(camPos); camera.position.y -= camKick * 0.5;
  camera.lookAt(camLook); camera.updateProjectionMatrix();
  park.sky.position.copy(camera.position);
  park.update(time);
  updateAudio(state === 'menu' ? 0 : clamp(sp / 24, 0, 1), onSnow ? clamp(Math.abs(input.steer) * R.v / 14 + input.brake * R.v / 8, 0, 1) : 0, R.mode === 'rail' ? 1 : 0, R.mode === 'air');
}

// ---------- HUD ----------
const el = { run: $('runScore'), best: $('bestScore'), kmh: $('kmh'), feat: $('feature'), tn: $('trickName'), tp: $('trickPts'), trick: $('trick'), combo: $('combo'), cm: $('comboMult'), cp: $('comboPts'), cb: $('comboBar').firstElementChild, pop: $('pop'), popI: $('pop').firstElementChild };
const last = {};
function setText(key, node, v) { if (last[key] !== v) { last[key] = v; node.textContent = v; } }
function updateHUD(dt) {
  setText('run', el.run, fmt(run)); setText('best', el.best, fmt(Math.max(best, run)));
  const sp = R.mode === 'air' ? R.vel.length() : R.v;
  setText('kmh', el.kmh, String(Math.round(sp * 3.6)));
  // upcoming feature
  const s = -R.p.z; let fname = '';
  for (const f of feats) { const d = f.s - s; if (d > 0 && d < 48 && Math.abs(f.x - R.p.x) < 6.5) { fname = f.name; break; } }
  setText('feat', el.feat, state === 'play' ? fname : '');
  // trick line
  let name = '', pts = '', cls = '';
  if (R.mode === 'air' && R.air) {
    if (R.air.fromRail) { name = railTrick(R.air.fromRail).name + railOut(R.air.fromRail, R.air, false).suffix; cls = 'live'; }
    else if (R.air.want) { const w = R.air.want; name = railTrick({ k: sideK(R.air.base + R.air.spin, w), side: 0, sw: R.sw, best: w.best || null, dist: 0, frontO: w.front, lipO: w.lip }).name; cls = 'live'; }
    else { const tr = airTrick(R.air, R.sw, true); if (tr && tr.name !== 'Ollie' && !tr.name.endsWith('Straight Air')) { name = tr.name; cls = 'live'; } }
  } else if (R.mode === 'rail') { name = railTrick(R.rail).name; cls = 'live'; }
  if (!name && hud.t > 0) { name = hud.name; pts = hud.pts; cls = hud.cls; }
  if (hud.t > 0) hud.t -= dt;
  setText('tn', el.tn, name); setText('tp', el.tp, pts);
  if (last.tcls !== cls) { last.tcls = cls; el.trick.className = cls; }
  const n = combo.items.length;
  if (last.comboOn !== (n > 0)) { last.comboOn = n > 0; el.combo.classList.toggle('on', n > 0); }
  if (n > 0) { setText('cm', el.cm, 'x' + Math.min(10, n)); setText('cp', el.cp, fmt(combo.sum)); el.cb.style.transform = `scaleX(${clamp(combo.timer / 8, 0, 1)})`; }
  const ch = R.crouching ? R.charge : 0;
  if (last.ch !== ch) { last.ch = ch; el.pop.classList.toggle('on', ch > 0); el.popI.style.transform = `scaleX(${ch})`; }
  if (state === 'done') {
    doneT += dt;
    if (doneT > 1.3 && $('done').classList.contains('hidden')) {
      $('doneScore').textContent = fmt(run); $('doneBest').textContent = fmt(best);
      $('doneNote').textContent = run >= best && run > 0 ? 'New best run' : 'Run complete';
      $('done').classList.remove('hidden');
    }
  }
}

// ---------- intro: an arrow over the rider, "Player 1" glitches into "Kuba", then the lap starts ----------
const tag = document.createElement('div'); tag.id = 'tag'; tag.innerHTML = '<b></b><i></i>'; document.body.appendChild(tag);
const tagName = tag.firstElementChild; let introT = 0, introCue = 0;
const NAME = 'KUBA HRONES';
const GL = '#/\\_<>01X%&*';
function scramble(from, to, k, seed) {
  const n = Math.round(from.length + (to.length - from.length) * k); let out = '';
  for (let i = 0; i < n; i++) { const r = Math.abs(Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1; out += r < k * 0.6 ? (to[i] || '') : r < 0.75 ? GL[Math.floor(r * 977) % GL.length] : (from[i] || to[i] || ''); }
  return out;
}
function startIntro() { state = 'intro'; introT = 0; introCue = 0; tag.style.display = 'block'; tag.className = ''; tagName.textContent = 'PLAYER 1'; }
function endIntro() { tag.style.display = 'none'; if (state === 'intro') state = 'play'; }
function updateIntro(dt) {
  if (state !== 'intro') return;
  introT += dt; const t = introT, fr = Math.floor(t * 22);
  let txt, gl = false, op = 1, cue = 0;
  if (t < 1.3) { txt = 'PLAYER 1'; op = Math.min(1, t / 0.18); }
  else if (t < 1.85) { txt = scramble('PLAYER 1', NAME, (t - 1.3) / 0.55, fr); gl = true; cue = 1; }
  else if (t < 3.0) { txt = NAME; cue = 2; }
  else if (t < 3.45) { txt = scramble(NAME, '', (t - 3.0) / 0.45 * 0.8, fr); gl = true; op = fr % 3 === 0 ? 0.25 : 1; cue = 3; }
  else { endIntro(); sfx('pop'); return; }
  if (cue !== introCue) { introCue = cue; sfx(cue === 2 ? 'trick' : 'ui'); }
  if (tagName.textContent !== txt) tagName.textContent = txt;
  tag.className = (gl ? 'glitch' : '') + (cue >= 2 ? ' kuba' : ''); tag.style.opacity = op;
  camera.updateMatrixWorld(); _v.copy(R.p); _v.y += 2.35; _v.project(camera);
  tag.style.left = ((_v.x * 0.5 + 0.5) * innerWidth).toFixed(1) + 'px'; tag.style.top = ((-_v.y * 0.5 + 0.5) * innerHeight - (t < 0.25 ? (0.25 - t) * 160 : 0)).toFixed(1) + 'px';
}

// ---------- loop ----------
function tick(dt) {
  time += dt;
  pollInput();
  if (!paused && state !== 'menu' && state !== 'intro') { acc += dt; let n = 0; while (acc >= DT && n < 12) { step(DT); acc -= DT; n++; } if (n === 12) acc = 0; }
  if (!paused) { updateVisuals(dt); updateIntro(dt); }
  updateHUD(paused ? 0 : dt);
}
let lastT = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
  tick(dt);
  renderer.render(scene, camera);
}

// ---------- UI wiring ----------
function play() {
  initAudio(); sfx('ui');
  $('start').classList.add('hidden'); document.body.classList.remove('menu');
  state = 'play'; run = 0; dropCombo(); placeAt(0, 4, 2); startIntro();
}
function liftAgain() {
  const fade = $('fade'); fade.classList.add('on'); sfx('ui');
  setTimeout(() => { restart(); startIntro(); fade.classList.remove('on'); }, 450);
}
function toggleHelp(forceClose) {
  const h = $('help'); const open = forceClose === true ? false : h.classList.contains('hidden');
  if (state === 'menu' && open) { h.classList.remove('hidden'); return; }
  h.classList.toggle('hidden', !open); paused = open && state !== 'menu';
}
const tap = (id, fn) => $(id).addEventListener('click', e => { e.preventDefault(); e.currentTarget.blur(); fn(); });
tap('bPlay', play); tap('bHow', () => toggleHelp()); tap('bHelp', () => toggleHelp()); tap('bCloseHelp', () => toggleHelp(true));
tap('bRespawn', respawn); tap('bRestart', restart); tap('bLift', liftAgain);
tap('bMute', () => { initAudio(); setMuted(!isMuted()); $('bMute').classList.toggle('off', isMuted()); });
$('bMute').classList.toggle('off', isMuted());
on.respawn = respawn; on.restart = restart; on.help = esc => toggleHelp(esc ? true : undefined);
on.confirm = () => {
  if (!$('help').classList.contains('hidden')) { toggleHelp(true); return true; }
  if (state === 'menu') { play(); return true; }
  if (state === 'done' && !$('done').classList.contains('hidden')) { liftAgain(); return true; }
  return false;
};
initInput($('touch'), $('stL'), $('stR'));
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
document.addEventListener('visibilitychange', () => { suspend(document.hidden); lastT = performance.now(); });
document.addEventListener('gesturestart', e => e.preventDefault());

placeAt(-6, 58, 0);   // menu backdrop: just above the first features
requestAnimationFrame(frame);

// small debug handle, also used for automated checks
window.__game = {
  R, input, combo, feats, rails,
  get state() { return state; }, get run() { return run; }, get best() { return best; }, get hud() { return { name: el.tn.textContent, pts: el.tp.textContent, feat: el.feat.textContent }; },
  advance(sec, fn, noRender) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { if (fn) fn(i / 60); tick(1 / 60); } if (!noRender) renderer.render(scene, camera); },
  placeAt, play, restart, respawn, endIntro
};
