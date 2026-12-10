// First-time tutorial for the robot part of the wash: a card with the current step and its controls, and a
// spotlight on the panel it is about. Each step is ticked off by doing it; "Next" and "Skip" are there too.
import { t as tx, type Key } from '../i18n';
import { platform } from '../platform/Platform';

/** what the tutorial reads from the game every frame */
export interface TutorialProbe {
  /** camera distance from her, and its angle round her */
  radius: number;
  yaw: number;
  pressure: number;
  liftLevel: number;
}

interface Step {
  key: Key;
  /** element to light up (none: a free card at the top) */
  target?: string;
  /** what she says in her bubble as the step begins */
  say?: Key;
  /** done once this is true (measured against the probe at the step's start) */
  done: (now: TutorialProbe, start: TutorialProbe) => boolean;
}

const STEPS: Step[] = [
  { key: 'tut.zoom', say: 'tut.say.zoom', done: (n, s) => n.radius < s.radius * 0.85 },
  { key: 'tut.turn', done: (n, s) => Math.abs(n.yaw - s.yaw) > 0.6 },
  { key: 'tut.pressure', target: '#pressure', say: 'tut.say.pressure', done: (n, s) => n.pressure !== s.pressure },
  { key: 'tut.lift', target: '#lift', done: (n) => n.liftLevel > 0 },
  { key: 'tut.wish', target: '#wish', say: 'tut.say.wish', done: () => false }, // closes on the next click anywhere
];

const SAVE = 'tutorial';

export class Tutorial {
  private root: HTMLElement;
  private spot: HTMLElement;
  private card: HTMLElement;
  private i = -1;
  private start: TutorialProbe | null = null;
  private doneAt = 0;
  /** the step the game should know about: the wish card shows from the last step on */
  get step() { return this.i; }
  get active() { return this.i >= 0; }
  get wishStep() { return this.i === STEPS.length - 1; }
  /** her line for the current step, if any */
  get sayKey() { return this.i >= 0 ? STEPS[this.i].say : undefined; }
  /** called when the tutorial ends (finished or skipped) */
  onEnd: () => void = () => {};
  /** called when a step begins */
  onStep: (i: number) => void = () => {};

  static get seen() { return !!platform.load<boolean>(SAVE); }
  /** show it again (settings: replay the tutorial; progress reset) */
  static forget() { platform.save(SAVE, false); }

  constructor(stage: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'tut';
    this.root.innerHTML = '<div class="spot"></div><div class="tbox"><div class="hd"><span class="n"></span><button class="skip"></button></div><p></p><button class="next"></button></div>';
    stage.appendChild(this.root);
    this.spot = this.root.querySelector('.spot')!;
    this.card = this.root.querySelector('.tbox')!;
    this.card.querySelector<HTMLButtonElement>('.skip')!.addEventListener('click', () => this.end());
    this.card.querySelector<HTMLButtonElement>('.next')!.addEventListener('click', () => this.next());
  }

  begin(p: TutorialProbe) {
    this.i = -1;
    this.root.classList.add('show');
    this.next(p);
  }

  private probe: TutorialProbe | null = null;

  private next(p = this.probe) {
    this.i++;
    if (this.i >= STEPS.length) { this.end(); return; }
    this.start = p ? { ...p } : null;
    this.doneAt = 0;
    const s = STEPS[this.i];
    this.card.querySelector('.n')!.textContent = tx('tut.step', { n: this.i + 1, m: STEPS.length });
    this.card.querySelector('p')!.innerHTML = tx(s.key); // our own strings: may hold <kbd> keys
    this.card.querySelector('.skip')!.textContent = tx('tut.skip');
    this.card.querySelector('.next')!.textContent = tx(this.i === STEPS.length - 1 ? 'tut.ok' : 'tut.next');
    this.card.classList.remove('ok');
    this.root.classList.toggle('free', !s.target);
    // the last step goes away with the player's next click, wherever it lands (the click still works as usual)
    if (this.i === STEPS.length - 1) {
      const close = () => { removeEventListener('pointerdown', close, true); if (this.wishStep) this.end(); };
      setTimeout(() => addEventListener('pointerdown', close, true), 300);
    }
    this.onStep(this.i);
  }

  end() {
    if (this.i < 0) return;
    this.i = -1;
    this.root.classList.remove('show');
    platform.save(SAVE, true);
    this.onEnd();
  }

  /** every frame while active: tick the step off when done, keep the spotlight on its panel */
  update(p: TutorialProbe, time: number) {
    if (this.i < 0) return;
    this.probe = p;
    if (!this.start) this.start = { ...p };
    const s = STEPS[this.i];
    if (!this.doneAt && s.done(p, this.start)) { this.doneAt = time; this.card.classList.add('ok'); }
    if (this.doneAt && time - this.doneAt > 0.7) { this.next(p); return; }
    const el = s.target ? document.querySelector<HTMLElement>(s.target) : null;
    const host = this.root.getBoundingClientRect();
    if (el && el.offsetParent) {
      const r = el.getBoundingClientRect(), pad = 8;
      Object.assign(this.spot.style, {
        display: 'block',
        left: `${r.left - host.left - pad}px`, top: `${r.top - host.top - pad}px`,
        width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
      });
      // the card sits beside the lit panel, on the side with more room
      const cw = this.card.offsetWidth, ch = this.card.offsetHeight;
      const right = r.left - host.left < host.width / 2;
      let x = right ? r.right - host.left + 24 : r.left - host.left - cw - 24;
      let y = r.top - host.top + r.height / 2 - ch / 2;
      x = Math.max(12, Math.min(host.width - cw - 12, x));
      y = Math.max(12, Math.min(host.height - ch - 12, y));
      this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    } else {
      this.spot.style.display = 'none';
      // no panel to point at: bottom right, clear of her face
      const cw = this.card.offsetWidth, ch = this.card.offsetHeight;
      this.card.style.transform = `translate(${Math.round(host.width - cw - 90)}px, ${Math.round(host.height - ch - 20)}px)`;
    }
  }
}
