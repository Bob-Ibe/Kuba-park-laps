// Keyboard, gamepad and touch, merged into one input state.
export const input = { steer: 0, flip: 0, brake: 0, tx: 0, ty: 0, override: null };
export const on = { respawn: null, restart: null, confirm: null, help: null };

const keys = {};
const tL = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, tR = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const padPrev = {};
const RAD = 48;
let elL, elR;

function place(el, st, active) {
  if (!el) return;
  el.classList.toggle('on', active);
  if (active) {
    el.style.left = st.ox + 'px'; el.style.top = st.oy + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
    el.firstElementChild.style.transform = `translate(${st.x * RAD}px,${st.y * RAD}px)`;
  } else {
    el.style.left = el.style.top = el.style.right = el.style.bottom = '';
    el.firstElementChild.style.transform = '';
  }
}

export function initInput(zone, stickL, stickR) {
  elL = stickL; elR = stickR;
  addEventListener('keydown', e => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyR' && on.respawn) on.respawn();
    if (e.code === 'Enter') { if (on.confirm && on.confirm()) return; if (on.restart) on.restart(); }
    if ((e.code === 'Slash' || e.code === 'KeyH' || e.code === 'Escape') && on.help) on.help(e.code === 'Escape');
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  const start = e => {
    e.preventDefault();
    document.body.classList.add('touch');
    for (const t of e.changedTouches) {
      const st = t.clientX < innerWidth / 2 ? tL : tR;
      if (st.id !== null) continue;
      st.id = t.identifier; st.ox = t.clientX; st.oy = t.clientY; st.x = st.y = 0;
      place(st === tL ? elL : elR, st, true);
    }
  };
  const move = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const st = t.identifier === tL.id ? tL : t.identifier === tR.id ? tR : null;
      if (!st) continue;
      let dx = (t.clientX - st.ox) / RAD, dy = (t.clientY - st.oy) / RAD;
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      st.x = dx; st.y = dy;
      place(st === tL ? elL : elR, st, true);
    }
  };
  const end = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const st = t.identifier === tL.id ? tL : t.identifier === tR.id ? tR : null;
      if (!st) continue;
      st.id = null; st.x = st.y = 0;
      place(st === tL ? elL : elR, st, false);
    }
  };
  zone.addEventListener('touchstart', start, { passive: false });
  zone.addEventListener('touchmove', move, { passive: false });
  zone.addEventListener('touchend', end, { passive: false });
  zone.addEventListener('touchcancel', end, { passive: false });
}

const dz = v => Math.abs(v) < 0.2 ? 0 : (v - Math.sign(v) * 0.2) / 0.8;
const pick = (a, b) => Math.abs(a) >= Math.abs(b) ? a : b;

export function pollInput() {
  if (input.override) { Object.assign(input, { steer: 0, flip: 0, brake: 0, tx: 0, ty: 0 }, input.override); return; }
  // keyboard
  let steer = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  let flip = keys.KeyW ? 1 : keys.KeyS ? -1 : 0;
  let brake = keys.KeyS ? 1 : 0;
  let tx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
  let ty = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);
  // sticks: pulling the left stick back is a backflip in the air and a brake on snow
  let lx = tL.x, ly = tL.y, rx = tR.x, ry = tR.y;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p || !p.connected) continue;
    lx = pick(lx, dz(p.axes[0] || 0)); ly = pick(ly, dz(p.axes[1] || 0));
    rx = pick(rx, dz(p.axes[2] || 0)); ry = pick(ry, dz(p.axes[3] || 0));
    const b = i => !!(p.buttons[i] && p.buttons[i].pressed);
    const edge = (i, fn) => { const k = p.index + ':' + i, now = b(i); if (now && !padPrev[k] && fn) fn(); padPrev[k] = now; };
    edge(3, on.respawn);
    edge(9, () => { if (!(on.confirm && on.confirm()) && on.restart) on.restart(); });
    edge(0, () => { if (on.confirm) on.confirm(); });
    break;
  }
  steer = pick(steer, lx);
  flip = pick(flip, Math.abs(ly) > 0.35 ? ly : 0);
  brake = Math.max(brake, ly > 0.3 ? ly : 0);
  tx = pick(tx, rx); ty = pick(ty, -ry);
  input.steer = steer; input.flip = flip; input.brake = brake; input.tx = tx; input.ty = ty;
}
