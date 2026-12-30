import { PRIORITY_RANK, cloneState, createSession } from '../state.js';
import {
  buildReservationSignature,
  buildScheduleSignature,
  validateSchedule,
} from './validation.js';
import {
  computeFreeGaps,
  computeScheduleDiff,
  fillIntervalForTask,
  mergeSessions,
  normalizeTimeInState,
} from './scheduling.js';
import {
  formatRecoveryOptionReason,
  formatRecoveryOptionTitle,
} from '../ui/messages.en.js';

export function simulateSingleMove(baseState, moveSpec, referenceNow) {
  const workingBase = cloneState(baseState);
  normalizeTimeInState(workingBase, referenceNow);
  const baseCheck = validateSchedule(workingBase, referenceNow);
  if (!baseCheck.valid) {
    return { ok: false, reason: 'BASE_INVALID', errors: baseCheck.errors };
  }

  const targetTask = workingBase.tasks.find((t) => t.id === moveSpec.targetTaskId);
  if (!targetTask || targetTask.type !== 'flexible') {
    return { ok: false, reason: 'TARGET_NOT_FLEXIBLE' };
  }

  const baseTargetShortfall = baseCheck.shortfalls[targetTask.id] ?? 0;
  if (baseTargetShortfall <= 0) {
    return { ok: false, reason: 'TARGET_HAS_NO_SHORTFALL' };
  }

  const donor = workingBase.sessions.find((s) => s.id === moveSpec.donorSessionId);
  if (!donor) {
    return { ok: false, reason: 'DONOR_NOT_FOUND' };
  }
  if (donor.taskId === targetTask.id) {
    return { ok: false, reason: 'DONOR_SAME_TASK' };
  }
  if (donor.allocationType !== 'automatic' || donor.reservationId !== null) {
    return { ok: false, reason: 'DONOR_NOT_AUTOMATIC' };
  }

  const donorSlot = workingBase.slots.find((s) => s.id === donor.slotId);
  if (
    !donorSlot ||
    donorSlot.status !== 'active' ||
    donorSlot.reservationId !== null ||
    donorSlot.reservationNeedsReview === true
  ) {
    return { ok: false, reason: 'DONOR_SLOT_LOCKED_OR_INACTIVE' };
  }

  const donorTask = workingBase.tasks.find((t) => t.id === donor.taskId);
  if (!donorTask) {
    return { ok: false, reason: 'DONOR_TASK_MISSING' };
  }
  if ((PRIORITY_RANK[donorTask.priority] ?? 0) > (PRIORITY_RANK[targetTask.priority] ?? 0)) {
    return { ok: false, reason: 'DONOR_HIGHER_PRIORITY' };
  }

  const donorDuration = donor.end - donor.start;
  const toStart = moveSpec.toStart;
  const toEnd = toStart + donorDuration;
  if (toStart < referenceNow || toEnd > donorTask.due) {
    return { ok: false, reason: 'MOVE_OUT_OF_TIME_BOUNDS' };
  }
  if (moveSpec.toSlotId === donor.slotId && toStart === donor.start) {
    return { ok: false, reason: 'NO_OP_MOVE' };
  }

  const toSlot = workingBase.slots.find((s) => s.id === moveSpec.toSlotId);
  if (
    !toSlot ||
    toSlot.status !== 'active' ||
    toSlot.reservationId !== null ||
    toSlot.reservationNeedsReview === true
  ) {
    return { ok: false, reason: 'TARGET_SLOT_UNAVAILABLE' };
  }

  const baseGaps = computeFreeGaps(workingBase, referenceNow);
  const matchingGap = baseGaps.find(
    (g) => g.slotId === moveSpec.toSlotId && g.start <= toStart && g.end >= toEnd
  );
  if (!matchingGap) {
    return { ok: false, reason: 'NO_MATCHING_FREE_GAP' };
  }

  const baseReservationSig = buildReservationSignature(workingBase);
  const candidate = cloneState(workingBase);

  const remainingSessions = candidate.sessions.filter((s) => s.id !== donor.id);
  const movedSession = createSession({
    id: donor.id,
    taskId: donor.taskId,
    slotId: moveSpec.toSlotId,
    start: toStart,
    end: toEnd,
    allocationType: 'automatic',
    reservationId: null,
    allocationStatus: donor.allocationStatus,
    fragments: [
      {
        start: toStart,
        end: toEnd,
        origin: 'moved',
        sourceSlotId: donor.slotId,
        sourceStart: donor.start,
        sourceEnd: donor.end,
      },
    ],
  });

  try {
    candidate.sessions = mergeSessions([...remainingSessions, movedSession]);
  } catch (err) {
    if (err instanceof Error) return { ok: false, reason: 'MERGE_CONFLICT' };
    throw err;
  }

  fillIntervalForTask(
    candidate,
    targetTask.id,
    donor.slotId,
    donor.start,
    donor.end,
    referenceNow,
    'added'
  );

  try {
    candidate.sessions = mergeSessions(candidate.sessions);
  } catch (err) {
    if (err instanceof Error) return { ok: false, reason: 'MERGE_CONFLICT' };
    throw err;
  }

  const candidateCheck = validateSchedule(candidate, referenceNow);
  if (!candidateCheck.valid) {
    return { ok: false, reason: 'CANDIDATE_INVALID', errors: candidateCheck.errors };
  }

  const newTargetShortfall = candidateCheck.shortfalls[targetTask.id] ?? 0;
  if (newTargetShortfall >= baseTargetShortfall) {
    return { ok: false, reason: 'NO_SHORTFALL_IMPROVEMENT' };
  }

  for (const task of candidate.tasks) {
    if (task.id === targetTask.id) continue;
    const baseOther = baseCheck.shortfalls[task.id] ?? 0;
    const newOther = candidateCheck.shortfalls[task.id] ?? 0;
    if (newOther > baseOther) {
      return { ok: false, reason: 'REGRESSED_OTHER_TASK', regressedTaskId: task.id };
    }
  }

  if (buildReservationSignature(candidate) !== baseReservationSig) {
    return { ok: false, reason: 'RESERVATION_CHANGED' };
  }

  const recoveredMinutes = baseTargetShortfall - newTargetShortfall;
  const startDeltaMinutes = Math.abs(toStart - donor.start);
  const diff = computeScheduleDiff(workingBase, candidate, null);
  candidate.lastDiff = diff;
  const scheduleSignature = buildScheduleSignature(candidate.sessions);

  return {
    ok: true,
    state: candidate,
    diff,
    shortfalls: candidateCheck.shortfalls,
    recoveredMinutes,
    startDeltaMinutes,
    scheduleSignature,
    targetTask,
    donorTask,
    donor,
    toSlot,
    toStart,
    toEnd,
  };
}

export function deduplicateAndRankOptions(options, maxPerTarget = 2) {
  const seenByTarget = new Map();
  const grouped = new Map();

  for (const option of options) {
    const targetId = option.targetTaskId;
    if (!seenByTarget.has(targetId)) {
      seenByTarget.set(targetId, new Set());
      grouped.set(targetId, []);
    }
    const seen = seenByTarget.get(targetId);
    if (seen.has(option.expectedScheduleSignature)) continue;
    seen.add(option.expectedScheduleSignature);
    grouped.get(targetId).push(option);
  }

  const ranked = [];
  for (const list of grouped.values()) {
    list.sort((a, b) => {
      if (b.recoveredMinutes !== a.recoveredMinutes) return b.recoveredMinutes - a.recoveredMinutes;
      if (a.startDeltaMinutes !== b.startDeltaMinutes) return a.startDeltaMinutes - b.startDeltaMinutes;
      return a.id.localeCompare(b.id);
    });
    ranked.push(...list.slice(0, maxPerTarget));
  }
  return ranked;
}

export function findRecoveryOptions(baseState, referenceNow) {
  const workingBase = cloneState(baseState);
  normalizeTimeInState(workingBase, referenceNow);
  const baseCheck = validateSchedule(workingBase, referenceNow);
  if (!baseCheck.valid) {
    return [];
  }

  const flexibleShortfallTasks = workingBase.tasks
    .filter((t) => t.type === 'flexible' && (baseCheck.shortfalls[t.id] ?? 0) > 0)
    .sort((a, b) => {
      if (a.due !== b.due) return a.due - b.due;
      const rankDiff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (rankDiff !== 0) return rankDiff;
      return a.order - b.order;
    });

  const gaps = computeFreeGaps(workingBase, referenceNow);
  const allOptions = [];

  for (const targetTask of flexibleShortfallTasks) {
    const seenSignatures = new Set();
    const targetOptions = [];

    const donorCandidates = workingBase.sessions
      .filter((s) => {
        if (s.taskId === targetTask.id) return false;
        if (s.allocationType !== 'automatic' || s.reservationId !== null) return false;
        const slot = workingBase.slots.find((sl) => sl.id === s.slotId);
        if (
          !slot ||
          slot.status !== 'active' ||
          slot.reservationId !== null ||
          slot.reservationNeedsReview === true
        ) {
          return false;
        }
        const donorTask = workingBase.tasks.find((t) => t.id === s.taskId);
        if (!donorTask) return false;
        return (PRIORITY_RANK[donorTask.priority] ?? 0) <= (PRIORITY_RANK[targetTask.priority] ?? 0);
      })
      .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));

    for (const donor of donorCandidates) {
      const donorTask = workingBase.tasks.find((t) => t.id === donor.taskId);
      const donorDuration = donor.end - donor.start;

      for (const gap of gaps) {
        const usableEnd = Math.min(gap.end, donorTask.due);
        if (usableEnd - gap.start < donorDuration) continue;
        const toStart = gap.start;
        if (gap.slotId === donor.slotId && toStart === donor.start) continue;

        const sim = simulateSingleMove(
          workingBase,
          {
            targetTaskId: targetTask.id,
            donorSessionId: donor.id,
            toSlotId: gap.slotId,
            toStart,
          },
          referenceNow
        );

        if (!sim.ok) continue;
        if (seenSignatures.has(sim.scheduleSignature)) continue;
        seenSignatures.add(sim.scheduleSignature);

        const id = `move-${targetTask.id}-${donor.id}-${gap.slotId}-${toStart}`;
        targetOptions.push({
          id,
          mode: workingBase.mode,
          baseVersion: workingBase.version,
          targetTaskId: targetTask.id,
          donorSessionId: donor.id,
          donorTaskId: donorTask.id,
          fromSlotId: donor.slotId,
          fromStart: donor.start,
          fromEnd: donor.end,
          toSlotId: gap.slotId,
          toStart: sim.toStart,
          toEnd: sim.toEnd,
          donorDue: donorTask.due,
          targetDue: targetTask.due,
          recoveredMinutes: sim.recoveredMinutes,
          startDeltaMinutes: sim.startDeltaMinutes,
          shortfallsAfter: sim.shortfalls,
          expectedScheduleSignature: sim.scheduleSignature,
          diff: sim.diff,
          resultingState: sim.state,
          title: formatRecoveryOptionTitle({
            donorTaskName: donorTask.name,
            toStart: sim.toStart,
            recoveredMinutes: sim.recoveredMinutes,
            targetTaskName: targetTask.name,
          }),
          reason: formatRecoveryOptionReason({
            donorTaskName: donorTask.name,
            targetTaskName: targetTask.name,
            toStart: sim.toStart,
            toEnd: sim.toEnd,
            donorDue: donorTask.due,
            targetDue: targetTask.due,
          }),
        });
      }
    }

    allOptions.push(...targetOptions);
  }

  return deduplicateAndRankOptions(allOptions, 2);
}
