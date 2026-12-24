// The built-in song: an original tune, written as text and synthesised in code.
import { parseChart } from './chart.js';

const BPM = 126, STEP = 60 / BPM / 4;       // sixteenth notes
const ROOTS = [45, 41, 48, 43];             // A F C G, one bar each
const SCALE = [0, 3, 5, 7, 10];
// 16 steps per bar: 0-4 fret, P = green+yellow chord, Q = red+blue chord, = hold, . rest
const EXPERT = [
  '0...2...1...0...', '0...2...3...2...', '1...3...2...1...', 'P=======........',
  '0.0.2.2.1.1.0...', '0.0.2.2.3.3.2...', '1.1.3.3.4.3.2...', 'Q=======P=======',
  '0.123...0.123...', '2.1.0...2.1.0...', '1.234...1.234...', '4=======3===2===',
  'P...P...01232...', 'Q...Q...12343...', 'P...Q...43210...', 'P===Q===43210...',
  '0123210.0123210.', '1234321.1234321.', '4.4.3.3.2.2.1.1.', 'P===============',
];
const EASY = EXPERT.map(bar => [...bar].map((c, i) =>
  i % 8 === 0 ? ({ 3: '2', 4: '2', P: '0', Q: '1' }[c] ?? c) : (c === '=' ? c : '.')).join(''));

function notes(bars) {
  const s = bars.join(''), out = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '.' || s[i] === '=') continue;
    let len = 0;
    while (s[i + 1 + len] === '=') len++;
    out.push({ step: i, len, frets: s[i] === 'P' ? [0, 2] : s[i] === 'Q' ? [1, 3] : [+s[i]] });
  }
  return out;
}

function chartText() {
  const track = bars => notes(bars).flatMap(n =>
    n.frets.map(f => `${n.step * 48} = N ${f} ${n.len * 48}`)).join('\n');
  return `[Song]\n{\nName = "First Light"\nArtist = "Built-in song"\nResolution = 192\n}
[SyncTrack]\n{\n0 = TS 4\n0 = B ${BPM * 1000}\n}
[EasySingle]\n{\n${track(EASY)}\n}\n[ExpertSingle]\n{\n${track(EXPERT)}\n}`;
}

// Each bar is synthesised separately and mixed, because one long render with
// thousands of nodes takes seconds. draw(context, bar) starts its bar at time 0.
async function render(draw, distinct) {
  const rate = 44100, bar = 16 * STEP, bars = EXPERT.length;
  const parts = await Promise.all(Array.from({ length: distinct }, (_, i) => {
    const c = new OfflineAudioContext(1, Math.ceil((bar + 0.5) * rate), rate);
    draw(c, i);
    return c.startRendering();
  }));
  const out = new AudioBuffer({ length: Math.ceil((bars * bar + 2) * rate), sampleRate: rate });
  const mix = out.getChannelData(0);
  for (let i = 0; i < bars; i++) {
    const from = Math.round(i * bar * rate), part = parts[i % distinct].getChannelData(0);
    for (let k = 0; k < part.length; k++) mix[from + k] += part[k];
  }
  return out;
}

function tone(c, type, midi, at, dur, vol, cutoff) {
  const f = 440 * 2 ** ((midi - 69) / 12);
  const o = new OscillatorNode(c, { type, frequency: f });
  const lp = new BiquadFilterNode(c, { type: 'lowpass', frequency: cutoff });
  const g = new GainNode(c, { gain: 0 });
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.004);
  g.gain.setTargetAtTime(vol * 0.5, at + 0.01, 0.12);
  g.gain.setTargetAtTime(0, at + dur, 0.03);
  o.connect(lp).connect(g).connect(c.destination);
  o.start(at); o.stop(at + dur + 0.25);
}

const guitarStem = () => render((c, bar) => {
  for (const n of notes([EXPERT[bar]])) {
    const root = ROOTS[bar % 4] + 12;
    for (const f of n.frets)
      for (const detune of [0, 0.08])
        tone(c, 'sawtooth', root + SCALE[f] + detune, n.step * STEP, Math.max(1, n.len + 1) * STEP * 0.9, 0.13, 2600);
  }
}, EXPERT.length);

const backingStem = () => render((c, bar) => {
  const noise = new AudioBuffer({ length: 8820, sampleRate: 44100 }), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const hiss = (at, vol, decay, freq) => {
    const s = new AudioBufferSourceNode(c, { buffer: noise });
    const hp = new BiquadFilterNode(c, { type: 'highpass', frequency: freq });
    const g = new GainNode(c, { gain: vol });
    g.gain.setValueAtTime(vol, at); g.gain.setTargetAtTime(0, at, decay);
    s.connect(hp).connect(g).connect(c.destination); s.start(at);
  };
  for (let i = 0; i < 16; i++) {
    const at = i * STEP, s = i % 16;
    if (s % 8 === 0 || s === 10) {
      const o = new OscillatorNode(c, { frequency: 150 }), g = new GainNode(c, { gain: 0.6 });
      o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.09);
      g.gain.setValueAtTime(0.6, at); g.gain.setTargetAtTime(0, at + 0.03, 0.06);
      o.connect(g).connect(c.destination); o.start(at); o.stop(at + 0.4);
    }
    if (s % 8 === 4) hiss(at, 0.3, 0.05, 1200);
    if (s % 2 === 0) hiss(at, 0.08, 0.015, 7000);
    if (s % 2 === 0) tone(c, 'triangle', ROOTS[bar % 4] - 12, at, STEP * 1.6, 0.3, 900);
  }
}, ROOTS.length);

export const demoSong = {
  name: 'First Light', artist: 'Built-in song',
  loadChart: async () => parseChart(chartText()),
  loadStems: async () => { const [guitar, song] = await Promise.all([guitarStem(), backingStem()]); return { guitar, song }; },
};
