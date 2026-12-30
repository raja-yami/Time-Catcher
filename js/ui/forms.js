import {
  formatWibRange,
  formatWibSlotDate,
  formatWibTime,
  WIB_OFFSET_MINUTES,
  WIB_TIME_ZONE,
  wibToEpochMin,
} from '../engine/time.js';
import { formatSlotHeading } from './schedule.js';
import { formatSingleSessionMessage, MESSAGES } from './messages.en.js';

const INTEGER_PATTERN = /^\d+$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

export function parseWibDateTime(dateStr, timeStr) {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const dMatch = DATE_PATTERN.exec(dateStr.trim());
  const tMatch = TIME_PATTERN.exec(timeStr.trim());
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute)
  ) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  const epochMin = wibToEpochMin(year, month, day, hour, minute);
  const check = new Date((epochMin + WIB_OFFSET_MINUTES) * 60_000);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }
  return epochMin;
}

export function formatWibDateInput(epochMinutes) {
  const date = new Date(epochMinutes * 60_000);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

function parseStrictNonNegativeInt(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!INTEGER_PATTERN.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) ? num : null;
}

function showError(errorEl, message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function clearError(errorEl) {
  errorEl.textContent = '';
  errorEl.hidden = true;
}

function clearConfirmPanel(panel) {
  if (!panel) return;
  panel.replaceChildren();
  panel.hidden = true;
  panel.dataset.confirmKind = '';
}

function renderConfirmPanel(doc, panel, message, buttons, kind = 'impact') {
  panel.replaceChildren();
  panel.dataset.confirmKind = kind;
  const p = doc.createElement('p');
  p.textContent = message;
  panel.appendChild(p);
  const actions = doc.createElement('div');
  actions.className = 'inline-confirm-actions';
  for (const spec of buttons) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = spec.className || 'btn btn-secondary';
    btn.textContent = spec.label;
    btn.addEventListener('click', spec.onClick);
    actions.appendChild(btn);
  }
  panel.appendChild(actions);
  panel.hidden = false;
}

function enrichOverlapMessage(res, state) {
  if (res.ok || res.code !== 'RESTORE_OVERLAP') return res.message;
  const conflictId = res.errors?.[0]?.conflictSlotId;
  if (!conflictId) return res.message;
  const slot = state.slots.find((s) => s.id === conflictId);
  if (!slot) return res.message;
  return `${res.message} (${formatSlotHeading(slot.label)}: ${formatWibRange(slot.start, slot.end)})`;
}

function snapshotFormValues(form) {
  const values = {};
  for (const el of form.querySelectorAll('input, select, textarea')) {
    if (!el.id || el.type === 'hidden') continue;
    values[el.id] = el.value;
  }
  return JSON.stringify(values);
}

export function bindDialogs(doc, getStateSnapshot, handlers) {
  const openers = new Map();
  const initialSnapshots = new Map();
  const openScrollY = { value: 0 };

  let activeDialogId = null;
  let pendingAvailConfirmKey = null;
  let pendingTaskConfirmKey = null;
  let pendingReturnReserveTaskId = null;
  let availEndDateTouched = false;

  const availForm = doc.getElementById('availability-form');
  const availError = doc.getElementById('availability-error');
  const availConfirmPanel = doc.getElementById('avail-confirm-panel');
  const availDeleteBtn = doc.getElementById('avail-delete-btn');
  const availDatePreview = doc.getElementById('avail-datetime-preview');
  const availDateInput = doc.getElementById('avail-date');
  const availStartInput = doc.getElementById('avail-start');
  const availEndDateInput = doc.getElementById('avail-end-date');
  const availEndInput = doc.getElementById('avail-end');

  const taskForm = doc.getElementById('task-form');
  const taskError = doc.getElementById('task-error');
  const taskConfirmPanel = doc.getElementById('task-confirm-panel');
  const taskDeleteBtn = doc.getElementById('task-delete-btn');
  const taskTypeSelect = doc.getElementById('task-type');
  const taskMinWrap = doc.getElementById('task-min-wrap');
  const taskRemainingInput = doc.getElementById('task-remaining');
  const taskMinInput = doc.getElementById('task-minimum');
  const taskDueDateInput = doc.getElementById('task-due-date');
  const taskDueTimeInput = doc.getElementById('task-due-time');
  const taskDatePreview = doc.getElementById('task-datetime-preview');
  const presetButtons = [...doc.querySelectorAll('[data-duration-preset]')];

  const reserveForm = doc.getElementById('reserve-form');
  const reserveError = doc.getElementById('reserve-error');
  const reserveCreateSlotBtn = doc.getElementById('reserve-create-slot-btn');

  function getFormForDialog(dialogId) {
    if (dialogId === 'availability-dialog') return availForm;
    if (dialogId === 'task-dialog') return taskForm;
    if (dialogId === 'reserve-dialog') return reserveForm;
    return null;
  }

  function isDialogDirty(dialogId) {
    const form = getFormForDialog(dialogId);
    if (!form || !initialSnapshots.has(dialogId)) return false;
    return snapshotFormValues(form) !== initialSnapshots.get(dialogId);
  }

  function resetDeleteArmed(btn, defaultLabel) {
    if (!btn) return;
    btn.dataset.armed = 'false';
    btn.textContent = defaultLabel;
    btn.classList.remove('is-armed');
  }

  function resetDialogTransientState(dialogId) {
    if (dialogId === 'availability-dialog') {
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      pendingAvailConfirmKey = null;
      clearConfirmPanel(availConfirmPanel);
    } else if (dialogId === 'task-dialog') {
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      pendingTaskConfirmKey = null;
      clearConfirmPanel(taskConfirmPanel);
    }
  }

  function updateAvailPreview() {
    if (!availDatePreview) return;
    const start = parseWibDateTime(availDateInput.value, availStartInput.value);
    const end = parseWibDateTime(availEndDateInput.value, availEndInput.value);
    if (start === null || end === null) {
      availDatePreview.textContent = 'Enter valid dates and 24-hour WIB times (HH:MM).';
      return;
    }
    const duration = end - start;
    if (duration <= 0) {
      availDatePreview.textContent = 'End must be after start.';
      return;
    }
    const sameDay = availDateInput.value === availEndDateInput.value;
    availDatePreview.textContent = sameDay
      ? `${formatWibSlotDate(start)} · ${formatWibTime(start)}–${formatWibTime(end)} WIB (${duration} min)`
      : `${formatWibSlotDate(start)} ${formatWibTime(start)} → ${formatWibSlotDate(end)} ${formatWibTime(end)} WIB (${duration} min)`;
  }

  function updateTaskPreview() {
    if (!taskDatePreview) return;
    const due = parseWibDateTime(taskDueDateInput.value, taskDueTimeInput.value);
    if (due === null) {
      taskDatePreview.textContent = 'Enter a valid deadline date and 24-hour WIB time (HH:MM).';
      return;
    }
    taskDatePreview.textContent = `Deadline: ${formatWibSlotDate(due)}, ${formatWibTime(due)} WIB`;
  }

  function focusTarget(target, fallbackFocusId) {
    if (target && target.isConnected !== false && typeof target.focus === 'function') {
      target.focus();
      return;
    }
    if (fallbackFocusId) {
      const fallback = doc.getElementById(fallbackFocusId);
      if (fallback && typeof fallback.focus === 'function') {
        fallback.focus();
      }
    }
  }

  function lockBodyScroll() {
    const win = doc.defaultView;
    openScrollY.value = win?.scrollY ?? 0;
    doc.body.classList.add('dialog-open');
  }

  function unlockBodyScroll() {
    const anyOpen = [...doc.querySelectorAll('dialog.modal-dialog')].some((d) => d.open);
    if (anyOpen) return;
    doc.body.classList.remove('dialog-open');
    const win = doc.defaultView;
    if (win && typeof win.scrollTo === 'function') {
      win.scrollTo(0, openScrollY.value);
    }
  }

  function openDialog(dialogId, openerEl) {
    const dialog = doc.getElementById(dialogId);
    if (!dialog) return;
    if (openerEl) openers.set(dialogId, openerEl);
    activeDialogId = dialogId;
    const form = getFormForDialog(dialogId);
    if (form) initialSnapshots.set(dialogId, snapshotFormValues(form));
    lockBodyScroll();
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function forceCloseDialog(dialogId, fallbackFocusId = null) {
    const dialog = doc.getElementById(dialogId);
    if (!dialog) return;
    const opener = openers.get(dialogId) ?? null;
    openers.delete(dialogId);
    initialSnapshots.delete(dialogId);
    if (activeDialogId === dialogId) activeDialogId = null;
    resetDialogTransientState(dialogId);
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    unlockBodyScroll();
    focusTarget(opener, fallbackFocusId);
  }

  function requestCloseDialog(dialogId) {
    if (dialogId !== 'reserve-dialog' && isDialogDirty(dialogId)) {
      const panel = dialogId === 'availability-dialog' ? availConfirmPanel : taskConfirmPanel;
      renderConfirmPanel(
        doc,
        panel,
        'Discard unsaved changes?',
        [
          {
            label: 'Keep editing',
            className: 'btn btn-secondary',
            onClick: () => {
              clearConfirmPanel(panel);
            },
          },
          {
            label: 'Discard changes',
            className: 'btn btn-danger-outline',
            onClick: () => {
              if (dialogId === 'availability-dialog') pendingReturnReserveTaskId = null;
              forceCloseDialog(dialogId);
            },
          },
        ],
        'discard'
      );
      panel.scrollIntoView?.({ block: 'nearest' });
      panel.querySelector('button')?.focus();
      return;
    }
    if (dialogId === 'availability-dialog') pendingReturnReserveTaskId = null;
    forceCloseDialog(dialogId);
  }

  for (const dialog of doc.querySelectorAll('dialog.modal-dialog')) {
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      requestCloseDialog(dialog.id);
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestCloseDialog(dialog.id);
      }
    });
    dialog.addEventListener('close', () => {
      resetDialogTransientState(dialog.id);
      unlockBodyScroll();
      if (!openers.has(dialog.id)) return;
      const opener = openers.get(dialog.id);
      openers.delete(dialog.id);
      initialSnapshots.delete(dialog.id);
      if (activeDialogId === dialog.id) activeDialogId = null;
      focusTarget(opener, null);
    });
  }

  for (const btn of doc.querySelectorAll('[data-close-dialog]')) {
    btn.addEventListener('click', () => {
      requestCloseDialog(btn.dataset.closeDialog);
    });
  }

  availDateInput.addEventListener('input', () => {
    if (!availEndDateTouched && !doc.getElementById('avail-edit-id').value.trim()) {
      availEndDateInput.value = availDateInput.value;
    }
    updateAvailPreview();
  });
  availEndDateInput.addEventListener('input', () => {
    availEndDateTouched = true;
    updateAvailPreview();
  });
  availStartInput.addEventListener('input', updateAvailPreview);
  availEndInput.addEventListener('input', updateAvailPreview);

  for (const input of availForm.querySelectorAll('input, select')) {
    input.addEventListener('input', () => {
      pendingAvailConfirmKey = null;
      if (availConfirmPanel.dataset.confirmKind !== 'discard') {
        clearConfirmPanel(availConfirmPanel);
      }
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
    });
    input.addEventListener('change', () => {
      pendingAvailConfirmKey = null;
      if (availConfirmPanel.dataset.confirmKind !== 'discard') {
        clearConfirmPanel(availConfirmPanel);
      }
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
    });
  }

  availDeleteBtn.addEventListener('click', () => {
    const editId = doc.getElementById('avail-edit-id').value.trim();
    if (!editId) return;
    if (availDeleteBtn.dataset.armed !== 'true') {
      const { state } = getStateSnapshot();
      const slot = state.slots.find((s) => s.id === editId);
      const slotSessions = state.sessions.filter((s) => s.slotId === editId);
      const totalMinutes = slotSessions.reduce((sum, s) => sum + (s.end - s.start), 0);
      const slotLabel = slot ? formatSlotHeading(slot.label) : 'this slot';
      availDeleteBtn.dataset.armed = 'true';
      availDeleteBtn.textContent = 'Confirm delete';
      availDeleteBtn.classList.add('is-armed');
      showError(
        availError,
        `Permanent action: deleting ${slotLabel} removes ${slotSessions.length} scheduled session${slotSessions.length === 1 ? '' : 's'} (${totalMinutes} min). Tasks will not be deleted. Select Confirm delete to proceed.`
      );
      return;
    }
    const res = handlers.onDeleteSlot(editId);
    if (!res.ok) {
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      showError(availError, res.message);
      return;
    }
    availForm.reset();
    forceCloseDialog('availability-dialog', 'btn-add-availability');
  });

  function submitAvailabilityPayload(editId, payload, confirmationKey = null) {
    const res = editId
      ? handlers.onSubmitEditSlot(editId, payload, confirmationKey ? { confirmationKey } : {})
      : handlers.onSubmitAvailability(payload);
    if (!res.ok) {
      const { state } = getStateSnapshot();
      showError(availError, enrichOverlapMessage(res, state));
      return;
    }
    availForm.reset();
    const returnTaskId = pendingReturnReserveTaskId;
    pendingReturnReserveTaskId = null;
    forceCloseDialog('availability-dialog');
    if (returnTaskId) {
      api.openReserve(returnTaskId, doc.getElementById('btn-add-availability'));
    }
  }

  availForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(availError);
    clearConfirmPanel(availConfirmPanel);

    const editId = doc.getElementById('avail-edit-id').value.trim();
    const label = doc.getElementById('avail-label').value.trim();
    const dateVal = availDateInput.value;
    const startVal = availStartInput.value;
    const endDateVal = availEndDateInput.value;
    const endVal = availEndInput.value;

    const start = parseWibDateTime(dateVal, startVal);
    const end = parseWibDateTime(endDateVal, endVal);
    if (start === null || end === null || end <= start) {
      showError(availError, MESSAGES.INVALID_TIME_RANGE);
      return;
    }

    const payload = { label, start, end };
    if (editId) {
      const impact = handlers.onInspectEditSlot(editId, payload);
      if (!impact.ok) {
        const { state } = getStateSnapshot();
        showError(availError, enrichOverlapMessage(impact, state));
        return;
      }
      if (impact.requiresConfirmation && pendingAvailConfirmKey !== impact.confirmationKey) {
        pendingAvailConfirmKey = impact.confirmationKey;
        renderConfirmPanel(doc, availConfirmPanel, impact.summary, [
          {
            label: 'Cancel',
            className: 'btn btn-quiet',
            onClick: () => {
              pendingAvailConfirmKey = null;
              clearConfirmPanel(availConfirmPanel);
            },
          },
          {
            label: 'Confirm release & save',
            className: 'btn btn-danger-outline',
            onClick: () => {
              submitAvailabilityPayload(editId, payload, impact.confirmationKey);
            },
          },
        ]);
        return;
      }
    }

    submitAvailabilityPayload(editId, payload, pendingAvailConfirmKey);
  });

  const syncPresetStates = () => {
    const current = String(taskRemainingInput.value ?? '').trim();
    for (const btn of presetButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.durationPreset === current));
    }
  };

  for (const btn of presetButtons) {
    btn.addEventListener('click', () => {
      taskRemainingInput.value = btn.dataset.durationPreset;
      syncPresetStates();
      pendingTaskConfirmKey = null;
      clearConfirmPanel(taskConfirmPanel);
    });
  }
  taskRemainingInput.addEventListener('input', syncPresetStates);
  taskDueDateInput.addEventListener('input', updateTaskPreview);
  taskDueTimeInput.addEventListener('input', updateTaskPreview);

  const syncMinimumVisibility = () => {
    taskMinWrap.hidden = taskTypeSelect.value !== 'flexible';
  };
  taskTypeSelect.addEventListener('change', syncMinimumVisibility);

  for (const input of taskForm.querySelectorAll('input, select')) {
    input.addEventListener('input', () => {
      pendingTaskConfirmKey = null;
      if (taskConfirmPanel.dataset.confirmKind !== 'discard') {
        clearConfirmPanel(taskConfirmPanel);
      }
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
    });
    input.addEventListener('change', () => {
      pendingTaskConfirmKey = null;
      if (taskConfirmPanel.dataset.confirmKind !== 'discard') {
        clearConfirmPanel(taskConfirmPanel);
      }
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
    });
  }

  taskDeleteBtn.addEventListener('click', () => {
    const editId = doc.getElementById('task-edit-id').value.trim();
    if (!editId) return;
    if (taskDeleteBtn.dataset.armed !== 'true') {
      const { state } = getStateSnapshot();
      const task = state.tasks.find((t) => t.id === editId);
      const taskSessions = state.sessions.filter((s) => s.taskId === editId);
      const totalMinutes = taskSessions.reduce((sum, s) => sum + (s.end - s.start), 0);
      const taskName = task ? task.name : 'this task';
      taskDeleteBtn.dataset.armed = 'true';
      taskDeleteBtn.textContent = 'Confirm delete';
      taskDeleteBtn.classList.add('is-armed');
      showError(
        taskError,
        `Permanent action: deleting "${taskName}" removes ${taskSessions.length} scheduled session${taskSessions.length === 1 ? '' : 's'} (${totalMinutes} min). Select Confirm delete to proceed.`
      );
      return;
    }
    const res = handlers.onDeleteTask(editId);
    if (!res.ok) {
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      showError(taskError, res.message);
      return;
    }
    taskForm.reset();
    forceCloseDialog('task-dialog', 'btn-add-task');
  });

  function submitTaskPayload(editId, payload, confirmationKey = null) {
    const res = editId
      ? handlers.onSubmitEditTask(editId, payload, confirmationKey ? { confirmationKey } : {})
      : handlers.onSubmitAddTask(payload);
    if (!res.ok) {
      showError(taskError, res.message);
      return;
    }
    taskForm.reset();
    forceCloseDialog('task-dialog');
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(taskError);
    clearConfirmPanel(taskConfirmPanel);

    const editId = doc.getElementById('task-edit-id').value.trim();
    const isReopen = doc.getElementById('task-reopen-mode').value === 'true';
    const name = doc.getElementById('task-name').value.trim();
    const dueDate = taskDueDateInput.value;
    const dueTime = taskDueTimeInput.value;
    const remainingRaw = taskRemainingInput.value;
    const type = taskTypeSelect.value;
    const minRaw = taskMinInput.value;
    const priority = doc.getElementById('task-priority').value;

    if (!name) {
      showError(taskError, 'Task name cannot be empty.');
      return;
    }
    const due = parseWibDateTime(dueDate, dueTime);
    if (due === null) {
      showError(taskError, 'Deadline must be a valid date and 24-hour WIB time.');
      return;
    }
    const remainingMinutes = parseStrictNonNegativeInt(remainingRaw);
    if (isReopen && (remainingMinutes === null || remainingMinutes <= 0)) {
      showError(taskError, 'Enter positive remaining minutes to reopen this task.');
      return;
    }
    if (remainingMinutes === null) {
      showError(taskError, 'Remaining minutes must be a non-negative whole number.');
      return;
    }

    let minimumSession = null;
    if (type === 'flexible') {
      minimumSession = parseStrictNonNegativeInt(minRaw);
      if (minimumSession === null || minimumSession <= 0) {
        showError(taskError, 'Minimum session for flexible tasks must be a positive whole number.');
        return;
      }
      if (remainingMinutes > 0 && remainingMinutes < minimumSession) {
        renderConfirmPanel(
          doc,
          taskConfirmPanel,
          `Remaining minutes (${remainingMinutes} min) is smaller than minimum session (${minimumSession} min). Choose how to continue.`,
          [
            {
              label: 'Cancel',
              className: 'btn btn-quiet',
              onClick: () => clearConfirmPanel(taskConfirmPanel),
            },
            {
              label: `Set minimum to ${remainingMinutes} min & save`,
              className: 'btn btn-primary',
              onClick: () => {
                taskMinInput.value = String(remainingMinutes);
                const adjustedPayload = {
                  name,
                  due,
                  remainingMinutes,
                  type,
                  minimumSession: remainingMinutes,
                  priority,
                };
                clearConfirmPanel(taskConfirmPanel);
                submitTaskPayload(editId, adjustedPayload, null);
              },
            },
          ]
        );
        return;
      }
    }

    const payload = {
      name,
      due,
      remainingMinutes,
      type,
      minimumSession,
      priority,
    };

    if (editId) {
      const impact = handlers.onInspectEditTask(editId, payload);
      if (!impact.ok) {
        showError(taskError, impact.message);
        return;
      }
      if (impact.requiresConfirmation && pendingTaskConfirmKey !== impact.confirmationKey) {
        pendingTaskConfirmKey = impact.confirmationKey;
        renderConfirmPanel(doc, taskConfirmPanel, impact.summary, [
          {
            label: 'Cancel',
            className: 'btn btn-quiet',
            onClick: () => {
              pendingTaskConfirmKey = null;
              clearConfirmPanel(taskConfirmPanel);
            },
          },
          {
            label: 'Confirm & save',
            className: 'btn btn-danger-outline',
            onClick: () => {
              submitTaskPayload(editId, payload, impact.confirmationKey);
            },
          },
        ]);
        return;
      }
    }

    submitTaskPayload(editId, payload, pendingTaskConfirmKey);
  });

  reserveCreateSlotBtn.addEventListener('click', () => {
    const taskId = doc.getElementById('reserve-task-id').value;
    const { state, effectiveNow } = getStateSnapshot();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    pendingReturnReserveTaskId = task.id;
    forceCloseDialog('reserve-dialog');
    const duration = Math.max(15, task.remainingMinutes);
    let suggestedStart = effectiveNow + 30;
    if (suggestedStart + duration > task.due) {
      suggestedStart = Math.max(effectiveNow + 1, task.due - duration);
    }
    const suggestedEnd = suggestedStart + duration;
    api.openAvailability(doc.getElementById('btn-add-availability'), {
      start: suggestedStart,
      end: suggestedEnd,
      label: `${task.name} block`,
    });
  });

  reserveForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(reserveError);

    const taskId = doc.getElementById('reserve-task-id').value;
    const slotId = doc.getElementById('reserve-slot-select').value;
    if (!slotId) {
      showError(reserveError, 'Add an uninterrupted active slot before reserving.');
      return;
    }

    const res = handlers.onSubmitReserve(taskId, slotId);
    if (!res.ok) {
      showError(reserveError, res.message);
      return;
    }
    forceCloseDialog('reserve-dialog');
  });

  const api = {
    hasDirtyDraft() {
      return Boolean(activeDialogId && activeDialogId !== 'reserve-dialog' && isDialogDirty(activeDialogId));
    },
    openAvailability(openerEl, prefill = null) {
      const { effectiveNow } = getStateSnapshot();
      clearError(availError);
      clearConfirmPanel(availConfirmPanel);
      pendingAvailConfirmKey = null;
      availEndDateTouched = false;
      doc.getElementById('availability-title').textContent = 'Add availability';
      doc.getElementById('avail-submit-btn').textContent = 'Add availability';
      doc.getElementById('availability-note').hidden = false;
      doc.getElementById('avail-edit-id').value = '';
      doc.getElementById('avail-label').value = prefill?.label ?? '';
      const startEpoch = prefill?.start ?? effectiveNow + 24 * 60;
      const endEpoch = prefill?.end ?? startEpoch + 30;
      availDateInput.value = formatWibDateInput(startEpoch);
      availStartInput.value = prefill?.start ? formatWibTime(startEpoch) : '13:00';
      availEndDateInput.value = formatWibDateInput(endEpoch);
      availEndInput.value = prefill?.end ? formatWibTime(endEpoch) : '13:30';
      availEndDateTouched = availDateInput.value !== availEndDateInput.value;
      availDeleteBtn.hidden = true;
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      updateAvailPreview();
      openDialog('availability-dialog', openerEl);
      doc.getElementById('avail-label').focus();
    },
    openEditSlot(slotId, openerEl) {
      const { state, mode } = getStateSnapshot();
      const slot = state.slots.find((s) => s.id === slotId);
      if (!slot) return;
      clearError(availError);
      clearConfirmPanel(availConfirmPanel);
      pendingAvailConfirmKey = null;
      availEndDateTouched = true;
      doc.getElementById('availability-title').textContent = `Edit ${formatSlotHeading(slot.label)}`;
      doc.getElementById('avail-submit-btn').textContent = 'Save slot';
      doc.getElementById('availability-note').hidden = true;
      doc.getElementById('avail-edit-id').value = slot.id;
      doc.getElementById('avail-label').value = slot.label;
      availDateInput.value = formatWibDateInput(slot.start);
      availStartInput.value = formatWibTime(slot.start);
      availEndDateInput.value = formatWibDateInput(slot.end);
      availEndInput.value = formatWibTime(slot.end);
      availDeleteBtn.hidden = mode !== 'personal';
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      updateAvailPreview();
      openDialog('availability-dialog', openerEl);
      doc.getElementById('avail-label').focus();
    },
    openAddTask(openerEl) {
      const { effectiveNow } = getStateSnapshot();
      clearError(taskError);
      clearConfirmPanel(taskConfirmPanel);
      pendingTaskConfirmKey = null;
      doc.getElementById('task-title').textContent = 'Add task';
      doc.getElementById('task-edit-id').value = '';
      doc.getElementById('task-reopen-mode').value = 'false';
      doc.getElementById('task-name').value = '';
      taskDueDateInput.value = formatWibDateInput(effectiveNow + 24 * 60);
      taskDueTimeInput.value = '17:00';
      taskRemainingInput.value = '30';
      doc.getElementById('task-priority').value = 'medium';
      taskTypeSelect.value = 'flexible';
      taskMinInput.value = '15';
      taskDeleteBtn.hidden = true;
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      syncMinimumVisibility();
      syncPresetStates();
      updateTaskPreview();
      openDialog('task-dialog', openerEl);
      doc.getElementById('task-name').focus();
    },
    openEditTask(taskId, openerEl, opts = {}) {
      const { state, mode } = getStateSnapshot();
      const task = state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const isReopen = Boolean(opts.reopen);
      clearError(taskError);
      clearConfirmPanel(taskConfirmPanel);
      pendingTaskConfirmKey = null;
      doc.getElementById('task-title').textContent = isReopen ? `Reopen ${task.name}` : 'Edit task';
      doc.getElementById('task-edit-id').value = task.id;
      doc.getElementById('task-reopen-mode').value = String(isReopen);
      doc.getElementById('task-name').value = task.name;
      taskDueDateInput.value = formatWibDateInput(task.due);
      taskDueTimeInput.value = formatWibTime(task.due);
      taskRemainingInput.value =
        opts.remainingMinutes !== undefined
          ? String(opts.remainingMinutes)
          : isReopen
            ? ''
            : String(task.remainingMinutes);
      doc.getElementById('task-priority').value = task.priority;
      taskTypeSelect.value = task.type;
      taskMinInput.value = task.minimumSession ? String(task.minimumSession) : '15';
      taskDeleteBtn.hidden = mode !== 'personal';
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      syncMinimumVisibility();
      syncPresetStates();
      updateTaskPreview();
      openDialog('task-dialog', openerEl);
      if (isReopen || opts.promptMinSession) {
        taskRemainingInput.focus();
      } else {
        doc.getElementById('task-name').focus();
      }
      if (opts.promptMinSession && task.type === 'flexible') {
        const nextRem = Number(opts.remainingMinutes);
        if (Number.isInteger(nextRem) && nextRem > 0 && nextRem < task.minimumSession) {
          renderConfirmPanel(
            doc,
            taskConfirmPanel,
            `Logging this progress leaves ${nextRem} min, which is below minimum session (${task.minimumSession} min). Choose how to continue.`,
            [
              {
                label: 'Cancel',
                className: 'btn btn-quiet',
                onClick: () => {
                  clearConfirmPanel(taskConfirmPanel);
                  forceCloseDialog('task-dialog');
                },
              },
              {
                label: `Set minimum to ${nextRem} min & save`,
                className: 'btn btn-primary',
                onClick: () => {
                  taskMinInput.value = String(nextRem);
                  submitTaskPayload(
                    task.id,
                    {
                      name: task.name,
                      due: task.due,
                      remainingMinutes: nextRem,
                      type: 'flexible',
                      minimumSession: nextRem,
                      priority: task.priority,
                    },
                    null
                  );
                },
              },
            ]
          );
        }
      }
    },
    openReserve(taskId, openerEl) {
      const { state, effectiveNow } = getStateSnapshot();
      const task = state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      clearError(reserveError);
      doc.getElementById('reserve-task-id').value = task.id;
      doc.getElementById('reserve-guidance').textContent =
        `${task.name}: ${formatSingleSessionMessage(task.remainingMinutes)}`;

      const selectWrap = doc.getElementById('reserve-select-wrap');
      const select = doc.getElementById('reserve-slot-select');
      select.replaceChildren();
      const eligible = state.slots
        .filter((slot) => {
          if (slot.status !== 'active' || slot.reservationId !== null) return false;
          if (slot.reservationNeedsReview === true && slot.reservedTaskId !== task.id) return false;
          if (state.sessions.some((s) => s.slotId === slot.id)) return false;
          const start = Math.max(slot.start, effectiveNow);
          const end = start + task.remainingMinutes;
          return end <= slot.end && end <= task.due;
        })
        .sort((a, b) => a.start - b.start);

      const submitBtn = doc.getElementById('reserve-submit-btn');
      if (eligible.length === 0) {
        selectWrap.hidden = true;
        select.disabled = true;
        submitBtn.disabled = true;
        reserveCreateSlotBtn.hidden = false;
        showError(reserveError, 'No eligible active slot fits this task uninterrupted.');
      } else {
        selectWrap.hidden = false;
        select.disabled = false;
        submitBtn.disabled = false;
        reserveCreateSlotBtn.hidden = true;
        for (const slot of eligible) {
          const opt = doc.createElement('option');
          opt.value = slot.id;
          opt.textContent = `${formatSlotHeading(slot.label)} · ${formatWibSlotDate(slot.start)} ${formatWibRange(slot.start, slot.end)} (${slot.end - slot.start} min)`;
          select.appendChild(opt);
        }
      }

      openDialog('reserve-dialog', openerEl);
      if (!selectWrap.hidden) {
        select.focus();
      } else {
        reserveCreateSlotBtn.focus();
      }
    },
  };

  return api;
}
