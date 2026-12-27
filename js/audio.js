// All sound is synthesized with WebAudio. No audio files.
let ctx = null, master = null, wind = null, carve = null, grind = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem('kubaParkLaps.muted') === '1'; } catch (e) { /* private mode */ }

function noiseLoop(type, freq, q) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  return { g, f };
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  wind = noiseLoop('bandpass', 420, 0.4);
  carve = noiseLoop('highpass', 1700, 0.7);
  grind = noiseLoop('bandpass', 2900, 5);
}
export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m; try { localStorage.setItem('kubaParkLaps.muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.03);
}
export function suspend(s) { if (ctx) { if (s) ctx.suspend(); else ctx.resume(); } }

// continuous layers: speed 0..1, carve 0..1, rail 0..1
export function updateAudio(speed, carveAmt, rail, air) {
  if (!ctx) return;
  const t = ctx.currentTime;
  wind.g.gain.setTargetAtTime(0.04 + speed * (air ? 0.34 : 0.22), t, 0.08);
  wind.f.frequency.setTargetAtTime(300 + speed * 700, t, 0.1);
  carve.g.gain.setTargetAtTime(air || rail ? 0 : (0.02 * speed + carveAmt * 0.3), t, 0.05);
  grind.g.gain.setTargetAtTime(rail ? 0.28 : 0, t, 0.03);
}

function tone(type, f0, f1, dur, vol, delay = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function burst(freq, dur, vol, type = 'lowpass') {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}

export function sfx(name, amt = 1) {
  if (!ctx || muted) return;
  switch (name) {
    case 'pop': tone('triangle', 260, 120, 0.09, 0.25); burst(3000, 0.06, 0.15, 'highpass'); break;
    case 'land': tone('sine', 130, 45, 0.2, 0.5 * amt); burst(900, 0.22, 0.35 * amt); break;
    case 'railOn': tone('square', 900, 500, 0.06, 0.12); burst(4000, 0.09, 0.25, 'highpass'); break;
    case 'bonk': tone('triangle', 330, 180, 0.12, 0.4); break;
    case 'trick': tone('sine', 660, 660, 0.09, 0.16); tone('sine', 990, 990, 0.14, 0.16, 0.08); break;
    case 'bank': tone('sine', 520, 520, 0.08, 0.14); tone('sine', 780, 780, 0.08, 0.14, 0.07); tone('sine', 1040, 1040, 0.16, 0.14, 0.14); break;
    case 'bail': tone('sawtooth', 220, 60, 0.35, 0.2); burst(600, 0.4, 0.5); break;
    case 'ui': tone('sine', 700, 900, 0.06, 0.12); break;
  }
}
