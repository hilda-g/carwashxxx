// All game sound. Effects are synthesised with WebAudio (no files, no licences); music and voice lines are
// plain files that are played when they exist (assets/music/wash.mp3 during the wash, assets/voice/<lang>/<car>_<line>.mp3).
import { settings } from '../meta/state';
import { getLang } from '../i18n';

type Loop = { src: AudioScheduledSourceNode[]; gain: GainNode; filter?: BiquadFilterNode };

/** a synthesized engine: firing rate from rpm and cylinders, a lumpy half order, a distorted roar */
export interface EngineSound {
  cyl: number;
  /** idle and the top of a blip, rpm */
  idle: number;
  rev: number;
  /** lumpiness of the idle (0 smooth .. 1 a lopey cam) */
  rough?: number;
  /** how dirty the roar is (1 clean .. 4 raw) */
  drive?: number;
  /** turbo whistle (0 none .. 1 loud) */
  turbo?: number;
}
/** when the engine catches and when she revs, seconds after the key turns (shared with the animation) */
export const IGNITE = { catch: 0.75, revs: [1.25, 2.1, 2.5, 3.55] };

/** music sits under the wash sounds and voices: a background, not a lead */
const MUSIC_GAIN = 0.1;
/** the transformation: a recorded sound for every girl (synthesised whoosh + boom if it can't load) */
const TRANSFORM_SFX = 'assets/sfx/transform.mp3';
/** water running and dripping off her, looped while she's wet (rinse and cloth) */
const DRIPS_SFX = 'assets/sfx/drips.mp3';
/** the glove landing on her: pitch and level vary a little so a run of slaps doesn't sound stamped */
const SLAP_SFX = 'assets/sfx/slap.mp3';
/**
 * A car driving into the bay, three layers: her own engine (0–4 s, one file per car, named by car id),
 * the brakes (from 3.2 s, the same for all, pitch varied a little each time) and the engine off (from 4.0 s).
 */
const arriveUrl = (car: string) => `assets/sfx/arrive/${car}.mp3`;
const ARRIVE_STOP = 'assets/sfx/arrive/stop.mp3';
const ARRIVE_OFF = 'assets/sfx/arrive/shutdown.mp3';
const ARRIVE_AT = { stop: 3.2, off: 4.0 };

export class GameAudio {
  private ctx: AudioContext | null = null;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private voiceBus!: GainNode;
  private noise!: AudioBuffer;
  private loops: Record<string, Loop> = {};
  private music: HTMLAudioElement | null = null;
  private voice: HTMLAudioElement | null = null;
  private lastPlink = 0;
  private missing = new Set<string>();
  /** decoded effect files (null = loading or missing) */
  private buffers = new Map<string, AudioBuffer | null>();
  private transformFile = false;
  private drip: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private arriveCar = '';
  private arriveSrcs: AudioBufferSourceNode[] = [];
  private arriveRun = 0;
  private dripLevel = 0;

  /** browsers allow sound only after a user gesture: call from the first click / key */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = this.ctx = new Ctx();
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -14; master.ratio.value = 4;
    master.connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(master);
    this.musicBus = ctx.createGain(); this.musicBus.connect(master);
    this.voiceBus = ctx.createGain(); this.voiceBus.connect(master);
    // 2 s of white noise, the raw material for water, foam, cloth and whooshes
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    if (this.musicLevel > 0) void this.music?.play().catch(() => {}); // asked for before the first tap
    this.loadSample(TRANSFORM_SFX);
    this.loadSample(DRIPS_SFX);
    this.loadSample(SLAP_SFX);
    this.loadSample(ARRIVE_STOP); this.loadSample(ARRIVE_OFF);
    if (this.arriveCar) this.loadSample(arriveUrl(this.arriveCar));
  }

  applyVolumes() {
    if (this.music && !this.musicTimer) this.music.volume = settings.music * MUSIC_GAIN * this.musicLevel;
    if (this.voice) this.voice.volume = settings.voice;
    if (!this.ctx) return;
    this.sfxBus.gain.value = settings.sfx;
    this.musicBus.gain.value = settings.music;
    this.voiceBus.gain.value = settings.voice;
  }

  // ---------- continuous sounds: set a level 0..1 every frame ----------

  private loop(name: string, make: (ctx: AudioContext, out: GainNode) => Loop['src'], filter?: (ctx: AudioContext) => BiquadFilterNode): Loop | null {
    if (!this.ctx) return null;
    let l = this.loops[name];
    if (!l) {
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      gain.connect(this.sfxBus);
      const f = filter?.(this.ctx);
      if (f) f.connect(gain);
      l = this.loops[name] = { gain, filter: f, src: make(this.ctx, (f ?? gain) as unknown as GainNode) };
    }
    return l;
  }

  private noiseSrc(ctx: AudioContext, out: AudioNode, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate;
    s.connect(out); s.start();
    return s;
  }

  private set(l: Loop | null, level: number, tc = 0.06) {
    if (!l || !this.ctx) return;
    l.gain.gain.setTargetAtTime(level, this.ctx.currentTime, tc);
  }

  /** pressure washer: a hiss with a body; louder and darker when it hits paint than the floor; `pressure` 1..3 */
  hose(level: number, onBody: boolean, pressure = 2) {
    const l = this.loop('hose', (ctx, out) => [this.noiseSrc(ctx, out)], (ctx) => {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.value = 1800; return f;
    });
    const k = 0.6 + 0.2 * (pressure - 1); // 0.6 · 0.8 · 1.0
    if (l?.filter && this.ctx) l.filter.frequency.setTargetAtTime((onBody ? 1400 : 2600) * (0.7 + 0.3 * k), this.ctx.currentTime, 0.1);
    this.set(l, level * 0.5 * (0.55 + 0.45 * k));
  }

  /** sponge in foam: a soft wet squish that follows the hand */
  scrub(speed: number) {
    const l = this.loop('scrub', (ctx, out) => [this.noiseSrc(ctx, out, 0.5)], (ctx) => {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 4; return f;
    });
    if (l?.filter && this.ctx) l.filter.frequency.setTargetAtTime(500 + speed * 900, this.ctx.currentTime, 0.05);
    this.set(l, Math.min(1, speed) * 0.6);
    if (speed > 0.2 && Math.random() < speed * 0.08) this.bubble();
  }

  /** microfibre on wet paint: a bright rub with the odd squeak */
  rub(speed: number) {
    const l = this.loop('rub', (ctx, out) => [this.noiseSrc(ctx, out, 1.3)], (ctx) => {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 2.5; return f;
    });
    this.set(l, Math.min(1, speed) * 0.28);
    if (speed > 0.3 && Math.random() < speed * 0.025) this.squeak();
  }

  /** the scissor lift's hydraulics */
  lift(moving: boolean) {
    const l = this.loop('lift', (ctx, out) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 58; o.connect(out); o.start();
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 117; o2.connect(out); o2.start();
      return [o, o2];
    }, (ctx) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; return f; });
    this.set(l, moving ? 0.22 : 0, 0.08);
  }

  /** a car engine idling in, fading as she stops */
  engine(level: number) {
    const l = this.loop('engine', (ctx, out) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 42;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 11; const lg = ctx.createGain(); lg.gain.value = 6;
      lfo.connect(lg); lg.connect(o.frequency); o.connect(out); o.start(); lfo.start();
      return [o, lfo];
    }, (ctx) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240; return f; });
    this.set(l, level * 0.35, 0.15);
  }

  private eng: { srcs: AudioScheduledSourceNode[]; out: GainNode } | null = null;

  /** one engine voice: oscillators through a distorted, filtered chain; `set` steers the rpm */
  private engineVoice(p: EngineSound, t0: number) {
    const ctx = this.ctx!;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.sfxBus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.connect(out);
    const shaper = ctx.createWaveShaper(), k = (p.drive ?? 2) * 8, n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
    shaper.curve = curve; shaper.connect(lp);
    const pre = ctx.createGain(); pre.gain.value = 0.5; pre.connect(shaper);
    const am = ctx.createGain(); am.gain.value = 1; am.connect(pre);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.connect(am);
    const o2 = ctx.createOscillator(); o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = 0.45; o2.connect(g2); g2.connect(am);
    // the lope: loudness wobbling at half the crank speed
    const lfo = ctx.createOscillator(); lfo.type = 'triangle'; const lg = ctx.createGain(); lg.gain.value = (p.rough ?? 0.4) * 0.7; lfo.connect(lg); lg.connect(am.gain);
    // exhaust breath
    const ns = ctx.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = 0.9; const ng = ctx.createGain(); ng.gain.value = 0.18;
    ns.connect(nf); nf.connect(ng); ng.connect(lp);
    // turbo whistle
    const tw = ctx.createOscillator(); tw.type = 'sine'; const tg = ctx.createGain(); tg.gain.value = 0; tw.connect(tg); tg.connect(out);
    const fire = (rpm: number) => (rpm / 60) * (p.cyl / 2);
    const set = (at: number, rpm: number, tc: number) => {
      o1.frequency.setTargetAtTime(fire(rpm), at, tc); o2.frequency.setTargetAtTime(fire(rpm) / 2, at, tc);
      lfo.frequency.setTargetAtTime(rpm / 120, at, tc);
      lp.frequency.setTargetAtTime(200 + rpm * 0.33, at, tc); nf.frequency.setTargetAtTime(250 + rpm * 0.45, at, tc);
      tw.frequency.setTargetAtTime(900 + rpm * 0.9, at, tc);
      tg.gain.setTargetAtTime((p.turbo ?? 0) * 0.05 * Math.max(0, rpm - p.idle) / (p.rev - p.idle), at, tc * 1.6);
    };
    const srcs: AudioScheduledSourceNode[] = [o1, o2, lfo, ns, tw];
    for (const s of srcs) s.start(t0);
    return { out, set, srcs };
  }

  /** the key turns: the starter cranks, she catches, revs a few times, idles a moment and dies down */
  ignite(p: EngineSound) {
    if (!this.ctx) return;
    this.stopEngine(0.05);
    const t0 = this.ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) { this.burst(0.15, 0.16, 'bandpass', 1100, 600, 2.5, i * 0.21); this.tone(64, 46, 0.14, 0.1, 'square', i * 0.21); }
    const v = this.engineVoice(p, t0), c = t0 + IGNITE.catch;
    v.set(t0, p.idle * 0.3, 0.005);
    v.set(c, p.idle * 2, 0.05); v.set(c + 0.3, p.idle, 0.2);
    for (const r of IGNITE.revs) { v.set(t0 + r, p.rev * (0.75 + Math.random() * 0.25), 0.07); v.set(t0 + r + 0.24, p.idle * 1.1, 0.16); }
    const last = t0 + IGNITE.revs[IGNITE.revs.length - 1];
    v.set(last + 0.8, p.idle, 0.4);
    v.out.gain.setValueAtTime(0, t0); v.out.gain.setTargetAtTime(0.42, c, 0.03);
    v.out.gain.setTargetAtTime(0, last + 1.6, 0.6);       // then she goes quiet; now and then she blips (blip)
    for (const s of v.srcs) s.stop(last + 5);
    this.eng = { srcs: v.srcs, out: v.out };
  }

  /** a lone throttle blip now and then: idle, a short roar, back down, quiet */
  blip(p: EngineSound) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.02, v = this.engineVoice(p, t0);
    v.set(t0, p.idle, 0.005);
    v.set(t0 + 0.25, p.rev * (0.6 + Math.random() * 0.3), 0.07); v.set(t0 + 0.5, p.idle, 0.18);
    if (Math.random() < 0.5) { v.set(t0 + 0.75, p.rev * 0.55, 0.06); v.set(t0 + 0.95, p.idle, 0.18); }
    v.out.gain.setValueAtTime(0, t0); v.out.gain.setTargetAtTime(0.3, t0, 0.05); v.out.gain.setTargetAtTime(0, t0 + 1.1, 0.25);
    for (const s of v.srcs) s.stop(t0 + 2.6);
  }

  /** the idle dies down (end of the wash, another car) */
  stopEngine(fade = 0.8) {
    if (!this.eng || !this.ctx) return;
    const e = this.eng, t = this.ctx.currentTime;
    this.eng = null;
    e.out.gain.cancelScheduledValues(t); e.out.gain.setTargetAtTime(0, t, fade / 3);
    for (const s of e.srcs) s.stop(t + fade + 0.3);
  }

  stopLoops() { for (const l of Object.values(this.loops)) this.set(l, 0, 0.05); }

  // ---------- one-shots ----------

  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private loadSample(url: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    let p = this.loading.get(url);
    if (!p) {
      this.buffers.set(url, null);
      p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
        .then((b) => ctx.decodeAudioData(b)).then((buf) => { this.buffers.set(url, buf); return buf; }).catch(() => null);
      this.loading.set(url, p);
    }
    return p;
  }

  slap() {
    if (!this.sample(SLAP_SFX, 0.85 + Math.random() * 0.15, 0.92 + Math.random() * 0.16)) this.burst(0.08, 0.5, 'lowpass', 1800, 400);
  }

  /** load a car's arrival sound ahead of time (when the car is chosen) */
  prepareArrival(car: string) {
    this.arriveCar = car;
    this.loadSample(arriveUrl(car));
  }

  /** the car drives in: engine, brakes, engine off, on the timeline above; false without audio (not unlocked yet) */
  arrival(car: string) {
    this.stopArrival();
    const ctx = this.ctx;
    if (!ctx) return false;
    const t0 = ctx.currentTime + 0.02, run = ++this.arriveRun;
    // a layer still loading (a car just picked in the garage) joins in step: it starts that far into the file
    const play = (url: string, at: number, gain: number, rate = 1) => {
      void this.loadSample(url).then((buf) => {
        if (!buf || run !== this.arriveRun) return;
        const late = Math.max(0, ctx.currentTime - (t0 + at));
        if (late * rate >= buf.duration) return;
        const src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = buf; src.playbackRate.value = rate; g.gain.value = gain;
        src.connect(g); g.connect(this.sfxBus);
        src.start(t0 + at + late, late * rate);
        this.arriveSrcs.push(src);
      });
    };
    play(arriveUrl(car), 0, 0.9);
    play(ARRIVE_STOP, ARRIVE_AT.stop, 0.8, 0.93 + Math.random() * 0.14); // never quite the same squeal
    play(ARRIVE_OFF, ARRIVE_AT.off, 0.8);
    return true;
  }

  /** cut the arrival short (the step was skipped or the wash restarted) */
  stopArrival() {
    this.arriveRun++;
    for (const s of this.arriveSrcs) { try { s.stop(); } catch { /* not started */ } }
    this.arriveSrcs = [];
  }

  /** water dripping off her (the recorded loop): call every frame, 0..1; fades in and out, loops while on */
  drips(level: number) {
    const ctx = this.ctx;
    if (!ctx || level === this.dripLevel) return;
    const buf = this.buffers.get(DRIPS_SFX);
    if (level > 0 && !this.drip) {
      if (!buf) return; // not loaded yet: try again next frame
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; src.loop = true; g.gain.value = 0;
      src.connect(g); g.connect(this.sfxBus);
      src.start(0, Math.random() * buf.duration);
      this.drip = { src, g };
    }
    this.dripLevel = level;
    const d = this.drip;
    if (!d) return;
    d.g.gain.setTargetAtTime(level * 0.6, ctx.currentTime, 0.5);
    if (level === 0) { d.src.stop(ctx.currentTime + 3); this.drip = null; }
  }

  /** play a decoded effect file on the effects bus; false if it isn't loaded (then the caller synthesises) */
  private sample(url: string, gain = 1, rate = 1) {
    const ctx = this.ctx, buf = this.buffers.get(url);
    if (!ctx || !buf) return false;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = gain; src.playbackRate.value = rate;
    src.connect(g); g.connect(this.sfxBus);
    src.start();
    return true;
  }

  private tone(freq: number, freq2: number, dur: number, peak: number, type: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    this.env(g, t, 0.005, peak, dur); o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }

  private burst(dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, q = 1, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, dur * 0.3, peak, dur * 0.7); s.connect(f); f.connect(g); g.connect(this.sfxBus);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  bubble() { this.tone(500 + Math.random() * 700, 1400 + Math.random() * 900, 0.06, 0.08); }
  squeak() { const f = 1800 + Math.random() * 900; this.tone(f, f * 1.25, 0.09, 0.05, 'triangle'); }
  /** a drop hitting the floor (rate-limited so a shower stays a patter) */
  plink() {
    if (this.buffers.get(DRIPS_SFX)) return; // the recorded drips loop plays instead of the synthesised plinks
    if (!this.ctx || this.ctx.currentTime - this.lastPlink < 0.05) return;
    this.lastPlink = this.ctx.currentTime;
    const f = 1300 + Math.random() * 1500; this.tone(f, f * 0.55, 0.07, 0.07);
  }
  click() { this.tone(1500, 900, 0.03, 0.06, 'square'); }
  /** a step is done: two bright notes */
  stepDone() { this.tone(880, 880, 0.18, 0.12, 'triangle'); this.tone(1320, 1320, 0.3, 0.12, 'triangle', 0.12); }
  /** the lift locks at a level */
  clunk() { this.tone(120, 50, 0.18, 0.35); this.burst(0.08, 0.15, 'lowpass', 900, 300); }
  /** the car starts to shake: a rising whoosh */
  transformStart() {
    this.transformFile = this.sample(TRANSFORM_SFX, 0.9);
    if (!this.transformFile) this.burst(1.4, 0.35, 'bandpass', 300, 3500, 1.4);
  }
  /** the flash: a soft boom and a sparkle */
  flash() {
    if (this.transformFile) return; // the recorded transformation sound already has its own boom
    this.tone(90, 35, 0.9, 0.6); this.burst(0.7, 0.4, 'lowpass', 3000, 200);
    for (let i = 0; i < 6; i++) this.tone(2000 + i * 400, 2600 + i * 400, 0.25, 0.04, 'sine', 0.15 + i * 0.07);
  }
  /** a giant standing up: heavy thump */
  land() { this.tone(70, 30, 0.6, 0.7); this.burst(0.35, 0.25, 'lowpass', 600, 120); }
  /** the finale sweep: a shimmering arpeggio */
  shine() { [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, f, 0.5, 0.07, 'sine', i * 0.09)); }
  twinkle() { const f = 2500 + Math.random() * 2500; this.tone(f, f * 1.1, 0.12, 0.025); }
  /** a reaction: a giggle (sponge), a gasp (cold hose), a purr (cloth), a huff (rude) */
  react(good: boolean, tool: 'sponge' | 'hose' | 'cloth') {
    if (!good) { this.tone(330, 220, 0.16, 0.12, 'triangle'); this.tone(260, 170, 0.22, 0.12, 'triangle', 0.14); return; }
    if (tool === 'hose') { this.burst(0.18, 0.2, 'bandpass', 2500, 900, 2); this.tone(880, 520, 0.2, 0.08, 'sine', 0.05); return; }
    if (tool === 'cloth') { this.tone(440, 560, 0.35, 0.07, 'sine'); this.tone(560, 470, 0.3, 0.06, 'sine', 0.3); return; }
    for (let i = 0; i < 4; i++) this.tone(620 + i * 90, 820 + i * 90, 0.07, 0.07, 'triangle', i * 0.08);
  }
  /** a secret found */
  secret() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.3, 0.07, 'triangle', i * 0.07)); }
  door() { this.burst(0.9, 0.18, 'lowpass', 400, 160, 0.7); }

  // ---------- files ----------

  private musicLevel = 0;
  private musicTimer = 0;
  /**
   * Background music of the wash (sponge → hose → cloth): 1 = full, between 0 and 1 = ducked (the transformation),
   * 0 = fades out and pauses; it picks up where it stopped. Volume eases over ~1.5 s.
   */
  washMusic(level: number) {
    this.musicLevel = level;
    if (level > 0 && !this.music && !this.missing.has('music')) {
      const a = new Audio('assets/music/wash.mp3');
      a.loop = true; a.volume = 0;
      a.addEventListener('error', () => { this.missing.add('music'); this.music = null; });
      this.music = a;
    }
    const a = this.music;
    if (!a) return;
    if (level > 0 && a.paused) void a.play().catch(() => {});
    if (this.musicTimer) return;
    this.musicTimer = window.setInterval(() => {
      const m = this.music, target = settings.music * MUSIC_GAIN * this.musicLevel;
      if (!m) { clearInterval(this.musicTimer); this.musicTimer = 0; return; }
      const v = m.volume + (target - m.volume) * 0.12;
      m.volume = Math.abs(target - v) < 0.004 ? target : Math.min(1, Math.max(0, v));
      if (m.volume === target) {
        if (target === 0) m.pause();
        clearInterval(this.musicTimer); this.musicTimer = 0;
      }
    }, 50);
  }

  /** a character's line, if its voice file exists */
  say(carId: string, line: string) {
    const url = `assets/voice/${getLang()}/${carId}_${line}.mp3`;
    if (this.missing.has(url)) return;
    this.voice?.pause();
    const a = new Audio(url);
    a.volume = settings.voice;
    a.addEventListener('error', () => this.missing.add(url));
    this.voice = a;
    void a.play().catch(() => {});
  }
}

export const audio = new GameAudio();
