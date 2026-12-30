const VALID_TYPES = new Set(['flexible', 'single']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);

export function isWholeMinute(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

export function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

export function getEffectiveSlotWindow(slot, referenceNow) {
  if (!slot || slot.status !== 'active') return null;
  if (!isWholeMinute(slot.start) || !isWholeMinute(slot.end) || slot.end <= slot.start) {
    return null;
  }
  if (slot.end <= referenceNow) return null;
  const start = Math.max(slot.start, referenceNow);
  if (start >= slot.end) return null;
  return { start, end: slot.end };
}

export function validateTaskInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: [{ code: 'INVALID_TASK', message: 'Task data is required.' }] };
  }

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    errors.push({ code: 'EMPTY_TASK_NAME', message: 'Task name cannot be empty.' });
  }

  if (!isWholeMinute(input.due)) {
    errors.push({ code: 'INVALID_DUE', message: 'Deadline must be a valid whole-minute time.' });
  }

  if (!isWholeMinute(input.remainingMinutes) || input.remainingMinutes < 0) {
    errors.push({
      code: 'INVALID_REMAINING_MINUTES',
      message: 'Remaining minutes must be a non-negative whole number.',
    });
  }

  if (!VALID_TYPES.has(input.type)) {
    errors.push({ code: 'INVALID_TASK_TYPE', message: 'Task type must be flexible or single.' });
  }

  if (input.type === 'flexible') {
    if (!isWholeMinute(input.minimumSession) || input.minimumSession <= 0) {
      errors.push({
        code: 'INVALID_MINIMUM_SESSION',
        message: 'Minimum session for flexible tasks must be a positive whole number.',
      });
    }
  }

  if (!VALID_PRIORITIES.has(input.priority)) {
    errors.push({ code: 'INVALID_PRIORITY', message: 'Priority must be high, medium, or low.' });
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateSlotInput(input, existingSlots, referenceNow, excludeSlotId = null) {
  const errors = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: [{ code: 'INVALID_TIME_RANGE', message: 'End time must be later than start time.' }] };
  }

  if (!isWholeMinute(input.start) || !isWholeMinute(input.end)) {
    errors.push({
      code: 'INVALID_TIME_RANGE',
      message: 'Slot times must be whole minutes.',
    });
    return { valid: false, errors };
  }

  if (input.end <= input.start) {
    errors.push({
      code: 'INVALID_TIME_RANGE',
      message: 'End time must be later than start time.',
    });
  }

  if (isWholeMinute(referenceNow) && input.end <= referenceNow) {
    errors.push({
      code: 'SLOT_ENDED',
      message: 'This slot has already ended.',
    });
  }

  const slots = Array.isArray(existingSlots) ? existingSlots : [];
  for (const existing of slots) {
    if (existing.id === excludeSlotId) continue;
    if (existing.status !== 'active') continue;
    if (intervalsOverlap(input.start, input.end, existing.start, existing.end)) {
      errors.push({
        code: 'RESTORE_OVERLAP',
        message: 'This slot overlaps an active slot. Edit the times first.',
        conflictSlotId: existing.id,
      });
      break;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateSchedule(state, referenceNow) {
  const errors = [];
  const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
  const slotMap = new Map(state.slots.map((s) => [s.id, s]));

  const activeSlots = state.slots
    .filter((s) => s.status === 'active')
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));

  for (let i = 0; i < activeSlots.length; i += 1) {
    const slot = activeSlots[i];
    if (!isWholeMinute(slot.start) || !isWholeMinute(slot.end) || slot.end <= slot.start) {
      errors.push({ code: 'INVALID_SLOT', message: `Active slot ${slot.id} has an invalid time range.` });
    }
    if (i > 0) {
      const prev = activeSlots[i - 1];
      if (intervalsOverlap(prev.start, prev.end, slot.start, slot.end)) {
        errors.push({
          code: 'SLOT_OVERLAP',
          message: `Active slots ${prev.id} and ${slot.id} overlap.`,
        });
      }
    }
  }

  const scheduledByTask = {};
  for (const task of state.tasks) {
    scheduledByTask[task.id] = 0;
  }

  const sessions = [...state.sessions].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id)
  );

  for (let i = 0; i < sessions.length; i += 1) {
    const session = sessions[i];
    const task = taskMap.get(session.taskId);
    const slot = slotMap.get(session.slotId);

    if (!task) {
      errors.push({ code: 'MISSING_TASK', message: `Session ${session.id} references missing task ${session.taskId}.` });
      continue;
    }
    if (!slot || slot.status !== 'active') {
      errors.push({ code: 'INACTIVE_SLOT', message: `Session ${session.id} is inside inactive or missing slot ${session.slotId}.` });
      continue;
    }
    if (!isWholeMinute(session.start) || !isWholeMinute(session.end) || session.end <= session.start) {
      errors.push({ code: 'INVALID_SESSION_RANGE', message: `Session ${session.id} has invalid bounds.` });
      continue;
    }
    if (session.start < slot.start || session.end > slot.end) {
      errors.push({ code: 'OUT_OF_SLOT_BOUNDS', message: `Session ${session.id} exceeds slot ${slot.id}.` });
    }
    if (isWholeMinute(referenceNow) && session.start < referenceNow) {
      errors.push({ code: 'SESSION_IN_PAST', message: `Session ${session.id} starts before reference time.` });
    }
    if (session.end > task.due) {
      errors.push({ code: 'PAST_DEADLINE', message: `Session ${session.id} finishes after deadline for ${task.name}.` });
    }

    if (i > 0) {
      const prev = sessions[i - 1];
      if (intervalsOverlap(prev.start, prev.end, session.start, session.end)) {
        errors.push({
          code: 'SESSION_OVERLAP',
          message: `Sessions ${prev.id} and ${session.id} overlap.`,
        });
      }
    }

    if (slot.reservationId !== null) {
      if (session.allocationType !== 'manual' || session.reservationId !== slot.reservationId) {
        errors.push({
          code: 'RESERVATION_CONFLICT',
          message: `Session ${session.id} conflicts with locked reservation ${slot.reservationId}.`,
        });
      }
    } else if (session.allocationType === 'manual' || session.reservationId !== null) {
      errors.push({
        code: 'ORPHAN_RESERVATION',
        message: `Manual session ${session.id} is missing a matching slot reservation lock.`,
      });
    }

    const duration = session.end - session.start;
    if (task.type === 'flexible') {
      if (duration < task.minimumSession) {
        errors.push({
          code: 'BELOW_MINIMUM',
          message: `Session ${session.id} (${duration}m) is below minimum (${task.minimumSession}m) for ${task.name}.`,
        });
      }
    } else if (task.type === 'single') {
      if (session.allocationType !== 'manual' || session.reservationId === null) {
        errors.push({
          code: 'SINGLE_REQUIRES_MANUAL',
          message: `Single-session task ${task.name} must be manually reserved.`,
        });
      }
      if (duration !== task.remainingMinutes) {
        errors.push({
          code: 'SINGLE_SPLIT',
          message: `Single-session task ${task.name} must match remaining duration (${task.remainingMinutes}m).`,
        });
      }
    }

    scheduledByTask[task.id] += duration;
  }

  const shortfalls = {};
  for (const task of state.tasks) {
    const scheduled = scheduledByTask[task.id];
    if (task.remainingMinutes === 0 && scheduled > 0) {
      errors.push({
        code: 'ZERO_REMAINING_SCHEDULED',
        message: `Task ${task.name} has zero remaining minutes but is scheduled.`,
      });
    }
    const shortfall = task.remainingMinutes - scheduled;
    if (shortfall < 0) {
      errors.push({
        code: 'NEGATIVE_SHORTFALL',
        message: `Task ${task.name} is over-scheduled by ${Math.abs(shortfall)} minutes.`,
      });
    }
    shortfalls[task.id] = shortfall;
  }

  return {
    valid: errors.length === 0,
    errors,
    shortfalls,
    scheduledByTask,
  };
}

export function buildReservationSignature(state) {
  const lockedSlots = state.slots
    .filter((s) => s.reservationId !== null)
    .map((s) => `${s.id}:${s.status}:${s.reservationId}:${s.reservedTaskId ?? ''}:${s.start}-${s.end}`)
    .sort();
  const manualSessions = state.sessions
    .filter((s) => s.allocationType === 'manual' || s.reservationId !== null)
    .map((s) => `${s.slotId}:${s.taskId}:${s.reservationId ?? ''}:${s.start}-${s.end}`)
    .sort();
  return JSON.stringify({ lockedSlots, manualSessions });
}

export function buildScheduleSignature(sessions) {
  return JSON.stringify(
    [...sessions]
      .map((s) => `${s.slotId}|${s.taskId}|${s.start}|${s.end}|${s.allocationType}|${s.reservationId ?? ''}|${s.allocationStatus}`)
      .sort()
  );
}
