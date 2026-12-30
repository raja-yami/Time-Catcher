export const PERSONAL_STORAGE_KEY = 'time-catcher:personal:v1';
export const THEME_STORAGE_KEY = 'time-catcher:theme:v1';
export const STORAGE_SCHEMA_VERSION = 1;

function resolveStorage(explicitStorage) {
  if (explicitStorage !== undefined) return explicitStorage;
  try {
    return globalThis.localStorage ?? null;
  } catch (err) {
    if (err instanceof Error) return null;
    return null;
  }
}

function isValidModeState(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  if (candidate.mode !== 'personal') return false;
  if (!Number.isInteger(candidate.version) || candidate.version < 1) return false;
  if (!Array.isArray(candidate.tasks)) return false;
  if (!Array.isArray(candidate.slots)) return false;
  if (!Array.isArray(candidate.sessions)) return false;
  return true;
}

export function loadPersonalState(explicitStorage = undefined) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return { ok: false, state: null, available: false };
  }

  let raw = null;
  try {
    raw = storage.getItem(PERSONAL_STORAGE_KEY);
  } catch (err) {
    if (err instanceof Error) {
      return { ok: false, state: null, available: false, error: err.message };
    }
    return { ok: false, state: null, available: false };
  }

  if (!raw) {
    return { ok: true, state: null, available: true };
  }

  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.schemaVersion === STORAGE_SCHEMA_VERSION &&
      isValidModeState(parsed.state)
    ) {
      return { ok: true, state: parsed.state, available: true };
    }
    return { ok: false, state: null, available: true, error: 'Unsupported stored schema.' };
  } catch (err) {
    if (err instanceof Error) {
      return { ok: false, state: null, available: true, error: err.message };
    }
    return { ok: false, state: null, available: true };
  }
}

export function savePersonalState(state, explicitStorage = undefined) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return { ok: false, available: false };
  }
  if (!isValidModeState(state)) {
    return { ok: false, available: true, error: 'Only valid personal state can be persisted.' };
  }

  try {
    const payload = JSON.stringify({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      state,
    });
    storage.setItem(PERSONAL_STORAGE_KEY, payload);
    return { ok: true, available: true };
  } catch (err) {
    if (err instanceof Error) {
      return { ok: false, available: false, error: err.message };
    }
    return { ok: false, available: false };
  }
}

export function hasPersonalData(state) {
  return Boolean(state && (state.tasks.length > 0 || state.slots.length > 0));
}

export function loadThemePreference(explicitStorage = undefined) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return 'light';
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch (err) {
    if (err instanceof Error) return 'light';
    return 'light';
  }
}

export function saveThemePreference(theme, explicitStorage = undefined) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return { ok: false, available: false };
  const normalized = theme === 'dark' ? 'dark' : 'light';
  try {
    storage.setItem(THEME_STORAGE_KEY, normalized);
    return { ok: true, available: true };
  } catch (err) {
    if (err instanceof Error) {
      return { ok: false, available: false, error: err.message };
    }
    return { ok: false, available: false };
  }
}
