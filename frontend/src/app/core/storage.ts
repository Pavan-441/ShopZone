// localStorage is unavailable during SSR and can throw in private mode, so every access goes through here.
export const storage = {
  get(key: string): string | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {
      /* storage full or blocked */
    }
  },
  remove(...keys: string[]): void {
    try {
      if (typeof localStorage !== 'undefined') keys.forEach(k => localStorage.removeItem(k));
    } catch {
      /* storage blocked */
    }
  },
  getJson<T>(key: string, fallback: T): T {
    const raw = storage.get(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },
  setJson(key: string, value: unknown): void {
    storage.set(key, JSON.stringify(value));
  }
};
