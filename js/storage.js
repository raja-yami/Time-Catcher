import { cloneState } from './state.js';
import { normalizeTimeInState } from './engine/scheduling.js';
import { intervalsOverlap, validateSchedule } from './engine/validation.js';

export const PERSONAL_STORAGE_KEY = 'time-catcher:personal:v1';
export const THEME_STORAGE_KEY = 'time-catcher:theme:v1';
export const STORAGE_SCHEMA_VERSION = 1;

const VALID_TYPES = new Set(['flexible', 'single']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);
const VALID_SLOT_STATUSES = new Set(['active', 'cancelled']);
const VALID_ALLOC_TYPES = new Set(['automatic', 'manual']);
const GENERATED_ID_PATTERN = /^(task|slot|session|res)-(\d+)$/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPositiveSafeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isSafeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function resolveStorage(explicitStorage) {
  if (explicitStorage !== undefined) return explicitStorage;
  try {
    return globalThis.localStorage ?? null;
  } catch (err) {
    if (err instanceof Error) return null;
    return null;
  }
}

export function validatePersonalStateStructure(candidate) {
  if (!isPlainObject(candidate)) {
    return { valid: false, error: 'Personal state must be an object.' };
  }
  if (candidate.mode !== 'personal') {
    return { valid: false, error: 'Stored state mode must be personal.' };
  }
  if (!isPositiveSafeInt(candidate.version)) {
    return { valid: false, error: 'State version must be a positive safe integer.' };
  }
  if (!isPositiveSafeInt(candidate.nextOrder)) {
    return { valid: false, error: 'State nextOrder must be a positive safe integer.' };
  }
  if (!isPositiveSafeInt(candidate.nextId)) {
    return { valid: false, error: 'State nextId must be a positive safe integer.' };
  }
  if (!Array.isArray(candidate.tasks) || !Array.isArray(candidate.slots) || !Array.isArray(candidate.sessions)) {
    return { valid: false, error: 'Tasks, slots, and sessions must be arrays.' };
  }

  let maxGeneratedId = 0;
  const trackGeneratedId = (id) => {
    const match = GENERATED_ID_PATTERN.exec(id);
    if (!match) return;
    const numeric = Number(match[2]);
    if (Number.isSafeInteger(numeric) && numeric > maxGeneratedId) {
      maxGeneratedId = numeric;
    }
  };

  const taskIds = new Set();
  const taskOrders = new Set();
  const taskMap = new Map();
  let maxTaskOrder = 0;

  for (const task of candidate.tasks) {
    if (!isPlainObject(task)) {
      return { valid: false, error: 'Each task must be an object.' };
    }
    if (!isNonEmptyString(task.id) || taskIds.has(task.id)) {
      return { valid: false, error: 'Task IDs must be unique non-empty strings.' };
    }
    if (!isNonEmptyString(task.name)) {
      return { valid: false, error: 'Task names must be non-empty strings.' };
    }
    if (!isSafeInt(task.due)) {
      return { valid: false, error: 'Task deadline must be a safe integer.' };
    }
    if (!isSafeInt(task.remainingMinutes) || task.remainingMinutes < 0) {
      return { valid: false, error: 'Task remainingMinutes must be a non-negative safe integer.' };
    }
    if (!VALID_TYPES.has(task.type)) {
      return { valid: false, error: 'Task type must be flexible or single.' };
    }
    if (!VALID_PRIORITIES.has(task.priority)) {
      return { valid: false, error: 'Task priority must be high, medium, or low.' };
    }
    if (!isPositiveSafeInt(task.order) || taskOrders.has(task.order)) {
      return { valid: false, error: 'Task order must be a unique positive safe integer.' };
    }
    if (task.type === 'flexible') {
      if (!isPositiveSafeInt(task.minimumSession)) {
        return { valid: false, error: 'Flexible task minimumSession must be a positive safe integer.' };
      }
      if (task.remainingMinutes > 0 && task.remainingMinutes < task.minimumSession) {
        return { valid: false, error: 'Flexible task remainingMinutes is below minimumSession.' };
      }
    } else if (task.minimumSession !== null) {
      return { valid: false, error: 'Single-session task minimumSession must be null.' };
    }

    taskIds.add(task.id);
    taskOrders.add(task.order);
    taskMap.set(task.id, task);
    if (task.order > maxTaskOrder) maxTaskOrder = task.order;
    trackGeneratedId(task.id);
  }

  if (candidate.nextOrder <= maxTaskOrder) {
    return { valid: false, error: 'State nextOrder must exceed all existing task orders.' };
  }

  const slotIds = new Set();
  const slotMap = new Map();
  const reservationIds = new Set();
  const activeSlots = [];

  for (const slot of candidate.slots) {
    if (!isPlainObject(slot)) {
      return { valid: false, error: 'Each slot must be an object.' };
    }
    if (!isNonEmptyString(slot.id) || slotIds.has(slot.id)) {
      return { valid: false, error: 'Slot IDs must be unique non-empty strings.' };
    }
    if (!isNonEmptyString(slot.label)) {
      return { valid: false, error: 'Slot labels must be non-empty strings.' };
    }
    if (!isSafeInt(slot.start) || !isSafeInt(slot.end) || slot.end <= slot.start) {
      return { valid: false, error: 'Slot interval must be valid safe integers with end > start.' };
    }
    if (!VALID_SLOT_STATUSES.has(slot.status)) {
      return { valid: false, error: 'Slot status must be active or cancelled.' };
    }
    if (typeof slot.reservationNeedsReview !== 'boolean') {
      return { valid: false, error: 'Slot reservationNeedsReview must be a boolean.' };
    }
    if (slot.reservationId !== null) {
      if (!isNonEmptyString(slot.reservationId) || reservationIds.has(slot.reservationId)) {
        return { valid: false, error: 'Slot reservationId must be null or a unique non-empty string.' };
      }
      if (slot.status === 'cancelled') {
        return { valid: false, error: 'Cancelled slot must not hold a reservationId lock.' };
      }
      reservationIds.add(slot.reservationId);
      trackGeneratedId(slot.reservationId);
    }
    if (slot.reservedTaskId !== null) {
      if (!isNonEmptyString(slot.reservedTaskId) || !taskMap.has(slot.reservedTaskId)) {
        return { valid: false, error: 'Slot reservedTaskId must reference an existing task.' };
      }
    }
    if (slot.reservationId !== null && slot.reservedTaskId === null) {
      return { valid: false, error: 'Locked slot must specify reservedTaskId.' };
    }

    slotIds.add(slot.id);
    slotMap.set(slot.id, slot);
    trackGeneratedId(slot.id);
    if (slot.status === 'active') activeSlots.push(slot);
  }

  activeSlots.sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  for (let i = 1; i < activeSlots.length; i += 1) {
    if (intervalsOverlap(activeSlots[i - 1].start, activeSlots[i - 1].end, activeSlots[i].start, activeSlots[i].end)) {
      return { valid: false, error: 'Active slots must not overlap.' };
    }
  }

  const sessionIds = new Set();
  const sortedSessions = [];

  for (const session of candidate.sessions) {
    if (!isPlainObject(session)) {
      return { valid: false, error: 'Each session must be an object.' };
    }
    if (!isNonEmptyString(session.id) || sessionIds.has(session.id)) {
      return { valid: false, error: 'Session IDs must be unique non-empty strings.' };
    }
    if (!isNonEmptyString(session.taskId) || !taskMap.has(session.taskId)) {
      return { valid: false, error: 'Session taskId must reference an existing task.' };
    }
    if (!isNonEmptyString(session.slotId) || !slotMap.has(session.slotId)) {
      return { valid: false, error: 'Session slotId must reference an existing slot.' };
    }
    if (!isSafeInt(session.start) || !isSafeInt(session.end) || session.end <= session.start) {
      return { valid: false, error: 'Session interval must be valid safe integers with end > start.' };
    }
    if (!VALID_ALLOC_TYPES.has(session.allocationType)) {
      return { valid: false, error: 'Session allocationType must be automatic or manual.' };
    }
    if (session.reservationId !== null && !isNonEmptyString(session.reservationId)) {
      return { valid: false, error: 'Session reservationId must be null or a non-empty string.' };
    }
    if (!isNonEmptyString(session.allocationStatus)) {
      return { valid: false, error: 'Session allocationStatus must be a non-empty string.' };
    }
    if (!Array.isArray(session.fragments) || session.fragments.length === 0) {
      return { valid: false, error: 'Session fragments must be a non-empty array.' };
    }
    for (const frag of session.fragments) {
      if (!isPlainObject(frag)) {
        return { valid: false, error: 'Each session fragment must be an object.' };
      }
      if (!isSafeInt(frag.start) || !isSafeInt(frag.end) || frag.end <= frag.start) {
        return { valid: false, error: 'Fragment interval must be valid safe integers with end > start.' };
      }
      if (frag.start < session.start || frag.end > session.end) {
        return { valid: false, error: 'Fragment bounds must stay within its session.' };
      }
      if (!isNonEmptyString(frag.origin)) {
        return { valid: false, error: 'Fragment origin must be a non-empty string.' };
      }
    }

    sessionIds.add(session.id);
    trackGeneratedId(session.id);
    if (session.reservationId !== null) {
      trackGeneratedId(session.reservationId);
    }
    sortedSessions.push(session);
  }

  if (candidate.nextId <= maxGeneratedId) {
    return { valid: false, error: 'State nextId must exceed all generated entity IDs.' };
  }

  const scheduleCheck = validateSchedule(candidate, undefined);
  if (!scheduleCheck.valid) {
    return {
      valid: false,
      error: scheduleCheck.errors[0]?.message ?? 'Stored schedule invariants failed.',
    };
  }

  return { valid: true, error: null };
}

function isQuotaError(err) {
  if (!err) return false;
  const name = String(err.name ?? '');
  const message = String(err.message ?? '').toLowerCase();
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || message.includes('quota');
}

export function loadPersonalState(explicitStorage = undefined, referenceNow = undefined) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return {
      ok: false,
      status: 'unavailable',
      state: null,
      raw: null,
      available: false,
      error: 'Browser storage is unavailable.',
    };
  }

  let raw = null;
  try {
    raw = storage.getItem(PERSONAL_STORAGE_KEY);
  } catch (err) {
    return {
      ok: false,
      status: 'unavailable',
      state: null,
      raw: null,
      available: false,
      error: err instanceof Error ? err.message : 'Unable to read browser storage.',
    };
  }

  if (raw === null || raw === undefined) {
    return { ok: true, status: 'empty', state: null, raw: null, available: true };
  }

  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return {
      ok: false,
      status: 'corrupt',
      state: null,
      raw: typeof raw === 'string' ? raw : '',
      available: true,
      error: 'Stored personal schedule is empty or unreadable.',
    };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed) || parsed.schemaVersion !== STORAGE_SCHEMA_VERSION) {
      return {
        ok: false,
        status: 'corrupt',
        state: null,
        raw,
        available: true,
        error: 'Unsupported stored schema.',
      };
    }

    const structure = validatePersonalStateStructure(parsed.state);
    if (!structure.valid) {
      return {
        ok: false,
        status: 'corrupt',
        state: null,
        raw,
        available: true,
        error: structure.error,
      };
    }

    const sanitized = cloneState(parsed.state);
    sanitized.lastDiff = null;

    if (referenceNow !== undefined && referenceNow !== null && Number.isInteger(referenceNow)) {
      normalizeTimeInState(sanitized, referenceNow);
      const timeCheck = validateSchedule(sanitized, referenceNow);
      if (!timeCheck.valid) {
        return {
          ok: false,
          status: 'corrupt',
          state: null,
          raw,
          available: true,
          error: timeCheck.errors[0]?.message ?? 'Stored schedule failed validation.',
        };
      }
    }

    return { ok: true, status: 'loaded', state: sanitized, raw, available: true };
  } catch (err) {
    return {
      ok: false,
      status: 'corrupt',
      state: null,
      raw,
      available: true,
      error: err instanceof Error ? err.message : 'Stored personal schedule is corrupted.',
    };
  }
}

export function savePersonalState(state, explicitStorage = undefined, options = {}) {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return { ok: false, code: 'UNAVAILABLE', available: false, error: 'Browser storage is unavailable.' };
  }

  const structure = validatePersonalStateStructure(state);
  if (!structure.valid) {
    return {
      ok: false,
      code: 'INVALID_STATE',
      available: true,
      error: structure.error ?? 'Only valid personal state can be persisted.',
    };
  }

  const { expectedRaw = undefined, forceOverwrite = false } = options ?? {};
  if (expectedRaw !== undefined && !forceOverwrite) {
    let currentRaw = null;
    try {
      currentRaw = storage.getItem(PERSONAL_STORAGE_KEY);
    } catch (err) {
      return {
        ok: false,
        code: 'UNAVAILABLE',
        available: false,
        error: err instanceof Error ? err.message : 'Unable to check storage for conflicts.',
      };
    }
    if (currentRaw !== expectedRaw) {
      return {
        ok: false,
        code: 'CONFLICT',
        available: true,
        currentRaw,
        error: 'My schedule changed in another tab. Reload before saving to avoid overwriting newer changes.',
      };
    }
  }

  const stateToPersist = cloneState(state);
  stateToPersist.lastDiff = null;

  try {
    const payload = JSON.stringify({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      state: stateToPersist,
    });
    storage.setItem(PERSONAL_STORAGE_KEY, payload);
    return { ok: true, code: 'OK', available: true, raw: payload };
  } catch (err) {
    const code = isQuotaError(err) ? 'QUOTA_EXCEEDED' : 'UNAVAILABLE';
    return {
      ok: false,
      code,
      available: false,
      error: err instanceof Error ? err.message : 'Unable to save to browser storage.',
    };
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
