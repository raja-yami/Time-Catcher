import {
  cloneState,
  createSlot,
  createTask,
  nextEntityId,
  nextTaskOrder,
} from '../state.js';
import { createDemoInitialState } from '../demo.js';
import { formatDefaultSlotLabel, getEffectiveReferenceNow } from './time.js';
import {
  validateSchedule,
  validateSlotInput,
  validateTaskInput,
} from './validation.js';
import {
  cancelSlotInState,
  computeScheduleDiff,
  editTaskInState,
  fillShortfalls,
  mergeSessions,
  reserveSingleSessionInState,
} from './scheduling.js';
import { findRecoveryOptions, simulateSingleMove } from './recovery.js';
import { MESSAGES } from '../ui/messages.en.js';

function getModeEntry(store, mode = store.activeMode) {
  return store.modes[mode];
}

function failStale(entry, effectiveNow, code = 'STALE_CARD') {
  entry.preview = null;
  return {
    ok: false,
    code,
    message: MESSAGES.STALE_CARD,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function previewOption(store, option, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  if (!option || option.mode !== mode || option.baseVersion !== entry.state.version) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  const sim = simulateSingleMove(entry.state, option, effectiveNow);
  if (!sim.ok || sim.scheduleSignature !== option.expectedScheduleSignature) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  entry.preview = {
    optionId: option.id,
    mode,
    baseVersion: entry.state.version,
    donorSessionId: option.donorSessionId,
    fromSlotId: option.fromSlotId,
    fromStart: option.fromStart,
    fromEnd: option.fromEnd,
    toSlotId: option.toSlotId,
    toStart: sim.toStart,
    toEnd: sim.toEnd,
    recoveredMinutes: sim.recoveredMinutes,
    shortfallsAfter: cloneState(sim.shortfalls),
    expectedScheduleSignature: sim.scheduleSignature,
    diff: cloneState(sim.diff),
    projectedState: cloneState(sim.state),
    title: option.title,
    reason: option.reason,
  };

  return { ok: true, preview: cloneState(entry.preview) };
}

export function clearPreview(store, mode = store.activeMode) {
  const entry = getModeEntry(store, mode);
  entry.preview = null;
  return { ok: true };
}

export function applyOption(store, option, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  if (!option || option.mode !== mode || option.baseVersion !== entry.state.version) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  const sim = simulateSingleMove(entry.state, option, effectiveNow);
  if (
    !sim.ok ||
    sim.scheduleSignature !== option.expectedScheduleSignature ||
    sim.recoveredMinutes !== option.recoveredMinutes
  ) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  const preApplyState = cloneState(entry.state);
  const nextVersion = entry.state.version + 1;
  const nextState = cloneState(sim.state);
  nextState.version = nextVersion;
  nextState.lastDiff = cloneState(sim.diff);

  entry.undoBackup = {
    applyVersion: nextVersion,
    preApplyState,
  };
  entry.state = nextState;
  entry.preview = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    diff: cloneState(sim.diff),
    shortfalls: cloneState(sim.shortfalls),
    undoAvailable: true,
  };
}

export function undoLastApply(store, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  if (!entry.undoBackup || entry.undoBackup.applyVersion !== entry.state.version) {
    return {
      ok: false,
      code: 'UNDO_UNAVAILABLE',
      message: MESSAGES.STALE_CARD,
    };
  }

  const candidate = cloneState(entry.undoBackup.preApplyState);
  const check = validateSchedule(candidate, effectiveNow);
  if (!check.valid) {
    entry.undoBackup = null;
    return failStale(entry, effectiveNow, 'STALE_UNDO');
  }

  candidate.version = entry.state.version + 1;
  entry.state = candidate;
  entry.undoBackup = null;
  entry.preview = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    shortfalls: cloneState(check.shortfalls),
    undoAvailable: false,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function cancelSlot(store, slotId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const slotExists = entry.state.slots.some((s) => s.id === slotId);
  if (!slotExists) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  const nextState = cloneState(entry.state);
  cancelSlotInState(nextState, slotId, effectiveNow);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    diff: cloneState(entry.state.lastDiff),
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function restoreSlot(store, slotId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const targetSlot = entry.state.slots.find((s) => s.id === slotId);
  if (!targetSlot) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  const validation = validateSlotInput(
    { start: targetSlot.start, end: targetSlot.end },
    entry.state.slots,
    effectiveNow,
    targetSlot.id
  );
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.errors[0].code,
      message: validation.errors[0].message,
      errors: validation.errors,
    };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  const restored = nextState.slots.find((s) => s.id === slotId);
  restored.status = 'active';
  restored.reservationId = null;
  restored.reservedTaskId = null;
  restored.reservationNeedsReview = false;

  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  const check = validateSchedule(entry.state, effectiveNow);
  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    shortfalls: cloneState(check.shortfalls),
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function addAvailability(store, slotInput, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const validation = validateSlotInput(slotInput, entry.state.slots, effectiveNow, null);
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.errors[0].code,
      message: validation.errors[0].message,
      errors: validation.errors,
    };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  const trimmedLabel = slotInput.label ? String(slotInput.label).trim() : '';
  const newSlot = createSlot({
    id: nextEntityId(nextState, 'slot'),
    label: trimmedLabel || formatDefaultSlotLabel(slotInput.start),
    start: slotInput.start,
    end: slotInput.end,
    status: 'active',
  });
  nextState.slots.push(newSlot);

  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  const check = validateSchedule(entry.state, effectiveNow);
  return {
    ok: true,
    slot: cloneState(newSlot),
    state: cloneState(entry.state),
    version: entry.state.version,
    shortfalls: cloneState(check.shortfalls),
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function editSlot(store, slotId, patch, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const existing = entry.state.slots.find((s) => s.id === slotId);
  if (!existing) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  const nextStart = patch.start !== undefined ? patch.start : existing.start;
  const nextEnd = patch.end !== undefined ? patch.end : existing.end;
  const nextLabelRaw = patch.label !== undefined ? String(patch.label).trim() : existing.label;

  const validation = validateSlotInput(
    { start: nextStart, end: nextEnd },
    entry.state.slots,
    effectiveNow,
    slotId
  );
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.errors[0].code,
      message: validation.errors[0].message,
      errors: validation.errors,
    };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  const slot = nextState.slots.find((s) => s.id === slotId);
  slot.label = nextLabelRaw || formatDefaultSlotLabel(nextStart);
  slot.start = nextStart;
  slot.end = nextEnd;

  if (slot.status === 'active') {
    const windowStart = Math.max(nextStart, effectiveNow);
    const taskMap = new Map(nextState.tasks.map((t) => [t.id, t]));
    const updatedSessions = [];

    for (const session of nextState.sessions) {
      if (session.slotId !== slotId) {
        updatedSessions.push(session);
        continue;
      }
      if (session.allocationType === 'manual') {
        const fits = session.start >= windowStart && session.end <= nextEnd;
        if (fits) {
          updatedSessions.push(session);
        } else {
          slot.reservationId = null;
          slot.reservedTaskId = null;
          slot.reservationNeedsReview = true;
        }
        continue;
      }
      const clippedStart = Math.max(session.start, windowStart);
      const clippedEnd = Math.min(session.end, nextEnd);
      if (clippedEnd <= clippedStart) continue;
      updatedSessions.push({
        ...session,
        start: clippedStart,
        end: clippedEnd,
        fragments: session.fragments
          .filter((f) => f.end > clippedStart && f.start < clippedEnd)
          .map((f) => ({
            ...f,
            start: Math.max(f.start, clippedStart),
            end: Math.min(f.end, clippedEnd),
          })),
      });
    }

    const merged = mergeSessions(updatedSessions);
    nextState.sessions = merged.filter((session) => {
      if (session.slotId !== slotId || session.allocationType !== 'automatic') return true;
      const task = taskMap.get(session.taskId);
      if (!task) return false;
      return task.type !== 'flexible' || session.end - session.start >= task.minimumSession;
    });
    fillShortfalls(nextState, effectiveNow);
  }

  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;
  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    slot: cloneState(slot),
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function deleteSlot(store, slotId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const exists = entry.state.slots.some((s) => s.id === slotId);
  if (!exists) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  nextState.slots = nextState.slots.filter((s) => s.id !== slotId);
  nextState.sessions = nextState.sessions.filter((s) => s.slotId !== slotId);
  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function deleteTask(store, taskId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const exists = entry.state.tasks.some((t) => t.id === taskId);
  if (!exists) {
    return { ok: false, code: 'TASK_NOT_FOUND', message: 'Task not found.' };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  nextState.tasks = nextState.tasks.filter((t) => t.id !== taskId);
  nextState.sessions = nextState.sessions.filter((s) => s.taskId !== taskId);
  for (const slot of nextState.slots) {
    if (slot.reservedTaskId === taskId) {
      slot.reservationId = null;
      slot.reservedTaskId = null;
      slot.reservationNeedsReview = false;
    }
  }
  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function addTask(store, taskInput, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const validation = validateTaskInput(taskInput);
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.errors[0].code,
      message: validation.errors[0].message,
      errors: validation.errors,
    };
  }

  const before = cloneState(entry.state);
  const nextState = cloneState(entry.state);
  const newTask = createTask({
    id: nextEntityId(nextState, 'task'),
    name: String(taskInput.name).trim(),
    due: taskInput.due,
    remainingMinutes: taskInput.remainingMinutes,
    type: taskInput.type,
    minimumSession: taskInput.minimumSession,
    priority: taskInput.priority,
    order: nextTaskOrder(nextState),
  });
  nextState.tasks.push(newTask);

  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  nextState.version = entry.state.version + 1;

  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    task: cloneState(newTask),
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function editTask(store, taskId, patch, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const nextState = cloneState(entry.state);
  const res = editTaskInState(nextState, taskId, patch, effectiveNow);
  if (!res.ok) {
    return {
      ok: false,
      code: res.errors[0].code,
      message: res.errors[0].message,
      errors: res.errors,
    };
  }

  nextState.version = entry.state.version + 1;
  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function reserveSingleSession(store, taskId, slotId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const nextState = cloneState(entry.state);
  const res = reserveSingleSessionInState(nextState, taskId, slotId, effectiveNow);
  if (!res.ok) {
    return {
      ok: false,
      code: res.errors[0].code,
      message: res.errors[0].message,
      errors: res.errors,
    };
  }

  nextState.version = entry.state.version + 1;
  entry.state = nextState;
  entry.preview = null;
  entry.undoBackup = null;

  return {
    ok: true,
    reservationId: res.reservationId,
    state: cloneState(entry.state),
    version: entry.state.version,
  };
}

export function switchMode(store, targetMode) {
  if (targetMode !== 'demo' && targetMode !== 'personal') {
    throw new Error(`Unsupported mode: ${targetMode}`);
  }
  getModeEntry(store, store.activeMode).preview = null;
  getModeEntry(store, targetMode).preview = null;
  store.activeMode = targetMode;
  return {
    ok: true,
    activeMode: store.activeMode,
    state: cloneState(getModeEntry(store, targetMode).state),
  };
}

export function resetDemo(store) {
  const demoEntry = store.modes.demo;
  const nextVersion = demoEntry.state.version + 1;
  demoEntry.state = createDemoInitialState(nextVersion);
  demoEntry.preview = null;
  demoEntry.undoBackup = null;
  return {
    ok: true,
    state: cloneState(demoEntry.state),
    version: demoEntry.state.version,
  };
}

export function isUndoAvailable(store, mode = store.activeMode) {
  const entry = getModeEntry(store, mode);
  return Boolean(entry.undoBackup && entry.undoBackup.applyVersion === entry.state.version);
}
