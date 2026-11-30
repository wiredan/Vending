const memoryStore = new Map();

function normalizeScope(scope) {
  const clean = String(scope || 'guest').trim();
  return clean || 'guest';
}

function makeKey(key, scope) {
  return `wiredan_vending::${normalizeScope(scope)}::${String(key || '').trim()}`;
}

function getStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      return localStorage;
    }
  } catch {}
  return null;
}

export const vendingCache = {
  get(key, fallback = null, scope = 'guest') {
    const fullKey = makeKey(key, scope);
    if (memoryStore.has(fullKey)) {
      return memoryStore.get(fullKey);
    }
    try {
      const storage = getStorage();
      const raw = storage ? storage.getItem(fullKey) : null;
      if (raw === null || raw === undefined) return fallback;
      const parsed = JSON.parse(raw);
      memoryStore.set(fullKey, parsed);
      return parsed;
    } catch {
      return fallback;
    }
  },

  set(key, value, scope = 'guest') {
    const fullKey = makeKey(key, scope);
    memoryStore.set(fullKey, value);
    try {
      const storage = getStorage();
      if (storage) {
        storage.setItem(fullKey, JSON.stringify(value));
      }
    } catch {}
    return value;
  },

  remove(key, scope = 'guest') {
    const fullKey = makeKey(key, scope);
    memoryStore.delete(fullKey);
    try {
      const storage = getStorage();
      if (storage) {
        storage.removeItem(fullKey);
      }
    } catch {}
  },

  clearScope(scope = 'guest') {
    const prefix = `wiredan_vending::${normalizeScope(scope)}::`;
    for (const k of Array.from(memoryStore.keys())) {
      if (k.startsWith(prefix)) {
        memoryStore.delete(k);
      }
    }
    try {
      const storage = getStorage();
      if (storage) {
        const keysToRemove = [];
        for (let i = 0; i < storage.length; i += 1) {
          const k = storage.key(i);
          if (k && k.startsWith(prefix)) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          storage.removeItem(k);
        }
      }
    } catch {}
  }
};
