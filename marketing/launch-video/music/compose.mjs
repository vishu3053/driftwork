// Composes the launch video's soundtrack from scratch: pads, bass, plucked arpeggio,
// light drums, and whooshes / pops timed to the scene frames. No samples, no packages.
// Usage: node music/compose.mjs  →  music/raw.wav (normalised afterwards with ffmpeg)
import { writeFileSync } from 'node:fs';
import { SCENES, START, FPS, TOTAL } from '../src/theme.js';

const SR = 44100;
const LEN = TOTAL / FPS; // seconds
const N = Math.ceil(LEN * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);

const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s = 15 frames
const BAR = BEAT * 4;
const f = (frame) => frame / FPS;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// deterministic noise
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function add(t0, dur, gen, gain = 1, pan = 0) {
  const s0 = Math.max(0, Math.floor(t0 * SR));
  const s1 = Math.min(N, Math.floor((t0 + dur) * SR));
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = s0; i < s1; i++) {
    const v = gen((i - s0) / SR, i);
    L[i] += v * gl;
    R[i] += v * gr;
  }
}

// Chords: Fmaj9, Dm9, Bbmaj7(#11), Csus4 → C (2 s each, loops)
const CHORDS = [
  [53, 60, 64, 67, 69],
  [50, 57, 60, 64, 65],
  [46, 57, 62, 65, 69],
  [48, 55, 60, 65, 67],
];
const CH = BAR; // one chord per bar (2 s)

const LOGO = f(START.logo);
const DRUMS_IN = f(START.feed) - BEAT * 0; // drums enter on "Just one feed."
const END_FADE = LEN - 3;

// ---- pad: detuned sines with a soft attack, ducked by the kick ----
for (let c = 0; c * CH < LEN; c++) {
  const t0 = c * CH;
  const notes = CHORDS[c % 4];
  const dur = CH + 0.6;
  for (const [j, m] of notes.entries()) {
    const fr = mtof(m);
    for (const det of [-0.12, 0.12]) {
      const ph = (rnd() + 1) * 3.14;
      add(
        t0,
        dur,
        (t) => {
          const env = Math.min(1, t / 0.5) * Math.min(1, (dur - t) / 0.6);
          const w = 2 * Math.PI * fr * (1 + det / 100) * t + ph;
          return env * (Math.sin(w) + 0.25 * Math.sin(2 * w) + 0.08 * Math.sin(3 * w));
        },
        0.028,
        det < 0 ? -0.5 + j * 0.05 : 0.5 - j * 0.05,
      );
    }
  }
}

// ---- bass: root on beats 1 and 3 once drums are in ----
for (let b = 0; b * BEAT < LOGO; b += 2) {
  const t0 = b * BEAT;
  if (t0 < DRUMS_IN - 0.01) continue;
  const root = CHORDS[Math.floor(t0 / CH) % 4][0] - 12;
  const fr = mtof(root);
  add(t0, BEAT * 1.9, (t) => {
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.6);
    return env * Math.tanh(1.6 * Math.sin(2 * Math.PI * fr * t));
  }, 0.16);
}

// ---- plucked arpeggio: eighth notes, from the start, sparser at first ----
for (let e = 0; e * BEAT / 2 < LOGO; e++) {
  const t0 = (e * BEAT) / 2;
  if (t0 < f(START.tabs) && e % 2 === 1) continue; // intro: quarter notes only
  const notes = CHORDS[Math.floor(t0 / CH) % 4];
  const pattern = [1, 2, 3, 4, 3, 2, 4, 2];
  const m = notes[pattern[e % 8]] + 12;
  const fr = mtof(m);
  add(t0, 0.7, (t) => {
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 7);
    const w = 2 * Math.PI * fr * t;
    return env * (Math.sin(w) + 0.35 * Math.sin(2 * w) * Math.exp(-t * 14) + 0.12 * Math.sin(3 * w) * Math.exp(-t * 20));
  }, 0.07, e % 2 ? 0.35 : -0.35);
}

// ---- drums ----
const kicks = [];
for (let b = 0; b * BEAT < LOGO - 0.01; b++) {
  const t0 = b * BEAT;
  if (t0 < DRUMS_IN - 0.01) continue;
  kicks.push(t0);
  add(t0, 0.45, (t) => {
    const fr = 45 + 75 * Math.exp(-t * 30);
    const ph = 2 * Math.PI * (45 * t + (75 / 30) * (1 - Math.exp(-t * 30)));
    return Math.sin(ph) * Math.exp(-t * 9) * (fr > 0 ? 1 : 0);
  }, 0.42);
  // off-beat hat
  add(t0 + BEAT / 2, 0.08, (t) => {
    const n = rnd();
    return n * Math.exp(-t * 60);
  }, 0.035, 0.25);
  // clap on 2 and 4 from the Copilot scene on
  if (t0 >= f(START.copilot) - 0.01 && b % 2 === 1) {
    add(t0, 0.25, (t) => rnd() * (Math.exp(-t * 25) + 0.4 * Math.exp(-Math.max(0, t - 0.012) * 30)), 0.05, -0.1);
  }
}

// sidechain duck of everything except drums: applied as gain envelope after the fact
const duck = new Float32Array(N).fill(1);
for (const k of kicks) {
  const s0 = Math.floor(k * SR);
  for (let i = 0; i < 0.3 * SR && s0 + i < N; i++) {
    const t = i / SR;
    duck[s0 + i] = Math.min(duck[s0 + i], 1 - 0.35 * Math.exp(-t * 12));
  }
}

// ---- SFX: whooshes on card moves and scene changes, pops on landings ----
function whoosh(t0, dur = 0.55, gain = 0.09, pan = 0) {
  let lp = 0;
  add(t0 - dur * 0.6, dur, (t) => {
    const x = t / dur;
    const env = Math.sin(Math.PI * x) ** 2;
    const a = 0.02 + 0.25 * env; // brighter at the peak
    lp += a * (rnd() - lp);
    return lp * env * 3;
  }, gain, pan);
}
function pop(t0, freq = 900, gain = 0.08) {
  add(t0, 0.18, (t) => Math.sin(2 * Math.PI * freq * (1 + 0.6 * Math.exp(-t * 40)) * t) * Math.exp(-t * 28), gain);
}
function chime(t0, notes, gain = 0.06) {
  for (const [i, m] of notes.entries()) {
    const fr = mtof(m);
    add(t0 + i * 0.07, 3.5, (t) => {
      const w = 2 * Math.PI * fr * t;
      return (Math.sin(w) + 0.3 * Math.sin(2.76 * w) * Math.exp(-t * 6)) * Math.exp(-t * 1.1) * Math.min(1, t / 0.003);
    }, gain, (i - notes.length / 2) * 0.2);
  }
}

// cards landing in the first scene
[0, 30, 60].forEach((fr, i) => {
  whoosh(f(fr + 10), 0.5, 0.08, i % 2 ? 0.3 : -0.3);
  pop(f(fr + 14), 700 + i * 120, 0.05);
});
whoosh(f(START.tabs), 0.6, 0.1); // cards scatter
[3, 4, 5].forEach((i) => pop(f(START.tabs + 4 + (i - 3) * 5 + 8), 600 + i * 90, 0.035));
whoosh(f(START.feed + 8), 0.7, 0.12); // cards fly into the phone
for (const id of ['search', 'copilot', 'tailor', 'track']) whoosh(f(START[id] + 2), 0.6, 0.09);
// little UI pops
[0, 1, 2].forEach((i) => pop(f(START.copilot + 34 + i * 7), 1100 + i * 150, 0.03));
pop(f(START.copilot + 62), 1500, 0.06); // saved tick
[0, 1, 2, 3].forEach((i) => pop(f(START.tailor + 34 + i * 7), 900 + i * 100, 0.035));
pop(f(START.track + 34), 800, 0.05);
pop(f(START.track + 60), 1000, 0.05);
pop(f(START.track + 70), 1300, 0.05); // calendar
// logo: riser into a chime on the name
whoosh(f(START.logo + 4), 1.2, 0.1);
chime(f(START.logo + 46), [65, 69, 72, 76, 81], 0.05);
// final sustained pad chord under the logo is already covered by the pad loop

// ---- mix: duck, master fade, soft clip ----
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fadeIn = Math.min(1, t / 0.15);
  const fadeOut = t > END_FADE ? Math.max(0, 1 - (t - END_FADE) / (LEN - END_FADE)) : 1;
  const g = fadeIn * fadeOut;
  L[i] = Math.tanh(L[i] * duck[i] * 1.2) * g;
  R[i] = Math.tanh(R[i] * duck[i] * 1.2) * g;
}

// ---- write 16-bit stereo WAV ----
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const norm = 0.89 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(L[i] * norm * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(R[i] * norm * 32767), 46 + i * 4);
}
writeFileSync(new URL('./raw.wav', import.meta.url), buf);
console.log(`wrote music/raw.wav, ${LEN.toFixed(2)} s, scenes: ${SCENES.map((s) => s.id).join(', ')}`);
