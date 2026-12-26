/** Per-tab storage. It is cleared when the tab closes, and it may be blocked, so every call is guarded. */
export function readTab<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeTab(key: string, value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The chat still works, it just won't survive a refresh.
  }
}
