import { settings, saveSettings, resetProgress, type Settings } from '../meta/state';
import { t } from '../i18n';

/** Settings screen: language, graphics, volumes, progress reset. Every change is saved at once. */
export class SettingsPanel {
  onChange: (key: keyof Settings) => void = () => {};
  onReset: () => void = () => {};
  /** replay the tutorial (now, if the rinse is on) */
  onTutorial: () => void = () => {};
  private resetBtn: HTMLButtonElement;
  private sure = 0;

  constructor(private el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('.seg').forEach((seg) => {
      const key = seg.dataset.set as 'lang' | 'quality';
      seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
        (settings as unknown as Record<string, string>)[key] = b.dataset.v!;
        this.commit(key);
      }));
    });
    el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => {
      const key = r.dataset.set as 'music' | 'sfx' | 'voice';
      r.addEventListener('input', () => { settings[key] = Number(r.value); this.commit(key); });
    });
    const tut = el.querySelector<HTMLButtonElement>('.stut')!;
    tut.addEventListener('click', () => { tut.textContent = t('set.tutorialDone'); this.onTutorial(); });
    this.resetBtn = el.querySelector('.sreset:not(.stut)')!;
    this.resetBtn.addEventListener('click', () => {
      if (performance.now() - this.sure > 3000) {
        this.sure = performance.now();
        this.resetBtn.classList.add('sure');
        this.resetBtn.textContent = t('set.resetSure');
        return;
      }
      resetProgress();
      this.sure = 0;
      this.resetBtn.classList.remove('sure');
      this.resetBtn.textContent = t('set.resetDone');
      this.onReset();
    });
    el.querySelector('.sclose')!.addEventListener('click', () => this.hide());
    el.addEventListener('click', (e) => { if (e.target === el) this.hide(); });
  }

  private commit(key: keyof Settings) {
    saveSettings();
    this.sync();
    this.onChange(key);
  }

  sync() {
    this.el.querySelectorAll<HTMLElement>('.seg').forEach((seg) => {
      const v = (settings as unknown as Record<string, string>)[seg.dataset.set!];
      seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    });
    this.el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => { r.value = String(settings[r.dataset.set as 'music']); });
  }

  show() {
    this.sync();
    this.sure = 0;
    this.resetBtn.classList.remove('sure');
    this.resetBtn.textContent = t('set.reset');
    this.el.classList.add('show');
  }

  hide() { this.el.classList.remove('show'); }
}
