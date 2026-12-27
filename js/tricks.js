// Trick naming and points.

export function grabFromStick(tx, ty) {
  if (Math.hypot(tx, ty) < 0.55) return null;
  const ang = Math.atan2(tx, ty) * 180 / Math.PI; // 0 = up, 90 = right, 180 = down
  if (ang > -25 && ang <= 25) return 'Nose';
  if (ang > 25 && ang <= 70) return 'Mute';
  if (ang > 70 && ang <= 135) return 'Indy';
  if (ang > 135 || ang <= -155) return 'Tail';
  if (ang > -155 && ang <= -110) return 'Stalefish';
  if (ang > -110 && ang <= -65) return 'Melon';
  return 'Method';
}

// a: {spin (deg, + = clockwise), flip (deg, + = back), grabs[], grabHold, t, bonk, popped}
export function airTrick(a, sw, live) {
  const as = Math.abs(a.spin);
  const n = Math.min(7, live ? Math.floor((as + 50) / 180) : Math.round(as / 180));
  const deg = n * 180;
  const af = Math.abs(a.flip);
  const nf = live ? Math.floor((af + 100) / 360) : Math.round(af / 360);
  const parts = []; let pts = 0, cats = 0;
  if (sw) parts.push('Switch');
  if (a.bonk) { parts.push('Bonk'); pts += 200; }
  if (deg) {
    const fs = (a.spin < 0) !== sw;
    parts.push((fs ? 'Frontside ' : 'Backside ') + deg);
    pts += n * 150 * (1 + 0.15 * (n - 1)); cats++;
  }
  if (nf) {
    parts.push(['', '', 'Double ', 'Triple ', 'Quad '][Math.min(nf, 4)] + (a.flip > 0 ? 'Backflip' : 'Frontflip'));
    pts += nf * 500 * (1 + 0.3 * (nf - 1)); cats++;
  }
  if (a.grabs.length) { parts.push(a.grabs.join(' ')); pts += a.grabs.length * 150 + a.grabHold * 250; cats++; }
  if (!deg && !nf && !a.grabs.length && !a.bonk) {
    if (a.t > 0.9) return { name: (sw ? 'Switch ' : '') + 'Straight Air', pts: Math.round(a.t * 6) * 10 };
    if (a.popped && a.t > 0.3) return { name: (sw ? 'Switch ' : '') + 'Ollie', pts: 20 };
    return null;
  }
  if (sw) pts *= 1.2;
  pts *= 1 + 0.2 * Math.max(0, cats - 1);
  pts += a.t * 40;
  return { name: parts.join(' '), pts: Math.round(pts / 10) * 10 };
}

// r: {k (quarter turns onto the rail, + = clockwise), side (-1 rail on the left, +1 right, 0 straight), sw, best, dist}
export function railTrick(r) {
  const kk = ((r.k % 4) + 4) % 4, perp = kk % 2 === 1;
  let base, val;
  if (!perp) {
    if (r.best === 'nose') { base = 'Nose Press'; val = 220; }
    else if (r.best === 'tail') { base = 'Tail Press'; val = 220; }
    else { base = '50-50'; val = 100; }
  } else {
    const e = kk === 1 ? 1 : -1;
    const front = r.frontO != null ? r.frontO : r.k > 0;   // no arrow: clockwise spin on = frontside
    const board = r.lipO != null ? !r.lipO : (e > 0 && r.side >= 0) || (e < 0 && r.side <= 0); // nose went over the rail
    const F = front ? 'Frontside' : 'Backside';
    if (r.best === 'tail') {
      if (board) { base = front ? 'Front Blunt' : 'Back Blunt'; val = 450; } else { base = F + ' Tailslide'; val = 320; }
    } else if (r.best === 'nose') {
      if (board) { base = F + ' Noseslide'; val = 320; } else { base = (front ? 'Front' : 'Back') + ' Noseblunt'; val = 480; }
    } else { base = F + (board ? ' Boardslide' : ' Lipslide'); val = board ? 200 : 260; }
  }
  const ak = Math.abs(r.k);
  let pre = r.sw ? 'Switch ' : '', inPts = 0;
  if (ak >= 2) { pre += (ak * 90) + ' In '; inPts = [0, 0, 120, 320, 300, 650, 600, 900][Math.min(7, ak)]; }
  if (r.dist === 0 && r.t === undefined) inPts = 0;
  return { name: pre + base, pts: Math.round((val + inPts + r.dist * 15) / 10) * 10, perp };
}

// the spin off the rail. a = the air after the rail, landSw = landed switch
export function railOut(r, a, landSw) {
  const kk = ((r.k % 4) + 4) % 4, perp = kk % 2 === 1;
  let suffix = '', pts = 0;
  if (a.usedSpin) {
    const as = Math.abs(a.spin);
    if (perp) {
      const deg = 90 + Math.max(0, Math.round((as - 90) / 180)) * 180;
      if (deg >= 270) { suffix = ' ' + deg + ' Out'; pts = deg >= 450 ? 700 : 340; }
      else if (landSw) { suffix = ' To Fakie'; pts = 50; }
    } else {
      const deg = Math.round(as / 180) * 180;
      if (deg >= 180) { suffix = ' ' + deg + ' Out'; pts = deg >= 360 ? 320 : 120; }
    }
  }
  const nf = Math.round(Math.abs(a.flip) / 360);
  if (nf) { suffix += (a.flip > 0 ? ' Backflip' : ' Frontflip') + ' Out'; pts += 500; }
  return { suffix, pts };
}
