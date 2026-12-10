/**
 * The "hero card" from the 3D Robo Wash experiment: a full-screen 2D splash on a red radial background
 * with spinning rays and a slanted slash, the character's 2D art on the right, text on the left.
 * Used here in its "end" variant after a wash: pink-red light, gold slash, a gloss sweeping over the art,
 * rising hearts, result chips and the next buttons.
 */

export interface PackshotData {
  art: string;
  artScale?: number;
  name: string;
  line: string;
  chips: { label: string; value: string }[];
  /** label of the main button ("Следующая машина" / "Продолжить") */
  next: string;
}

export class Packshot {
  private onAgain: () => void = () => {};
  private onNext: () => void = () => {};

  constructor(private el: HTMLElement) {
    el.querySelector('[data-act=again]')!.addEventListener('click', () => { this.hide(); this.onAgain(); });
    el.querySelector('[data-act=next]')!.addEventListener('click', () => { this.hide(); this.onNext(); });
  }

  show(d: PackshotData, onAgain: () => void, onNext: () => void) {
    this.onAgain = onAgain; this.onNext = onNext;
    const el = this.el;
    const img = el.querySelector<HTMLImageElement>('.girl2d')!;
    img.src = d.art;
    img.style.scale = String(d.artScale ?? 1);
    el.querySelector<HTMLElement>('.gloss')!.style.scale = String(d.artScale ?? 1);
    // the gloss sweep is masked by the art's own alpha
    el.querySelector<HTMLElement>('.gloss')!.style.setProperty('--art', `url("${d.art}")`);
    el.querySelector('.name')!.textContent = d.name;
    el.querySelector('.line')!.textContent = d.line;
    el.querySelector('.stats')!.innerHTML = d.chips.map((c) => `<span class="chip">${c.label} <em>${c.value}</em></span>`).join('');
    el.querySelector<HTMLButtonElement>('[data-act=next]')!.textContent = d.next;
    // restart the entrance animations
    el.querySelectorAll<HTMLElement>('.anim').forEach((a) => { a.style.animation = 'none'; void a.offsetWidth; a.style.animation = ''; });
    this.fillParticles();
    el.classList.add('show');
  }

  hide() { this.el.classList.remove('show'); }

  private fillParticles() {
    // no sparkles over the art: they got in the way of looking at her
    const hearts = this.el.querySelector('.hearts')!;
    hearts.innerHTML = '';
    for (let i = 0; i < 12; i++) {
      const b = document.createElement('b');
      b.textContent = '♥';
      b.style.left = 10 + Math.random() * 80 + '%';
      b.style.animationDelay = (Math.random() * 3).toFixed(2) + 's';
      b.style.fontSize = 14 + Math.random() * 22 + 'px';
      hearts.appendChild(b);
    }
  }
}
