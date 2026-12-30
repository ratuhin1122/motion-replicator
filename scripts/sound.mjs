// Sound without any bundled audio files: effects are computed here, beats are measured from the user's music.
const SR = 48000, TAU = Math.PI * 2;
const make = (sec, f) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => f(i / SR, i));
const noise = () => { let s = 1234567; return () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; return s / 2 ** 31; }; }; // same noise every run
const sweep = (a, b, len) => { let p = 0; return t => Math.sin(p += TAU * (a * (b / a) ** Math.min(1, t / len)) / SR); };
export const EFFECTS = {
  whoosh() { const n = noise(); let lo = 0, band = 0; return make(.75, t => { const k = Math.sin(Math.PI * t / .75), f = 2 * Math.sin(Math.PI * (300 + 2600 * k * k) / SR); lo += f * band; band += f * (n() - lo - .7 * band); return band * k ** 3 * .5; }); },
  hit() { const n = noise(), s = sweep(150, 46, .12); return make(.4, t => s(t) * Math.exp(-t * 11) * .75 + n() * Math.exp(-t * 160) * .3); },
  pop() { const s = sweep(420, 980, .06); return make(.12, t => s(t) * Math.sin(Math.PI * t / .12) ** 2 * .3); },
  click() { const n = noise(); return make(.12, t => n() * (Math.exp(-t * 900) + (t > .07 ? .7 * Math.exp(-(t - .07) * 900) : 0)) * .45); },
  ding() { return make(1.4, t => [[880, 1], [1318.5, .6], [2637, .2]].reduce((a, [f, g]) => a + Math.sin(TAU * f * t) * g, 0) * Math.exp(-t * 4) * Math.min(1, t * 200) * .16); },
};
// events: [name, seconds]. Returns a mono 16-bit WAV of exactly `sec` seconds.
export function effectsTrack(events, sec) {
  const mix = new Float32Array(Math.round(sec * SR)), made = {};
  for (const [name, at] of events) { const s = made[name] ??= EFFECTS[name](), o = Math.round(at * SR); for (let i = Math.max(0, -o); i < s.length && o + i < mix.length; i++) mix[o + i] += s[i]; }
  const b = Buffer.alloc(44 + mix.length * 2);
  b.write('RIFF'); b.writeUInt32LE(36 + mix.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(mix.length * 2, 40);
  mix.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}

// ---------- beats: how much new sound starts at each 10 ms, then the most regular path through it ----------
export const RATE = 11025;
const N = 1024, HOP = 110, LATE = .026; // a frame reacts this much before the sound it reacts to
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) for (let k = 0, h = len >> 1; k < h; k++) {
    const c = Math.cos(TAU * k / len), s = -Math.sin(TAU * k / len);
    for (let i = k; i < N; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
  }
}
// pcm: Float32Array, mono, RATE per second. Returns { bpm, beats } in seconds, or null without a clear beat.
export function findBeats(pcm) {
  const pad = new Float32Array(pcm.length + N); pad.set(pcm, N / 2); // so that time 0 has a frame of its own
  const n = Math.floor((pad.length - N) / HOP), on = new Float64Array(Math.max(0, n)); let prev = null;
  if (n < 300) return null;
  for (let i = 0; i < n; i++) {
    const re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(N / 2);
    for (let k = 0; k < N; k++) re[k] = pad[i * HOP + k] * (.5 - .5 * Math.cos(TAU * k / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) { mag[k] = Math.log1p(2 * Math.hypot(re[k], im[k])); if (prev && mag[k] > prev[k]) on[i] += (mag[k] - prev[k]) / (1 + k / 12); } // drums and bass count more than hi-hats
    prev = mag;
  }
  const flat = on.map((v, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 40); k < Math.min(n, i + 41); k++) { s += on[k]; c++; } return Math.max(0, v - s / c); });
  const dev = Math.sqrt(flat.reduce((a, b) => a + b * b, 0) / n); if (dev < 1e-3) return null;
  // Smooth over 30 ms so that beats which fall between two steps still line up
  const o = flat.map((_, i) => ((flat[i - 1] ?? 0) * .5 + flat[i] + (flat[i + 1] ?? 0) * .5) / dev);
  const mean = o.reduce((a, b) => a + b, 0) / n, ac = l => { let s = 0; for (let i = l; i < n; i++) s += (o[i] - mean) * (o[i - l] - mean); return s / (n - l); };
  const zero = ac(0); let best = 0, lag = 0;
  for (let l = 30; l <= 100; l++) { const v = (ac(l) + .5 * ac(2 * l) + .25 * ac(4 * l)) * Math.exp(-.5 * (Math.log2(l / 50) / .7) ** 2); if (v > best) { best = v; lag = l; } }
  if (!lag || ac(lag) / zero < .15) return null;
  const score = new Float64Array(n), from = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let top = 0, at = -1;
    for (let j = Math.max(0, i - 2 * lag); j <= i - (lag >> 1); j++) { const v = score[j] - 100 * Math.log((i - j) / lag) ** 2; if (v > top) { top = v; at = j; } }
    score[i] = o[i] + top; from[i] = at;
  }
  let i = n - 1; for (let k = n - lag; k < n; k++) if (score[k] > score[i]) i = k;
  const beats = []; for (; i >= 0; i = from[i]) beats.unshift(Math.round((i * HOP / RATE + LATE) * 1000) / 1000);
  const span = (beats.at(-1) - beats[0]) / (beats.length - 1);
  return beats.length > 3 ? { bpm: Math.round(60 / span), beats } : null;
}
