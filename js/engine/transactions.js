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
  normalizeTimeInState,
  reserveSingleSessionInState,
} from './scheduling.js';
import { findRecoveryOptions, simulateSingleMove } from './recovery.js';
import { MESSAGES } from '../ui/messages.en.js';

function getModeEntry(store, mode = store.activeMode) {
  return store.modes[mode];
}

function getNormalizedCopy(state, effectiveNow) {
  const copy = cloneState(state);
  normalizeTimeInState(copy, effectiveNow);
  return copy;
}

export function normalizeModeState(store, mode = store.activeMode, injectedNow = undefined) {
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);
  return getNormalizedCopy(entry.state, effectiveNow);
}

function commitValidatedState(entry, nextState, effectiveNow, { keepUndo = false } = {}) {
  const check = validateSchedule(nextState, effectiveNow);
  if (!check.valid) {
    return {
      ok: false,
      code: 'INVALID_SCHEDULE',
      message: check.errors[0]?.message ?? 'Invalid schedule state.',
      errors: check.errors,
    };
  }
  nextState.version = entry.state.version + 1;
  entry.state = nextState;
  entry.preview = null;
  if (!keepUndo) {
    entry.undoBackup = null;
  }
  return { ok: true, check };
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

export function inspectEditTaskImpact(store, taskId, patch, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);
  const working = getNormalizedCopy(entry.state, effectiveNow);
  const task = working.tasks.find((t) => t.id === taskId);
  if (!task) {
    return {
      ok: false,
      code: 'TASK_NOT_FOUND',
      message: 'Task not found.',
      errors: [{ code: 'TASK_NOT_FOUND', message: 'Task not found.' }],
    };
  }

  const nextType = patch.type !== undefined ? patch.type : task.type;
  const candidate = {
    name: patch.name !== undefined ? String(patch.name).trim() : task.name,
    due: patch.due !== undefined ? patch.due : task.due,
    remainingMinutes: patch.remainingMinutes !== undefined ? patch.remainingMinutes : task.remainingMinutes,
    type: nextType,
    minimumSession:
      nextType === 'flexible'
        ? patch.minimumSession !== undefined
          ? patch.minimumSession
          : task.minimumSession ?? 15
        : null,
    priority: patch.priority !== undefined ? patch.priority : task.priority,
  };

  const validation = validateTaskInput(candidate);
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.errors[0].code,
      message: validation.errors[0].message,
      errors: validation.errors,
    };
  }

  const existingSessions = working.sessions.filter((s) => s.taskId === taskId);
  const manualSessions = existingSessions.filter((s) => s.allocationType === 'manual' || s.reservationId !== null);
  const autoSessions = existingSessions.filter((s) => s.allocationType === 'automatic' && s.reservationId === null);

  let requiresConfirmation = false;
  let kind = 'none';
  let summary = '';
  let releasedReservation = null;
  let releasedAutoSessions = null;

  if (task.type === 'single' && candidate.type === 'flexible') {
    if (manualSessions.length > 0) {
      const ms = manualSessions[0];
      const slot = working.slots.find((sl) => sl.id === ms.slotId);
      requiresConfirmation = true;
      kind = 'single-to-flexible';
      releasedReservation = {
        slotId: ms.slotId,
        slotLabel: slot?.label ?? ms.slotId,
        minutes: ms.end - ms.start,
        start: ms.start,
        end: ms.end,
      };
      summary = `Switching "${task.name}" to Flexible releases its ${ms.end - ms.start}-minute manual reservation in ${slot?.label ?? ms.slotId}. Remaining minutes stay ${candidate.remainingMinutes} min.`;
    }
  } else if (task.type === 'flexible' && candidate.type === 'single') {
    if (autoSessions.length > 0) {
      const totalMinutes = autoSessions.reduce((sum, s) => sum + (s.end - s.start), 0);
      requiresConfirmation = true;
      kind = 'flexible-to-single';
      releasedAutoSessions = {
        count: autoSessions.length,
        totalMinutes,
      };
      summary = `Switching "${task.name}" to Single session removes ${autoSessions.length} automatic session${autoSessions.length === 1 ? '' : 's'} (${totalMinutes} min). No slot will be reserved automatically.`;
    }
  } else if (task.type === 'single' && candidate.type === 'single') {
    if (manualSessions.length > 0) {
      const ms = manualSessions[0];
      const duration = ms.end - ms.start;
      const willInvalidate =
        candidate.remainingMinutes === 0 ||
        duration !== candidate.remainingMinutes ||
        ms.end > candidate.due ||
        ms.start < effectiveNow;
      if (willInvalidate) {
        const slot = working.slots.find((sl) => sl.id === ms.slotId);
        requiresConfirmation = true;
        kind = 'single-release';
        releasedReservation = {
          slotId: ms.slotId,
          slotLabel: slot?.label ?? ms.slotId,
          minutes: duration,
          start: ms.start,
          end: ms.end,
        };
        summary =
          candidate.remainingMinutes === 0
            ? `Completing "${task.name}" releases its ${duration}-minute manual reservation in ${slot?.label ?? ms.slotId}.`
            : `This change invalidates and releases the ${duration}-minute manual reservation for "${task.name}" in ${slot?.label ?? ms.slotId}. You will need to reserve a new slot.`;
      }
    }
  }

  const confirmationKey = JSON.stringify({
    op: 'editTask',
    mode,
    version: entry.state.version,
    taskId,
    candidate,
    kind,
    releasedReservation,
    releasedAutoSessions,
  });

  return {
    ok: true,
    requiresConfirmation,
    kind,
    summary,
    releasedReservation,
    releasedAutoSessions,
    confirmationKey,
  };
}

export function inspectEditSlotImpact(store, slotId, patch, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);
  const working = getNormalizedCopy(entry.state, effectiveNow);
  const existing = working.slots.find((s) => s.id === slotId);
  if (!existing) {
    return {
      ok: false,
      code: 'SLOT_NOT_FOUND',
      message: 'Slot not found.',
      errors: [{ code: 'SLOT_NOT_FOUND', message: 'Slot not found.' }],
    };
  }

  const nextStart = patch.start !== undefined ? patch.start : existing.start;
  const nextEnd = patch.end !== undefined ? patch.end : existing.end;
  const nextLabel = patch.label !== undefined ? String(patch.label).trim() : existing.label;

  const validation = validateSlotInput(
    { start: nextStart, end: nextEnd },
    working.slots,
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

  let requiresConfirmation = false;
  let kind = 'none';
  let summary = '';
  let releasedReservation = null;

  if (existing.status === 'active') {
    const manualSession = working.sessions.find(
      (s) => s.slotId === slotId && (s.allocationType === 'manual' || s.reservationId !== null)
    );
    if (manualSession) {
      const windowStart = Math.max(nextStart, effectiveNow);
      const fits = manualSession.start >= windowStart && manualSession.end <= nextEnd;
      if (!fits) {
        const task = working.tasks.find((t) => t.id === manualSession.taskId);
        const minutes = manualSession.end - manualSession.start;
        requiresConfirmation = true;
        kind = 'slot-release-reservation';
        releasedReservation = {
          taskId: manualSession.taskId,
          taskName: task?.name ?? manualSession.taskId,
          minutes,
          slotId,
          slotLabel: existing.label,
        };
        summary = `Updating this slot releases the ${minutes}-minute manual reservation for "${releasedReservation.taskName}". The task stays at ${task?.remainingMinutes ?? minutes} min and must be reserved again.`;
      }
    }
  }

  const confirmationKey = JSON.stringify({
    op: 'editSlot',
    mode,
    version: entry.state.version,
    slotId,
    nextLabel,
    nextStart,
    nextEnd,
    kind,
    releasedReservation,
  });

  return {
    ok: true,
    requiresConfirmation,
    kind,
    summary,
    releasedReservation,
    confirmationKey,
  };
}

export function previewOption(store, option, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  if (!option || option.mode !== mode || option.baseVersion !== entry.state.version) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  const working = getNormalizedCopy(entry.state, effectiveNow);
  const sim = simulateSingleMove(working, option, effectiveNow);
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

  const working = getNormalizedCopy(entry.state, effectiveNow);
  const sim = simulateSingleMove(working, option, effectiveNow);
  if (
    !sim.ok ||
    sim.scheduleSignature !== option.expectedScheduleSignature ||
    sim.recoveredMinutes !== option.recoveredMinutes
  ) {
    return failStale(entry, effectiveNow, 'STALE_CARD');
  }

  const check = validateSchedule(sim.state, effectiveNow);
  if (!check.valid) {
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

  const targetSlot = entry.state.slots.find((s) => s.id === slotId);
  if (!targetSlot) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }
  if (targetSlot.status === 'cancelled') {
    return { ok: false, code: 'ALREADY_CANCELLED', message: 'This slot is already cancelled.' };
  }
  if (Number.isInteger(effectiveNow) && targetSlot.end <= effectiveNow) {
    return { ok: false, code: 'SLOT_ENDED', message: MESSAGES.SLOT_ENDED };
  }

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  cancelSlotInState(nextState, slotId, effectiveNow);
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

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
  if (targetSlot.status === 'active') {
    return { ok: false, code: 'ALREADY_ACTIVE', message: 'This slot is already active.' };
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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
  const restored = nextState.slots.find((s) => s.id === slotId);
  restored.status = 'active';
  restored.reservationId = null;
  restored.reservedTaskId = null;
  restored.reservationNeedsReview = false;

  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    shortfalls: cloneState(committed.check.shortfalls),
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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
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
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    slot: cloneState(newSlot),
    state: cloneState(entry.state),
    version: entry.state.version,
    shortfalls: cloneState(committed.check.shortfalls),
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function editSlot(store, slotId, patch, injectedNow = undefined, options = {}) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const existing = entry.state.slots.find((s) => s.id === slotId);
  if (!existing) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  if (options && options.confirmationKey) {
    const impact = inspectEditSlotImpact(store, slotId, patch, effectiveNow);
    if (!impact.ok || impact.confirmationKey !== options.confirmationKey) {
      return {
        ok: false,
        code: 'STALE_CONFIRMATION',
        message: 'Schedule or form changed. Please confirm again.',
      };
    }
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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
  const slot = nextState.slots.find((s) => s.id === slotId);
  slot.label = nextLabelRaw || formatDefaultSlotLabel(nextStart);
  slot.start = nextStart;
  slot.end = nextEnd;

  let releasedReservation = null;
  if (slot.status === 'active') {
    const windowStart = Math.max(nextStart, effectiveNow);
    const taskMap = new Map(nextState.tasks.map((t) => [t.id, t]));
    const updatedSessions = [];

    for (const session of nextState.sessions) {
      if (session.slotId !== slotId) {
        updatedSessions.push(session);
        continue;
      }
      if (session.allocationType === 'manual' || session.reservationId !== null) {
        const fits = session.start >= windowStart && session.end <= nextEnd;
        if (fits) {
          updatedSessions.push(session);
        } else {
          const task = taskMap.get(session.taskId);
          releasedReservation = {
            taskId: session.taskId,
            taskName: task?.name ?? session.taskId,
            minutes: session.end - session.start,
            slotId,
            slotLabel: slot.label,
          };
          slot.reservationId = null;
          slot.reservedTaskId = null;
          slot.reservationNeedsReview = false;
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
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    slot: cloneState(slot),
    releasedReservation,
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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
  nextState.slots = nextState.slots.filter((s) => s.id !== slotId);
  nextState.sessions = nextState.sessions.filter((s) => s.slotId !== slotId);
  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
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
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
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
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    task: cloneState(newTask),
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
  };
}

export function editTask(store, taskId, patch, injectedNow = undefined, options = {}) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const exists = entry.state.tasks.some((t) => t.id === taskId);
  if (!exists) {
    return { ok: false, code: 'TASK_NOT_FOUND', message: 'Task not found.' };
  }

  if (options && options.confirmationKey) {
    const impact = inspectEditTaskImpact(store, taskId, patch, effectiveNow);
    if (!impact.ok || impact.confirmationKey !== options.confirmationKey) {
      return {
        ok: false,
        code: 'STALE_CONFIRMATION',
        message: 'Schedule or form changed. Please confirm again.',
      };
    }
  }

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const res = editTaskInState(nextState, taskId, patch, effectiveNow);
  if (!res.ok) {
    return {
      ok: false,
      code: res.errors[0].code,
      message: res.errors[0].message,
      errors: res.errors,
    };
  }

  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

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

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const res = reserveSingleSessionInState(nextState, taskId, slotId, effectiveNow);
  if (!res.ok) {
    return {
      ok: false,
      code: res.errors[0].code,
      message: res.errors[0].message,
      errors: res.errors,
    };
  }

  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    reservationId: res.reservationId,
    state: cloneState(entry.state),
    version: entry.state.version,
  };
}

export function dismissReservationReview(store, slotId, injectedNow = undefined) {
  const mode = store.activeMode;
  const entry = getModeEntry(store, mode);
  const effectiveNow = getEffectiveReferenceNow(mode, injectedNow);

  const targetSlot = entry.state.slots.find((s) => s.id === slotId);
  if (!targetSlot) {
    return { ok: false, code: 'SLOT_NOT_FOUND', message: 'Slot not found.' };
  }

  const nextState = getNormalizedCopy(entry.state, effectiveNow);
  const before = cloneState(nextState);
  const slot = nextState.slots.find((s) => s.id === slotId);
  if (slot.reservationId === null) {
    slot.reservationNeedsReview = false;
    slot.reservedTaskId = null;
  }
  fillShortfalls(nextState, effectiveNow);
  nextState.lastDiff = computeScheduleDiff(before, nextState, null);
  const committed = commitValidatedState(entry, nextState, effectiveNow);
  if (!committed.ok) return committed;

  return {
    ok: true,
    state: cloneState(entry.state),
    version: entry.state.version,
    options: findRecoveryOptions(entry.state, effectiveNow),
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
