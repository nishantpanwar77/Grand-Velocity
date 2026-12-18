// Procedural engine voice (AudioWorklet), any cylinder count. Harmonic orders of the 4-stroke cycle with bank-split
// exhaust (stereo), exhaust formants, firing-synchronous rasp, overrun crackles, turbo whistle and supercharger
// whine. When a recorded engine pack is playing, mix turns the tonal part down so the synth only adds body.
// Physically-informed ideas after Baldan et al. (2015) / Antonio-R1's engine-sound-generator (MIT).
export const ENGINE_WORKLET = /* js */ `
const TABLE = 4096;
const SIN = new Float32Array(TABLE + 1);
for (let i = 0; i <= TABLE; i++) SIN[i] = Math.sin((i / TABLE) * Math.PI * 2);
function sinT(p) { p = p - Math.floor(p); const f = p * TABLE; const i = f | 0; const t = f - i; return SIN[i] + (SIN[i + 1] - SIN[i]) * t; }
function biquadBP(f, q, sr) { const w = 2 * Math.PI * f / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + a; return { b0: a / a0, b1: 0, b2: -a / a0, a1: -2 * c / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; }
function run(bq, x) { const y = bq.b0 * x + bq.b1 * bq.x1 + bq.b2 * bq.x2 - bq.a1 * bq.y1 - bq.a2 * bq.y2; bq.x2 = bq.x1; bq.x1 = x; bq.y2 = bq.y1; bq.y1 = y; return y; }
const NH = 84;
class GVEngine extends AudioWorkletProcessor {
  constructor() {
    super();
    this.p = { rpm: 900, load: 0, cut: 0, boost: 0, turbo: 0, on: 0, vol: 1, pitch: 1, growl: 1, scream: 1, crackle: 1, limiter: 0, redline: 8700, interior: 0, cyl: 12, blower: 0, mix: 1 };
    this.whPh = 0; this.whPh2 = 0;
    this.s = { rpm: 900, load: 0, cut: 0, boost: 0, vol: 0 };
    this.phase = 0; this.amp = new Float32Array(NH + 1); this.ampTarget = new Float32Array(NH + 1); this.side = new Float32Array(NH + 1);
    this.jit = new Float32Array(NH + 1); this.jitT = new Float32Array(NH + 1);
    this.noiseBP = biquadBP(1800, 0.8, sampleRate); this.noiseBP2 = biquadBP(3600, 1.2, sampleRate);
    this.pops = []; this.popTimer = 0; this.popLP = 0; this.prevLoad = 0; this.overrun = 0;
    this.turboPh = 0; this.bov = 0; this.bovBP = biquadBP(1400, 1.5, sampleRate);
    this.dc = [0, 0, 0, 0]; this.lp = [0, 0];
    this.seed = 12345;
    this.port.onmessage = (e) => { const d = e.data; if (d.bov) { this.bov = Math.max(this.bov, d.bov); return; } Object.assign(this.p, d); };
    this.block = 0;
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  spectrum() {
    const s = this.s, p = this.p;
    const fc = s.rpm / 120 * p.pitch; // cycle frequency
    const ld = s.load, rn = Math.min(1.1, s.rpm / p.redline);
    for (let n = 1; n <= NH; n++) {
      const f = n * fc;
      if (f > sampleRate * 0.45 || f > 11000) { this.ampTarget[n] = 0; continue; }
      // order weights: firing orders (multiples of cyl cycle-orders), bank orders (cyl/2), uneven pulses/imbalance
      const C = Math.max(1, p.cyl | 0), H = C >> 1;
      let w;
      if (C === 1) w = 1.0 / Math.pow(n, 0.55) * (n % 2 === 0 ? 0.8 : 1);
      else if (n % C === 0) w = 1.0; else if (H > 1 && n % H === 0) w = 0.62 * p.scream * (C <= 8 ? 0.8 : 1);
      else if (n % 3 === 0) w = 0.22 * p.growl; else if (n % 2 === 0) w = (C === 8 ? 0.18 : 0.1) * p.growl; else w = (C <= 4 ? 0.09 : 0.055) * p.growl;
      if (n <= 4) w += 0.12 * p.growl * (1 - rn);
      // exhaust formants (Hz) shaped by load
      const F = [[150, 0.9, 1.0], [430, 1.3, 0.85 + 0.3 * ld], [1150, 1.6, 0.55 + 0.6 * ld], [2700, 2.2, 0.18 + 0.5 * ld * p.scream], [5200, 3, 0.04 + 0.2 * ld]];
      let env = 0.05;
      for (let k = 0; k < F.length; k++) { const r = Math.log2(f / F[k][0]) * F[k][1]; env += F[k][2] * Math.exp(-r * r); }
      // load tilt + rolloff
      const tilt = Math.pow(Math.min(1, 220 / f), 0.55 - 0.35 * ld) * (1 + ld * 0.6);
      this.ampTarget[n] = w * env * tilt;
      this.side[n] = C < 6 ? 0.1 : (n % C !== 0 && n % H === 0) ? 0.85 : (n % 2 === 1 ? 0.4 : 0.15);
    }
  }
  process(inputs, outputs) {
    const out = outputs[0]; const L = out[0], R = out[1] || out[0];
    const p = this.p, s = this.s, sr = sampleRate;
    const k = 1 - Math.exp(-128 / sr * 18);
    s.rpm += (p.rpm - s.rpm) * (1 - Math.exp(-128 / sr * 40));
    s.load += (p.load - s.load) * k; s.cut += (p.cut - s.cut) * (1 - Math.exp(-128 / sr * 60));
    s.boost += (p.boost - s.boost) * k;
    s.vol += ((p.on ? p.vol : 0) - s.vol) * (1 - Math.exp(-128 / sr * 10));
    // overrun detection -> crackles
    const lift = this.prevLoad - p.load; this.prevLoad = p.load;
    const rn = s.rpm / p.redline;
    if (lift > 0.25 && rn > 0.55) this.overrun = Math.min(1.5, this.overrun + 1.0);
    this.overrun *= Math.exp(-128 / sr * 1.6);
    this.spectrum();
    for (let n = 1; n <= NH; n++) {
      if (this.rnd() < 0.08) this.jitT[n] = (this.rnd() - 0.5) * 0.5;
      this.jit[n] += (this.jitT[n] - this.jit[n]) * 0.2;
      this.amp[n] += (this.ampTarget[n] - this.amp[n]) * 0.3;
    }
    const fc = s.rpm / 120 * p.pitch;
    const dph = fc / sr;
    const cylN = Math.max(1, p.cyl | 0);
    const gainBase = 0.062 * (0.5 + 0.5 * s.load + 0.2 * rn) * (1 - 0.65 * s.cut) * p.mix;
    const limiterChop = p.limiter;
    for (let i = 0; i < L.length; i++) {
      this.phase += dph; if (this.phase > 1) this.phase -= 1;
      const ph = this.phase;
      let mid = 0, side = 0;
      for (let n = 1; n <= NH; n++) {
        const a = this.amp[n]; if (a < 1e-4) continue;
        const v = sinT(n * ph + n * 0.137 + this.jit[n] * 0.08) * a * (1 + this.jit[n] * 0.35);
        mid += v; side += v * this.side[n];
      }
      // firing synchronous rasp
      const fireEnv = Math.pow(0.5 + 0.5 * sinT(ph * cylN), 6);
      const wn = this.rnd() * 2 - 1;
      const rasp = (run(this.noiseBP, wn) * 0.8 + run(this.noiseBP2, wn) * 0.2) * fireEnv * (0.2 + 0.8 * s.load) * (0.3 + 0.7 * rn) * 0.45 * p.growl;
      // crackles / pops on overrun
      let pop = 0;
      if (this.overrun > 0.05 && this.rnd() < this.overrun * 28 * p.crackle / sr) this.pops.push({ t: 0, a: 0.4 + this.rnd() * 0.9, d: 0.004 + this.rnd() * 0.02 });
      for (let q = this.pops.length - 1; q >= 0; q--) { const pp = this.pops[q]; pp.t += 1 / sr; const e = Math.exp(-pp.t / pp.d); pop += ((this.rnd() * 2 - 1) * 0.6 + Math.sin(pp.t * 560) * 0.9) * e * pp.a; if (e < 0.002) this.pops.splice(q, 1); }
      this.popLP += (pop - this.popLP) * 0.22; pop = this.popLP;
      // turbo whistle and blow-off
      let tb = 0;
      if (p.turbo > 0) {
        this.turboPh += (1800 + s.boost * 5200) / sr; if (this.turboPh > 1) this.turboPh -= 1;
        tb = sinT(this.turboPh) * s.boost * s.boost * 0.035 + run(this.bovBP, (this.rnd() * 2 - 1)) * this.bov * 0.25;
        this.bov *= Math.exp(-1 / sr * 3.2);
      }
      // supercharger whine: rotor speed follows the crank
      let wh = 0;
      if (p.blower > 0) {
        this.whPh += s.rpm * 0.55 / sr; if (this.whPh > 1) this.whPh -= 1;
        this.whPh2 += s.rpm * 1.1 / sr; if (this.whPh2 > 1) this.whPh2 -= 1;
        wh = (sinT(this.whPh) + 0.35 * sinT(this.whPh2)) * p.blower * (0.006 + 0.026 * s.load) * Math.min(1, rn * 1.4);
      }
      const chop = limiterChop > 0 ? (Math.sin(this.phase * 6.283 * 0.5) > 0 ? 1 : 0.35) : 1;
      let l = (mid + side * 0.6) * gainBase * chop + rasp * gainBase * 1.2 + pop * 0.55 + tb + wh;
      let r = (mid - side * 0.6) * gainBase * chop + rasp * gainBase * 1.1 + pop * 0.5 + tb + wh;
      // interior: darker and fuller
      if (p.interior > 0) { this.lp[0] += (l - this.lp[0]) * 0.18; this.lp[1] += (r - this.lp[1]) * 0.18; l = l * (1 - p.interior * 0.6) + this.lp[0] * p.interior * 1.3; r = r * (1 - p.interior * 0.6) + this.lp[1] * p.interior * 1.3; }
      // dc block + soft clip
      const yl = l - this.dc[0] + 0.995 * this.dc[1]; this.dc[0] = l; this.dc[1] = yl;
      const yr = r - this.dc[2] + 0.995 * this.dc[3]; this.dc[2] = r; this.dc[3] = yr;
      L[i] = Math.tanh(yl * 1.4) * s.vol;
      R[i] = Math.tanh(yr * 1.4) * s.vol;
    }
    return true;
  }
}
registerProcessor('gv-engine', GVEngine);
`
