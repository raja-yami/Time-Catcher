import { formatWibDayName, formatWibTime } from '../engine/time.js';
import { computeFreeGaps } from '../engine/scheduling.js';

export const MESSAGES = Object.freeze({
  LATE_FREE_TIME: 'The remaining free time is after your deadline.',
  SINGLE_SESSION_TEMPLATE: 'Reserve one uninterrupted {remainingMinutes}-minute slot.',
  NO_SAFE_MOVE: 'No safe single move found. Try adding availability.',
  STALE_CARD: 'Your schedule changed. Review the updated options.',
  RESTORE_OVERLAP: 'This slot overlaps an active slot. Edit the times first.',
  SLOT_ENDED: 'This slot has already ended.',
  NO_TASKS: 'Add a task to get started.',
  ALL_FIT: 'All estimated work fits.',
  PERSONAL_SCHEDULE_LIFETIME: 'Saved in this browser on this device. Switching modes or resetting the demo never changes My schedule.',
  PERSONAL_STORAGE_FALLBACK: 'Browser storage is unavailable. Reloading or closing this page clears My schedule.',
  INVALID_TIME_RANGE: 'End time must be later than start time.',
});

export const ACTION_LABELS = Object.freeze({
  TRY_EXAMPLE: 'Try an example',
  MY_SCHEDULE: 'My schedule',
  CANCEL_SLOT: 'Cancel slot',
  PREVIEW: 'Preview',
  APPLY: 'Apply',
  UNDO: 'Undo',
  RESTORE_SLOT: 'Restore slot',
  RESET_DEMO: 'Reset demo',
  ADD_AVAILABILITY: 'Add availability',
  ADD_TASK: 'Add task',
  EDIT_TASK: 'Edit task',
  DELETE_TASK: 'Delete task',
  EDIT_SLOT: 'Edit slot',
  DELETE_SLOT: 'Delete slot',
  VIEW_SWAP: 'View swap',
  MARK_DONE: 'Done',
  LOG_15M: 'Log 15m',
  RESERVE_SLOT: 'Reserve slot',
  REOPEN: 'Reopen',
  CREATE_MATCHING_SLOT: 'Create matching slot',
  HIDE_PREVIEW: 'Hide preview',
  CANCEL: 'Cancel',
});

export const DIFF_LABELS = Object.freeze({
  ADDED: 'Added',
  EXTENDED: 'Extended',
  MOVED: 'Moved',
  IF_APPLIED: 'If applied',
  CANCELLED: 'Cancelled',
  REVIEW_REQUIRED: 'Reservation needs review',
});

export function formatSingleSessionMessage(remainingMinutes) {
  return MESSAGES.SINGLE_SESSION_TEMPLATE.replace(
    '{remainingMinutes}',
    String(remainingMinutes)
  );
}

export function formatCancelSummary({ lostMinutes, recoveredMinutes, shortfallMinutes }) {
  return `${lostMinutes} min lost · ${recoveredMinutes} min recovered · ${shortfallMinutes} min still needed.`;
}

export function formatExtendedLabel(deltaMinutes) {
  return `Extended · +${deltaMinutes} min`;
}

export function formatRecoveryOptionTitle({ donorTaskName, toStart, recoveredMinutes, targetTaskName }) {
  const targetDay = formatWibDayName(toStart);
  return `Move ${donorTaskName} to ${targetDay} and recover ${recoveredMinutes} min for ${targetTaskName}.`;
}

export function formatRecoveryOptionReason({
  donorTaskName,
  targetTaskName,
  toStart,
  toEnd,
  donorDue,
  targetDue,
}) {
  const targetDay = formatWibDayName(toStart);
  const finishTime = formatWibTime(toEnd);
  const donorDueTime = formatWibTime(donorDue);
  if (toEnd > targetDue) {
    return `${targetDay} is too late for ${targetTaskName}, but ${donorTaskName} can finish at ${finishTime} before its ${donorDueTime} deadline.`;
  }
  return `${donorTaskName} can finish at ${finishTime} before its ${donorDueTime} deadline, freeing time for ${targetTaskName}.`;
}

export function explainTaskShortfall({
  task,
  state,
  referenceNow,
  shortfall,
  taskOptions = [],
}) {
  if (shortfall <= 0) {
    return MESSAGES.ALL_FIT;
  }
  if (task.type === 'single') {
    return formatSingleSessionMessage(task.remainingMinutes);
  }
  if (taskOptions.length > 0) {
    const top = taskOptions[0];
    return `${shortfall} min still needed. Review recovery option: ${top.title}`;
  }

  const gaps = computeFreeGaps(state, referenceNow);
  const usableBeforeDue = gaps.some((g) => {
    const end = Math.min(g.end, task.due);
    return end - g.start >= task.minimumSession;
  });
  const hasFreeAfterDue = gaps.some((g) => g.end > task.due);

  if (!usableBeforeDue && hasFreeAfterDue) {
    return MESSAGES.LATE_FREE_TIME;
  }
  return MESSAGES.NO_SAFE_MOVE;
}

export function getCatalogEntries() {
  return {
    messages: MESSAGES,
    actions: ACTION_LABELS,
    diffs: DIFF_LABELS,
  };
}
