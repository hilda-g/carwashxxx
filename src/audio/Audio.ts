// All game sound. Effects are synthesised with WebAudio (no files, no licences); music and voice lines are
// plain files that are played when they exist (assets/music/theme.mp3, assets/voice/<lang>/<car>_<line>.mp3).
import { settings } from '../meta/state';
import { getLang } from '../i18n';

type Loop = { src: AudioScheduledSourceNode[]; gain: GainNode; filter?: BiquadFilterNode };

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
    this.startMusic();
  }

  applyVolumes() {
    if (this.music) this.music.volume = settings.music * 0.5;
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

  stopLoops() { for (const l of Object.values(this.loops)) this.set(l, 0, 0.05); }

  // ---------- one-shots ----------

  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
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
  transformStart() { this.burst(1.4, 0.35, 'bandpass', 300, 3500, 1.4); }
  /** the flash: a soft boom and a sparkle */
  flash() {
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

  private startMusic() {
    if (this.music || this.missing.has('music')) return;
    const a = new Audio('assets/music/theme.mp3');
    a.loop = true; a.volume = settings.music * 0.5;
    a.addEventListener('error', () => { this.missing.add('music'); this.music = null; });
    this.music = a;
    void a.play().catch(() => {});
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
