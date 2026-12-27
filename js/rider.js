// Kuba: low poly rider built from boxes. Board frame: nose points to -z, chest faces +x (regular stance).
import * as THREE from './vendor/three.module.min.js';

function helmetTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#1a47b8'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#c9ced6';
  for (const u of [20, 148]) { g.beginPath(); g.moveTo(u, 112); g.lineTo(u + 22, 44); g.lineTo(u + 84, 44); g.lineTo(u + 62, 112); g.closePath(); g.fill(); }
  g.fillStyle = '#d8232a'; g.fillRect(0, 34, 256, 6);
  g.fillStyle = '#ffd400';
  for (const u of [112, 240]) { g.beginPath(); g.moveTo(u, 60); g.lineTo(u + 12, 60); g.lineTo(u + 4, 92); g.lineTo(u - 8, 92); g.closePath(); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function boardTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#15171c'; g.fillRect(0, 0, 64, 256);
  g.strokeStyle = '#19c3ff'; g.lineWidth = 5; g.lineJoin = 'miter'; g.beginPath();
  g.moveTo(6, 150); g.lineTo(22, 96); g.lineTo(32, 124); g.lineTo(46, 70); g.lineTo(58, 110); g.stroke();
  g.strokeStyle = '#f4f6fa'; g.lineWidth = 2; g.beginPath(); g.moveTo(6, 164); g.lineTo(58, 164); g.stroke();
  g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(32, 20); g.lineTo(42, 40); g.lineTo(22, 40); g.closePath(); g.fill();
  g.fillStyle = '#f4f6fa'; for (let i = 0; i < 5; i++) g.fillRect(14 + i * 9, 222, 4, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeRider() {
  const L = c => new THREE.MeshLambertMaterial({ color: c });
  const hoodie = L(0x17191e), pants = L(0x0d0e11), dark = L(0x2a2e36), glove = L(0x3a3d44), skin = L(0xd9a98a);
  const box = (w, h, d, m, x, y, z, parent) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); parent.add(b); return b; };

  const root = new THREE.Group();
  const flipG = new THREE.Group(); flipG.position.y = 0.85; root.add(flipG);
  const spinG = new THREE.Group(); flipG.add(spinG);
  const inner = new THREE.Group(); inner.position.y = -0.85; spinG.add(inner);

  // board
  const boardG = new THREE.Group(); inner.add(boardG);
  const sideM = L(0x1a1d24), topM = new THREE.MeshLambertMaterial({ map: boardTexture() }), baseM = L(0xe9eef5);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.026, 1.2), [sideM, sideM, topM, baseM, sideM, sideM]); deck.position.y = 0.013; boardG.add(deck);
  for (const sgn of [-1, 1]) {
    const tip = box(0.25, 0.024, 0.22, sideM, 0, 0.04, sgn * 0.69, boardG); tip.rotation.x = -sgn * 0.28;
    box(0.2, 0.07, 0.2, dark, 0, 0.06, sgn * 0.27, boardG);
  }

  // legs: baggy pants
  const legs = new THREE.Group(); legs.position.y = 0.09; inner.add(legs);
  box(0.21, 0.56, 0.23, pants, 0.0, 0.28, -0.25, legs); box(0.21, 0.56, 0.23, pants, 0.0, 0.28, 0.25, legs);
  box(0.23, 0.1, 0.27, dark, 0.02, 0.03, -0.27, legs); box(0.23, 0.1, 0.27, dark, 0.02, 0.03, 0.27, legs);

  // upper body
  const upper = new THREE.Group(); upper.position.y = 0.62; inner.add(upper);
  box(0.27, 0.2, 0.5, pants, 0, 0.04, 0, upper);
  box(0.29, 0.5, 0.46, hoodie, 0, 0.38, 0, upper);
  box(0.31, 0.1, 0.48, hoodie, 0, 0.13, 0, upper);         // hoodie hem
  box(0.15, 0.17, 0.3, hoodie, -0.15, 0.6, 0, upper);      // hood on the back
  box(0.03, 0.16, 0.2, dark, 0.15, 0.3, 0, upper);          // front pocket
  const head = new THREE.Group(); head.position.set(0.02, 0.79, 0); head.rotation.y = 1.0; upper.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), skin); face.position.y = -0.02; head.add(face);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshLambertMaterial({ map: helmetTexture() }));
  helmet.position.y = 0.0; helmet.rotation.y = 0.6; head.add(helmet);
  box(0.05, 0.1, 0.25, L(0xe9eef5), 0.118, 0.0, 0, head);  // light goggle frame
  box(0.03, 0.068, 0.21, L(0x0a0b0e), 0.136, 0.0, 0, head); // dark lens
  box(0.02, 0.05, 0.31, dark, 0.0, 0.0, 0, head);           // strap
  const mkArm = z => { const g = new THREE.Group(); g.position.set(0, 0.58, z); upper.add(g); box(0.11, 0.44, 0.12, hoodie, 0, -0.21, 0, g); box(0.1, 0.1, 0.11, glove, 0, -0.46, 0, g); return g; };
  const armF = mkArm(-0.27), armB = mkArm(0.27);

  const GRAB = {
    Indy: { arm: 'b', x: 0.5, z: 0.85, bz: 0.32, bx: 0 }, Mute: { arm: 'f', x: -0.5, z: 0.85, bz: 0.32, bx: 0 },
    Melon: { arm: 'f', x: -0.45, z: -0.8, bz: -0.34, bx: 0 }, Method: { arm: 'f', x: -0.45, z: -0.9, bz: -0.75, bx: 0.15 },
    Stalefish: { arm: 'b', x: 0.45, z: -0.8, bz: -0.34, bx: 0 }, Nose: { arm: 'f', x: 1.15, z: 0.25, bz: 0, bx: 0.42 }, Tail: { arm: 'b', x: -1.15, z: 0.25, bz: 0, bx: -0.42 }
  };
  const s = { c: 0.15, g: 0, press: 0, shift: 0, lean: 0, fx: 0.7, fz: 0, bx: -0.7, bz: 0, tbz: 0, tbx: 0 };
  const k = (dt, r) => 1 - Math.exp(-r * dt);

  // pose: {crouch 0..1, grab name|null, press -1 tail .. +1 nose, perp bool, lean -1..1, air bool, bail 0..1}
  function setPose(p, dt) {
    const grab = p.grab ? GRAB[p.grab] : null;
    s.c += ((grab ? 0.95 : p.crouch) - s.c) * k(dt, 14);
    s.g += ((grab ? 1 : 0) - s.g) * k(dt, 16);
    s.press += (p.press - s.press) * k(dt, 12);
    s.lean += (p.lean - s.lean) * k(dt, 10);
    let fx = 0.75 + (p.air ? 0.35 : 0), fz = p.air ? -0.5 : -0.15, bx = -0.75 - (p.air ? 0.35 : 0), bz = p.air ? -0.5 : -0.15, tbz = 0, tbx = 0;
    if (grab) { if (grab.arm === 'f') { fx = grab.x; fz = grab.z; bx = -1.3; bz = -0.9; } else { bx = grab.x; bz = grab.z; fx = 1.3; fz = -0.9; } tbz = grab.bz; tbx = grab.bx; }
    s.fx += (fx - s.fx) * k(dt, 14); s.fz += (fz - s.fz) * k(dt, 14); s.bx += (bx - s.bx) * k(dt, 14); s.bz += (bz - s.bz) * k(dt, 14);
    s.tbz += (tbz - s.tbz) * k(dt, 14); s.tbx += (tbx - s.tbx) * k(dt, 14);
    armF.rotation.set(s.fx, 0, s.fz); armB.rotation.set(s.bx, 0, s.bz);
    legs.scale.y = 1 - 0.45 * s.c;
    upper.position.y = 0.09 + 0.56 * (1 - 0.45 * s.c) - 0.03;
    upper.rotation.z = -0.5 * s.c - 0.1;
    boardG.rotation.set(s.tbx, 0, s.tbz);
    // presses and nose / tail slides: tip the whole rider and move over the nose or tail
    const shift = p.perp ? -s.press * 0.55 : -s.press * 0.12;
    s.shift += (shift - s.shift) * k(dt, 12);
    inner.rotation.x = -s.press * (p.perp ? 0.32 : 0.26);
    inner.position.z = -s.shift;
    flipG.rotation.z = -s.lean * 0.38;
    inner.rotation.z = p.bail ? 1.35 * p.bail : 0;
  }
  return { root, flipG, spinG, inner, setPose };
}
