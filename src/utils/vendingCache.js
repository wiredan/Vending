const memoryStore = new Map();

function normalizeScope(scope) {
  const clean = String(scope || 'guest').trim();
  return clean || 'guest';
}

function makeKey(key, scope) {
  return `wiredan_vending::${normalizeScope(scope)}::${String(key || '').trim()}`;
}

function safeStorageCall(fn, fallback = null) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) {
      return fallback;
    }
    return fn(localStorage);
  } catch {
    return fallback;
  }
}

export const vendingCache = {
  get(key, fallback = null, scope = 'guest') {
    const fullKey = makeKey(key, scope);
    if (memoryStore.has(fullKey)) {
      return memoryStore.get(fullKey);
    }
    const raw = safeStorageCall((storage) => storage.getItem(fullKey), null);
    if (raw === null) return fallback;
    try {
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
    safeStorageCall((storage) => {
      storage.setItem(fullKey, JSON.stringify(value));
    });
    return value;
  },

  remove(key, scope = 'guest') {
    const fullKey = makeKey(key, scope);
    memoryStore.delete(fullKey);
    safeStorageCall((storage) => {
      storage.removeItem(fullKey);
    });
  },

  clearScope(scope = 'guest') {
    const prefix = `wiredan_vending::${normalizeScope(scope)}::`;
    for (const k of Array.from(memoryStore.keys())) {
      if (k.startsWith(prefix)) {
        memoryStore.delete(k);
      }
    }
    safeStorageCall((storage) => {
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
    });
  }
};
