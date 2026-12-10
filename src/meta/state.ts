// Player settings and progress, saved through the platform (localStorage on Web, file + Steam Cloud later).
import { platform } from '../platform/Platform';
import type { Lang } from '../i18n';

export type Quality = 'high' | 'medium' | 'low';

export interface Settings {
  lang: Lang;
  quality: Quality;
  /** 0..1 */
  music: number;
  sfx: number;
  voice: number;
}

const defaults = (): Settings => ({
  lang: (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en',
  quality: 'high',
  music: 0.6,
  sfx: 0.8,
  voice: 1,
});

export const settings: Settings = { ...defaults(), ...(platform.load<Partial<Settings>>('settings') ?? {}) };
export const saveSettings = () => platform.save('settings', settings);

export interface CarRecord {
  /** washes finished */
  count: number;
  /** fastest wash, seconds */
  best: number;
}

interface Progress { washed: Record<string, CarRecord> }

const progress: Progress = platform.load<Progress>('progress') ?? { washed: {} };

export const record = (id: string): CarRecord | undefined => progress.washed[id];

/** a finished wash: count it and keep the best time */
export function recordWash(id: string, seconds: number) {
  const r = progress.washed[id] ?? { count: 0, best: seconds }; // (Infinity would not survive JSON)
  r.count++;
  r.best = Math.min(r.best, seconds);
  progress.washed[id] = r;
  platform.save('progress', progress);
}

/**
 * true: every car open from the start (testing). false (release): the first car is open and each
 * next one opens once the previous one has been washed.
 */
export const UNLOCK_ALL = false;

export function isUnlocked(ids: string[], index: number) {
  return UNLOCK_ALL || index === 0 || !!progress.washed[ids[index - 1]];
}

export function resetProgress() {
  progress.washed = {};
  platform.save('progress', progress);
  platform.save('comics', {});
  platform.save('tutorial', false); // the tutorial shows again too
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
