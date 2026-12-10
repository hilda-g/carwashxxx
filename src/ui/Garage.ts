import type { CarDef } from '../data/cars';
import { t, tr } from '../i18n';
import { record, isUnlocked, fmtTime } from '../meta/state';

/**
 * Car select. A washed car shows her robot art and best time; an open one shows only a glowing
 * silhouette ("who's inside?"); the rest stay dark until the previous car is washed.
 */
export class Garage {
  private cards: HTMLElement;
  onPick: (index: number) => void = () => {};

  constructor(private el: HTMLElement, private cars: CarDef[], private teaser: boolean) {
    this.cards = el.querySelector('.cards')!;
    el.querySelector('.gclose')!.addEventListener('click', () => this.hide());
  }

  show(current: number) {
    this.render(current);
    this.el.classList.add('show');
  }

  hide() { this.el.classList.remove('show'); }
  get open() { return this.el.classList.contains('show'); }

  render(current = -1) {
    const ids = this.cars.map((c) => c.id);
    this.cards.replaceChildren();
    this.cars.forEach((car, i) => {
      const rec = record(car.id), open = isUnlocked(ids, i);
      const b = document.createElement('button');
      b.className = 'card' + (rec ? '' : open ? ' mystery' : ' locked') + (i === current ? ' current' : '');
      b.disabled = !open;
      // not washed yet: only the car's silhouette, the girl stays a surprise
      const src = rec ? car.art : car.car.replace(/car\.glb$/, 'silhouette.webp');
      if (src) {
        const img = document.createElement('img'); img.src = src; img.alt = '';
        if (rec) img.style.scale = String(car.artScale ?? 1); else img.className = 'sil';
        b.append(img);
      }
      if (open && !rec) { const bd = document.createElement('span'); bd.className = 'badge'; bd.textContent = t('garage.new'); b.append(bd); }
      const name = document.createElement('b');
      name.textContent = rec ? tr(car.name) : t('garage.secret');
      const sub = document.createElement('small');
      sub.textContent = rec ? `${t('garage.best', { time: fmtTime(rec.best) })} · ${t('garage.washed', { n: rec.count })}` : '';
      b.append(name, sub);
      b.addEventListener('click', () => { this.hide(); this.onPick(i); });
      this.cards.append(b);
    });
    if (this.teaser) {
      const d = document.createElement('div');
      d.className = 'card teaser';
      d.innerHTML = '<b></b><small></small>';
      d.querySelector('b')!.textContent = t('garage.more');
      d.querySelector('small')!.textContent = t('garage.moreSub');
      this.cards.append(d);
    }
  }
}
