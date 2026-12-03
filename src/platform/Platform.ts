/**
 * Everything that differs between Web and Steam (Electron) goes through this interface.
 * Web: localStorage. Steam: file + Steam Cloud + achievements (added in stage 6).
 */
export interface Platform {
  readonly kind: 'web' | 'steam';
  /** free Web demo — only cars with demo: true */
  readonly demo: boolean;
  load<T>(key: string): T | null;
  save<T>(key: string, value: T): void;
  unlockAchievement(id: string): void;
}

class WebPlatform implements Platform {
  readonly kind = 'web' as const;
  // ?full in the address shows every car while developing (the published demo build keeps only its two)
  readonly demo = import.meta.env.VITE_DEMO !== '0' && !(import.meta.env.DEV && location.search.includes('full'));
  load<T>(key: string): T | null {
    try {
      const v = localStorage.getItem('rw_' + key);
      return v == null ? null : (JSON.parse(v) as T);
    } catch {
      return null;
    }
  }
  save<T>(key: string, value: T) {
    try { localStorage.setItem('rw_' + key, JSON.stringify(value)); } catch { /* private mode, quota */ }
  }
  unlockAchievement(id: string) {
    if (import.meta.env.DEV) console.info('[achievement]', id);
  }
}

export const platform: Platform = new WebPlatform();
