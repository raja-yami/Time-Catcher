import {
  PRIORITY_RANK,
  cloneState,
  createSession,
  nextEntityId,
} from '../state.js';
import {
  getEffectiveSlotWindow,
  intervalsOverlap,
  validateSchedule,
  validateTaskInput,
} from './validation.js';

function areMergeCompatible(left, right) {
  return (
    left.end === right.start &&
    left.slotId === right.slotId &&
    left.taskId === right.taskId &&
    left.allocationType === right.allocationType &&
    left.reservationId === right.reservationId &&
    left.allocationStatus === right.allocationStatus
  );
}

export function mergeSessions(sessions) {
  const cloned = cloneState(sessions ?? []);
  const byTime = [...cloned].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.slotId.localeCompare(b.slotId) || a.id.localeCompare(b.id)
  );
  for (let i = 1; i < byTime.length; i += 1) {
    const prev = byTime[i - 1];
    const curr = byTime[i];
    if (intervalsOverlap(prev.start, prev.end, curr.start, curr.end)) {
      throw new Error(`Session overlap detected between ${prev.id} and ${curr.id}.`);
    }
  }

  const sorted = [...cloned].sort(
    (a, b) => a.slotId.localeCompare(b.slotId) || a.start - b.start || a.end - b.end || a.id.localeCompare(b.id)
  );

  const merged = [];
  for (const session of sorted) {
    const normalizedFragments =
      Array.isArray(session.fragments) && session.fragments.length > 0
        ? session.fragments
        : [{ start: session.start, end: session.end, origin: 'initial' }];

    const last = merged[merged.length - 1];
    if (last && areMergeCompatible(last, session)) {
      last.end = session.end;
      last.fragments = [...last.fragments, ...normalizedFragments];
    } else {
      merged.push({
        ...session,
        fragments: normalizedFragments,
      });
    }
  }

  return merged.sort((a, b) => a.start - b.start || a.end - b.end || a.slotId.localeCompare(b.slotId));
}

export function getBlockedIntervals(state, referenceNow) {
  const blocked = [];
  for (const slot of state.slots) {
    if (
      slot.status !== 'active' ||
      slot.reservationId !== null ||
      slot.reservationNeedsReview !== true
    ) {
      continue;
    }
    const window = getEffectiveSlotWindow(slot, referenceNow);
    if (!window) continue;
    blocked.push({
      slotId: slot.id,
      start: window.start,
      end: window.end,
      taskId: slot.reservedTaskId ?? null,
      reason: 'reservation-review',
    });
  }
  return blocked.sort((a, b) => a.start - b.start || a.end - b.end || a.slotId.localeCompare(b.slotId));
}

export function getReservationReviewItems(state, referenceNow) {
  const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
  const items = [];
  for (const slot of state.slots) {
    if (!slot.reservationNeedsReview || !slot.reservedTaskId) continue;
    const task = taskMap.get(slot.reservedTaskId);
    if (!task || task.type !== 'single' || task.remainingMinutes <= 0) continue;
    const isInProgress =
      slot.status === 'active' &&
      Number.isInteger(referenceNow) &&
      slot.start < referenceNow &&
      slot.end > referenceNow;
    items.push({
      slotId: slot.id,
      slotLabel: slot.label,
      start: slot.start,
      end: slot.end,
      taskId: task.id,
      taskName: task.name,
      remainingMinutes: task.remainingMinutes,
      reason: slot.status === 'cancelled' ? 'cancelled' : 'elapsed',
      isInProgress,
    });
  }
  return items.sort((a, b) => a.start - b.start || a.slotId.localeCompare(b.slotId));
}

export function computeFreeGaps(state, referenceNow) {
  const gaps = [];
  const activeUnlockedSlots = state.slots
    .filter(
      (s) =>
        s.status === 'active' &&
        s.reservationId === null &&
        s.reservationNeedsReview !== true
    )
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));

  for (const slot of activeUnlockedSlots) {
    const window = getEffectiveSlotWindow(slot, referenceNow);
    if (!window) continue;

    const slotSessions = state.sessions
      .filter((s) => s.slotId === slot.id)
      .sort((a, b) => a.start - b.start || a.end - b.end);

    let cursor = window.start;
    for (const session of slotSessions) {
      if (session.end <= cursor) continue;
      if (session.start > cursor) {
        const gapEnd = Math.min(session.start, window.end);
        if (gapEnd > cursor) {
          gaps.push({ slotId: slot.id, start: cursor, end: gapEnd });
        }
      }
      cursor = Math.max(cursor, session.end);
      if (cursor >= window.end) break;
    }

    if (cursor < window.end) {
      gaps.push({ slotId: slot.id, start: cursor, end: window.end });
    }
  }

  return gaps.sort((a, b) => a.start - b.start || a.end - b.end || a.slotId.localeCompare(b.slotId));
}

export function normalizeTimeInState(state, referenceNow) {
  const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
  const slotMap = new Map(state.slots.map((s) => [s.id, s]));
  const kept = [];

  for (const session of state.sessions) {
    const isManual = session.allocationType === 'manual' || session.reservationId !== null;
    if (isManual) {
      if (!Number.isInteger(referenceNow) || session.start >= referenceNow) {
        kept.push(session);
        continue;
      }
      const slot = slotMap.get(session.slotId);
      if (slot) {
        slot.reservationId = null;
        slot.reservedTaskId = session.taskId;
        slot.reservationNeedsReview = true;
      }
      continue;
    }

    if (!Number.isInteger(referenceNow) || session.start >= referenceNow) {
      kept.push(session);
      continue;
    }
    if (session.end <= referenceNow) {
      continue;
    }
    const nextStart = referenceNow;
    const baseFragments = Array.isArray(session.fragments) ? session.fragments : [];
    const clippedFragments = baseFragments
      .filter((f) => f.end > nextStart)
      .map((f) => ({ ...f, start: Math.max(f.start, nextStart) }));
    kept.push({
      ...session,
      start: nextStart,
      fragments:
        clippedFragments.length > 0
          ? clippedFragments
          : [{ start: nextStart, end: session.end, origin: 'initial' }],
    });
  }

  for (const slot of state.slots) {
    if (slot.status === 'cancelled' && slot.reservationId !== null) {
      slot.reservationId = null;
      if (slot.reservedTaskId) {
        slot.reservationNeedsReview = true;
      }
    }
    if (slot.reservationNeedsReview === true) {
      const task = slot.reservedTaskId ? taskMap.get(slot.reservedTaskId) : null;
      if (!task || task.type !== 'single' || task.remainingMinutes <= 0) {
        slot.reservationNeedsReview = false;
        if (slot.reservationId === null) {
          slot.reservedTaskId = null;
        }
      }
    }
  }

  const merged = mergeSessions(kept);
  state.sessions = merged.filter((session) => {
    const task = taskMap.get(session.taskId);
    if (!task) return false;
    if (session.allocationType !== 'automatic') return true;
    if (task.type === 'flexible' && session.end - session.start < task.minimumSession) {
      return false;
    }
    return true;
  });

  return state;
}

function getTaskScheduledMinutes(state, taskId) {
  return state.sessions
    .filter((s) => s.taskId === taskId)
    .reduce((sum, s) => sum + (s.end - s.start), 0);
}

function hasCompatibleNeighbor(sessions, slotId, taskId, start, end, side) {
  return sessions.some((s) => {
    if (s.slotId !== slotId || s.taskId !== taskId) return false;
    if (s.allocationType !== 'automatic' || s.reservationId !== null || s.allocationStatus !== 'scheduled') {
      return false;
    }
    return side === 'left' ? s.end === start : s.start === end;
  });
}

function tryAddFragment(state, task, slotId, start, end, referenceNow, origin = 'added') {
  if (end <= start) return false;
  const trial = cloneState(state);
  const candidateSession = createSession({
    id: nextEntityId(trial, 'session'),
    taskId: task.id,
    slotId,
    start,
    end,
    allocationType: 'automatic',
    reservationId: null,
    allocationStatus: 'scheduled',
    fragments: [{ start, end, origin }],
  });

  try {
    trial.sessions = mergeSessions([...trial.sessions, candidateSession]);
  } catch (err) {
    if (err instanceof Error) return false;
    throw err;
  }

  const check = validateSchedule(trial, referenceNow);
  if (!check.valid) return false;

  state.sessions = trial.sessions;
  state.nextId = trial.nextId;
  return true;
}

export function fillIntervalForTask(state, taskId, slotId, windowStart, windowEnd, referenceNow, origin = 'added') {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.type !== 'flexible' || task.remainingMinutes <= 0) return 0;

  const slot = state.slots.find((s) => s.id === slotId);
  if (
    !slot ||
    slot.status !== 'active' ||
    slot.reservationId !== null ||
    slot.reservationNeedsReview === true
  ) {
    return 0;
  }

  const effective = getEffectiveSlotWindow(slot, referenceNow);
  if (!effective) return 0;

  const boundedStart = Math.max(windowStart, effective.start);
  const boundedEnd = Math.min(windowEnd, effective.end, task.due);
  if (boundedEnd <= boundedStart) return 0;

  let addedTotal = 0;
  let needed = task.remainingMinutes - getTaskScheduledMinutes(state, task.id);
  if (needed <= 0) return 0;

  const gaps = computeFreeGaps(state, referenceNow).filter((g) => g.slotId === slotId);
  for (const gap of gaps) {
    if (needed <= 0) break;
    const start = Math.max(gap.start, boundedStart);
    const usableEnd = Math.min(gap.end, boundedEnd);
    if (usableEnd <= start) continue;

    const maxAdd = Math.min(needed, usableEnd - start);
    const candidates = [{ start, end: start + maxAdd }];
    if (maxAdd < task.minimumSession) {
      const touchesLeft = hasCompatibleNeighbor(state.sessions, slotId, task.id, start, start + maxAdd, 'left');
      const rightStart = usableEnd - maxAdd;
      const touchesRight = hasCompatibleNeighbor(state.sessions, slotId, task.id, rightStart, usableEnd, 'right');
      if (!touchesLeft && touchesRight) {
        candidates.unshift({ start: rightStart, end: usableEnd });
      }
    }

    for (const candidate of candidates) {
      if (tryAddFragment(state, task, slotId, candidate.start, candidate.end, referenceNow, origin)) {
        const added = candidate.end - candidate.start;
        addedTotal += added;
        needed -= added;
        break;
      }
    }
  }

  return addedTotal;
}

export function fillShortfalls(state, referenceNow) {
  normalizeTimeInState(state, referenceNow);
  state.sessions = mergeSessions(state.sessions);

  const flexibleTasks = state.tasks
    .filter((t) => t.type === 'flexible' && t.remainingMinutes > 0)
    .sort((a, b) => {
      if (a.due !== b.due) return a.due - b.due;
      const rankDiff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (rankDiff !== 0) return rankDiff;
      return a.order - b.order;
    });

  for (const task of flexibleTasks) {
    let needed = task.remainingMinutes - getTaskScheduledMinutes(state, task.id);
    if (needed <= 0) continue;

    const gaps = computeFreeGaps(state, referenceNow);
    for (const gap of gaps) {
      if (needed <= 0) break;
      const usableEnd = Math.min(gap.end, task.due);
      if (usableEnd <= gap.start) continue;

      const maxAdd = Math.min(needed, usableEnd - gap.start);
      const candidates = [{ start: gap.start, end: gap.start + maxAdd }];
      if (maxAdd < task.minimumSession) {
        const touchesLeft = hasCompatibleNeighbor(
          state.sessions,
          gap.slotId,
          task.id,
          gap.start,
          gap.start + maxAdd,
          'left'
        );
        const rightStart = usableEnd - maxAdd;
        const touchesRight = hasCompatibleNeighbor(
          state.sessions,
          gap.slotId,
          task.id,
          rightStart,
          usableEnd,
          'right'
        );
        if (!touchesLeft && touchesRight) {
          candidates.unshift({ start: rightStart, end: usableEnd });
        }
      }

      for (const candidate of candidates) {
        if (tryAddFragment(state, task, gap.slotId, candidate.start, candidate.end, referenceNow, 'added')) {
          needed -= candidate.end - candidate.start;
          break;
        }
      }
    }
  }

  return state;
}

export function computeScheduleDiff(beforeState, afterState, cancelledSlotId = null) {
  const beforeMerged = mergeSessions(beforeState.sessions);
  const afterMerged = mergeSessions(afterState.sessions);

  const byTask = {};
  const taskIds = new Set([
    ...beforeState.tasks.map((t) => t.id),
    ...afterState.tasks.map((t) => t.id),
  ]);

  for (const taskId of taskIds) {
    const beforeTask = beforeState.tasks.find((t) => t.id === taskId);
    const afterTask = afterState.tasks.find((t) => t.id === taskId);
    const remaining = afterTask ? afterTask.remainingMinutes : beforeTask.remainingMinutes;

    const beforeForTask = beforeMerged.filter((s) => s.taskId === taskId);
    const afterForTask = afterMerged.filter((s) => s.taskId === taskId);

    const beforeMinutes = beforeForTask.reduce((sum, s) => sum + (s.end - s.start), 0);
    const afterMinutes = afterForTask.reduce((sum, s) => sum + (s.end - s.start), 0);

    let lostMinutes = 0;
    let recoveredMinutes = 0;

    if (cancelledSlotId !== null) {
      lostMinutes = beforeForTask
        .filter((s) => s.slotId === cancelledSlotId)
        .reduce((sum, s) => sum + (s.end - s.start), 0);
      const rawRecovered = afterMinutes - (beforeMinutes - lostMinutes);
      recoveredMinutes = Math.max(0, Math.min(lostMinutes, rawRecovered));
    } else {
      let overlapMinutes = 0;
      for (const bs of beforeForTask) {
        for (const as of afterForTask) {
          if (bs.slotId !== as.slotId) continue;
          const oStart = Math.max(bs.start, as.start);
          const oEnd = Math.min(bs.end, as.end);
          if (oEnd > oStart) {
            overlapMinutes += oEnd - oStart;
          }
        }
      }
      lostMinutes = beforeMinutes - overlapMinutes;
      recoveredMinutes = afterMinutes - overlapMinutes;
    }

    const shortfallMinutes = Math.max(0, remaining - afterMinutes);

    byTask[taskId] = {
      taskId,
      beforeMinutes,
      afterMinutes,
      lostMinutes,
      recoveredMinutes,
      shortfallMinutes,
    };
  }

  const sessionChanges = [];
  for (const session of afterMerged) {
    const movedFrag = session.fragments.find((f) => f.origin === 'moved');
    if (movedFrag) {
      sessionChanges.push({
        type: 'Moved',
        taskId: session.taskId,
        slotId: session.slotId,
        start: session.start,
        end: session.end,
        duration: session.end - session.start,
        sourceSlotId: movedFrag.sourceSlotId ?? null,
        sourceStart: movedFrag.sourceStart ?? null,
        sourceEnd: movedFrag.sourceEnd ?? null,
        label: 'Moved',
      });
      continue;
    }

    const matchingBefore = beforeMerged.filter(
      (b) => b.taskId === session.taskId && b.slotId === session.slotId && intervalsOverlap(b.start, b.end, session.start, session.end)
    );
    if (matchingBefore.length === 0) {
      sessionChanges.push({
        type: 'Added',
        taskId: session.taskId,
        slotId: session.slotId,
        start: session.start,
        end: session.end,
        duration: session.end - session.start,
        deltaMinutes: session.end - session.start,
        label: 'Added',
      });
    } else {
      const overlap = matchingBefore.reduce((sum, b) => {
        const s = Math.max(b.start, session.start);
        const e = Math.min(b.end, session.end);
        return e > s ? sum + (e - s) : sum;
      }, 0);
      const delta = session.end - session.start - overlap;
      if (delta > 0) {
        sessionChanges.push({
          type: 'Extended',
          taskId: session.taskId,
          slotId: session.slotId,
          start: session.start,
          end: session.end,
          duration: session.end - session.start,
          deltaMinutes: delta,
          label: `Extended · +${delta} min`,
        });
      }
    }
  }

  return {
    cancelledSlotId,
    byTask,
    sessionChanges,
  };
}

export function removeSlotSessions(state, slotId) {
  const slot = state.slots.find((s) => s.id === slotId);
  if (!slot) {
    throw new Error(`Slot not found: ${slotId}`);
  }
  slot.status = 'cancelled';
  if (slot.reservationId !== null) {
    slot.reservationNeedsReview = true;
    slot.reservationId = null;
  }
  state.sessions = state.sessions.filter((s) => s.slotId !== slotId);
  return state;
}

export function cancelSlotInState(state, slotId, referenceNow) {
  normalizeTimeInState(state, referenceNow);
  const before = cloneState(state);
  removeSlotSessions(state, slotId);
  fillShortfalls(state, referenceNow);
  state.lastDiff = computeScheduleDiff(before, state, slotId);
  return state;
}

export function editTaskInState(state, taskId, patch, referenceNow) {
  normalizeTimeInState(state, referenceNow);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) {
    throw new Error(`Task not found: ${taskId}`);
  }

  const previousType = task.type;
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
    return { ok: false, errors: validation.errors };
  }

  const before = cloneState(state);
  Object.assign(task, candidate);

  if (previousType === 'single' && task.type === 'flexible') {
    const removedResIds = new Set(
      state.sessions
        .filter((s) => s.taskId === task.id && s.reservationId !== null)
        .map((s) => s.reservationId)
    );
    state.sessions = state.sessions.filter((s) => s.taskId !== task.id);
    for (const slot of state.slots) {
      if (slot.reservedTaskId === task.id || (slot.reservationId && removedResIds.has(slot.reservationId))) {
        slot.reservationId = null;
        slot.reservedTaskId = null;
        slot.reservationNeedsReview = false;
      }
    }
  } else if (previousType === 'flexible' && task.type === 'single') {
    state.sessions = state.sessions.filter((s) => s.taskId !== task.id);
    task.minimumSession = null;
    for (const slot of state.slots) {
      if (slot.reservedTaskId === task.id) {
        slot.reservationId = null;
        slot.reservedTaskId = null;
        slot.reservationNeedsReview = false;
      }
    }
  } else if (task.type === 'flexible') {
    for (const slot of state.slots) {
      if (slot.reservedTaskId === task.id && slot.reservationId === null) {
        slot.reservationNeedsReview = false;
        slot.reservedTaskId = null;
      }
    }
    const updatedSessions = [];
    for (const session of state.sessions) {
      if (session.taskId !== task.id) {
        updatedSessions.push(session);
        continue;
      }
      if (session.allocationType !== 'automatic' || session.reservationId !== null) {
        const slot = state.slots.find((sl) => sl.id === session.slotId);
        if (slot && slot.reservationId === session.reservationId) {
          slot.reservationId = null;
          slot.reservedTaskId = null;
          slot.reservationNeedsReview = false;
        }
        continue;
      }
      if (task.remainingMinutes === 0 || session.start >= task.due) {
        continue;
      }
      const clippedEnd = Math.min(session.end, task.due);
      if (clippedEnd <= session.start) continue;
      updatedSessions.push({
        ...session,
        end: clippedEnd,
        fragments: session.fragments
          .filter((f) => f.start < clippedEnd)
          .map((f) => ({ ...f, end: Math.min(f.end, clippedEnd) })),
      });
    }

    const sortedTaskAuto = updatedSessions
      .filter((s) => s.taskId === task.id && s.allocationType === 'automatic')
      .sort((a, b) => b.end - a.end || b.start - a.start);

    let totalScheduled = sortedTaskAuto.reduce((sum, s) => sum + (s.end - s.start), 0);
    let excess = Math.max(0, totalScheduled - task.remainingMinutes);
    const toRemove = new Set();

    for (const session of sortedTaskAuto) {
      if (excess <= 0) break;
      const duration = session.end - session.start;
      if (duration <= excess) {
        toRemove.add(session.id);
        excess -= duration;
        totalScheduled -= duration;
      } else {
        const newEnd = session.end - excess;
        session.end = newEnd;
        session.fragments = session.fragments
          .filter((f) => f.start < newEnd)
          .map((f) => ({ ...f, end: Math.min(f.end, newEnd) }));
        excess = 0;
      }
    }

    const merged = mergeSessions(updatedSessions.filter((s) => !toRemove.has(s.id)));
    state.sessions = merged.filter((session) => {
      if (session.taskId !== task.id || session.allocationType !== 'automatic') return true;
      return session.end - session.start >= task.minimumSession;
    });
  } else {
    if (task.remainingMinutes === 0) {
      for (const slot of state.slots) {
        if (slot.reservedTaskId === task.id) {
          slot.reservationId = null;
          slot.reservedTaskId = null;
          slot.reservationNeedsReview = false;
        }
      }
      state.sessions = state.sessions.filter((s) => s.taskId !== task.id);
    } else {
      const manualSessions = state.sessions.filter(
        (s) => s.taskId === task.id && s.allocationType === 'manual'
      );
      const dropIds = new Set();
      for (const session of manualSessions) {
        const duration = session.end - session.start;
        const invalid =
          duration !== task.remainingMinutes ||
          session.end > task.due ||
          (Number.isInteger(referenceNow) && session.start < referenceNow);
        if (invalid) {
          dropIds.add(session.id);
          const slot = state.slots.find((sl) => sl.id === session.slotId);
          if (slot && slot.reservationId === session.reservationId) {
            slot.reservationId = null;
            slot.reservedTaskId = null;
            slot.reservationNeedsReview = false;
          }
        }
      }
      state.sessions = state.sessions.filter(
        (s) => !dropIds.has(s.id) && !(s.taskId === task.id && s.allocationType !== 'manual')
      );
    }
  }

  fillShortfalls(state, referenceNow);
  state.lastDiff = computeScheduleDiff(before, state, null);
  return { ok: true, state };
}

export function reserveSingleSessionInState(state, taskId, slotId, referenceNow) {
  normalizeTimeInState(state, referenceNow);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.type !== 'single') {
    return {
      ok: false,
      errors: [{ code: 'INVALID_TASK_TYPE', message: 'Select a single-session task to reserve.' }],
    };
  }
  if (task.remainingMinutes <= 0) {
    return {
      ok: false,
      errors: [{ code: 'ZERO_REMAINING', message: 'All estimated work fits.' }],
    };
  }

  const slot = state.slots.find((s) => s.id === slotId);
  if (!slot || slot.status !== 'active') {
    return {
      ok: false,
      errors: [{ code: 'INACTIVE_SLOT', message: 'Select an active slot to reserve.' }],
    };
  }
  if (slot.reservationId !== null) {
    return {
      ok: false,
      errors: [{ code: 'SLOT_LOCKED', message: 'This slot is already reserved.' }],
    };
  }
  if (slot.reservationNeedsReview === true && slot.reservedTaskId !== task.id) {
    return {
      ok: false,
      errors: [
        {
          code: 'SLOT_NEEDS_REVIEW',
          message: 'This slot has a pending reservation review. Clear review or choose another slot.',
        },
      ],
    };
  }
  const hasExistingReservationForTask = state.sessions.some(
    (s) => s.taskId === task.id && s.allocationType === 'manual'
  );
  if (hasExistingReservationForTask) {
    return {
      ok: false,
      errors: [
        {
          code: 'TASK_ALREADY_RESERVED',
          message: 'This single-session task already has a reserved slot.',
        },
      ],
    };
  }
  const hasSessions = state.sessions.some((s) => s.slotId === slot.id);
  if (hasSessions) {
    return {
      ok: false,
      errors: [{ code: 'SLOT_OCCUPIED', message: 'This slot already contains scheduled sessions.' }],
    };
  }

  const window = getEffectiveSlotWindow(slot, referenceNow);
  if (!window) {
    return {
      ok: false,
      errors: [{ code: 'SLOT_ENDED', message: 'This slot has already ended.' }],
    };
  }

  const start = window.start;
  const end = start + task.remainingMinutes;
  if (end > window.end || end > task.due) {
    return {
      ok: false,
      errors: [
        {
          code: 'SLOT_TOO_SHORT_OR_LATE',
          message: `Reserve one uninterrupted ${task.remainingMinutes}-minute slot.`,
        },
      ],
    };
  }

  for (const other of state.slots) {
    if (other.id !== slot.id && other.reservedTaskId === task.id && other.reservationId === null) {
      other.reservationNeedsReview = false;
      other.reservedTaskId = null;
    }
  }

  const reservationId = nextEntityId(state, 'res');
  slot.reservationId = reservationId;
  slot.reservedTaskId = task.id;
  slot.reservationNeedsReview = false;

  const session = createSession({
    id: nextEntityId(state, 'session'),
    taskId: task.id,
    slotId: slot.id,
    start,
    end,
    allocationType: 'manual',
    reservationId,
    allocationStatus: 'scheduled',
    fragments: [{ start, end, origin: 'manual' }],
  });

  state.sessions = mergeSessions([...state.sessions, session]);
  return { ok: true, reservationId, session, state };
}

export function computeCapacitySummary(state, referenceNow, validOptionsCount = 0) {
  const working = cloneState(state);
  normalizeTimeInState(working, referenceNow);
  const validation = validateSchedule(working, referenceNow);

  const activeTasks = working.tasks.filter((t) => t.remainingMinutes > 0);
  const totalShortfall = activeTasks.reduce(
    (sum, t) => sum + Math.max(0, validation.shortfalls[t.id] ?? 0),
    0
  );
  const overdueTaskCount = activeTasks.filter(
    (t) => Number.isInteger(referenceNow) && t.due <= referenceNow
  ).length;
  const upcomingTasks = activeTasks.filter(
    (t) => !Number.isInteger(referenceNow) || t.due > referenceNow
  );
  const nearestDue =
    upcomingTasks.length > 0 ? Math.min(...upcomingTasks.map((t) => t.due)) : null;

  let freeMinutesBeforeNearestDue = null;
  if (nearestDue !== null) {
    const startBound = Number.isInteger(referenceNow) ? referenceNow : -Infinity;
    const clipped = computeFreeGaps(working, referenceNow)
      .map((g) => ({
        start: Math.max(g.start, startBound),
        end: Math.min(g.end, nearestDue),
      }))
      .filter((g) => g.end > g.start)
      .sort((a, b) => a.start - b.start || a.end - b.end);

    const unioned = [];
    for (const seg of clipped) {
      const last = unioned[unioned.length - 1];
      if (last && seg.start <= last.end) {
        last.end = Math.max(last.end, seg.end);
      } else {
        unioned.push({ start: seg.start, end: seg.end });
      }
    }
    freeMinutesBeforeNearestDue = unioned.reduce((sum, seg) => sum + (seg.end - seg.start), 0);
  }

  return {
    totalShortfall,
    freeMinutesBeforeNearestDue,
    nearestDue,
    overdueTaskCount,
    validOptionsCount,
    activeTaskCount: activeTasks.length,
  };
}
