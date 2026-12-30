import {
  formatWibRange,
  formatWibSlotDate,
  formatWibTime,
  wibToEpochMin,
  WIB_TIME_ZONE,
} from '../engine/time.js';
import { formatSingleSessionMessage, MESSAGES } from './messages.en.js';

const INTEGER_PATTERN = /^\d+$/;

export function parseWibDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const dateParts = String(dateStr).split('-').map(Number);
  const timeParts = String(timeStr).split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length < 2) return null;
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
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
  return wibToEpochMin(year, month, day, hour, minute);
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

function enrichOverlapMessage(res, state) {
  if (res.ok || res.code !== 'RESTORE_OVERLAP') return res.message;
  const conflictId = res.errors?.[0]?.conflictSlotId;
  if (!conflictId) return res.message;
  const slot = state.slots.find((s) => s.id === conflictId);
  if (!slot) return res.message;
  return `${res.message} (${slot.label}: ${formatWibRange(slot.start, slot.end)})`;
}

export function bindDialogs(doc, getStateSnapshot, handlers) {
  const openers = new Map();

  const availDeleteBtn = doc.getElementById('avail-delete-btn');
  const taskDeleteBtn = doc.getElementById('task-delete-btn');

  function resetDeleteArmed(btn, defaultLabel) {
    if (!btn) return;
    btn.dataset.armed = 'false';
    btn.textContent = defaultLabel;
    btn.classList.remove('is-armed');
  }

  function resetDialogArmedState(dialogId) {
    if (dialogId === 'availability-dialog') {
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
    } else if (dialogId === 'task-dialog') {
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
    }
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

  function openDialog(dialogId, openerEl) {
    const dialog = doc.getElementById(dialogId);
    if (!dialog) return;
    if (openerEl) openers.set(dialogId, openerEl);
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeDialog(dialogId, fallbackFocusId = null) {
    const dialog = doc.getElementById(dialogId);
    if (!dialog) return;
    const opener = openers.get(dialogId) ?? null;
    openers.delete(dialogId);
    resetDialogArmedState(dialogId);
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    focusTarget(opener, fallbackFocusId);
  }

  for (const dialog of doc.querySelectorAll('dialog.modal-dialog')) {
    dialog.addEventListener('close', () => {
      resetDialogArmedState(dialog.id);
      if (!openers.has(dialog.id)) return;
      const opener = openers.get(dialog.id);
      openers.delete(dialog.id);
      focusTarget(opener, null);
    });
  }

  for (const btn of doc.querySelectorAll('[data-close-dialog]')) {
    btn.addEventListener('click', () => {
      closeDialog(btn.dataset.closeDialog);
    });
  }

  const availForm = doc.getElementById('availability-form');
  const availError = doc.getElementById('availability-error');

  availDeleteBtn.addEventListener('click', () => {
    const editId = doc.getElementById('avail-edit-id').value.trim();
    if (!editId) return;
    if (availDeleteBtn.dataset.armed !== 'true') {
      availDeleteBtn.dataset.armed = 'true';
      availDeleteBtn.textContent = 'Confirm delete';
      availDeleteBtn.classList.add('is-armed');
      showError(availError, 'Permanent action: select Confirm delete again to remove this slot.');
      return;
    }
    const res = handlers.onDeleteSlot(editId);
    if (!res.ok) {
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      showError(availError, res.message);
      return;
    }
    availForm.reset();
    closeDialog('availability-dialog', 'btn-add-availability');
  });

  availForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(availError);

    const editId = doc.getElementById('avail-edit-id').value.trim();
    const label = doc.getElementById('avail-label').value.trim();
    const dateVal = doc.getElementById('avail-date').value;
    const startVal = doc.getElementById('avail-start').value;
    const endVal = doc.getElementById('avail-end').value;

    const start = parseWibDateTime(dateVal, startVal);
    const end = parseWibDateTime(dateVal, endVal);
    if (start === null || end === null) {
      showError(availError, MESSAGES.INVALID_TIME_RANGE);
      return;
    }

    const res = editId
      ? handlers.onSubmitEditSlot(editId, { label, start, end })
      : handlers.onSubmitAvailability({ label, start, end });
    if (!res.ok) {
      const { state } = getStateSnapshot();
      showError(availError, enrichOverlapMessage(res, state));
      return;
    }
    availForm.reset();
    closeDialog('availability-dialog');
  });

  const taskTypeSelect = doc.getElementById('task-type');
  const taskMinWrap = doc.getElementById('task-min-wrap');
  const taskRemainingInput = doc.getElementById('task-remaining');
  const presetButtons = [...doc.querySelectorAll('[data-duration-preset]')];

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
    });
  }
  taskRemainingInput.addEventListener('input', syncPresetStates);

  const syncMinimumVisibility = () => {
    taskMinWrap.hidden = taskTypeSelect.value !== 'flexible';
  };
  taskTypeSelect.addEventListener('change', syncMinimumVisibility);

  const taskForm = doc.getElementById('task-form');
  const taskError = doc.getElementById('task-error');

  taskDeleteBtn.addEventListener('click', () => {
    const editId = doc.getElementById('task-edit-id').value.trim();
    if (!editId) return;
    if (taskDeleteBtn.dataset.armed !== 'true') {
      taskDeleteBtn.dataset.armed = 'true';
      taskDeleteBtn.textContent = 'Confirm delete';
      taskDeleteBtn.classList.add('is-armed');
      showError(taskError, 'Permanent action: select Confirm delete again to remove this task.');
      return;
    }
    const res = handlers.onDeleteTask(editId);
    if (!res.ok) {
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      showError(taskError, res.message);
      return;
    }
    taskForm.reset();
    closeDialog('task-dialog', 'btn-add-task');
  });

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(taskError);

    const editId = doc.getElementById('task-edit-id').value.trim();
    const name = doc.getElementById('task-name').value.trim();
    const dueDate = doc.getElementById('task-due-date').value;
    const dueTime = doc.getElementById('task-due-time').value;
    const remainingRaw = taskRemainingInput.value;
    const type = taskTypeSelect.value;
    const minRaw = doc.getElementById('task-minimum').value;
    const priority = doc.getElementById('task-priority').value;

    if (!name) {
      showError(taskError, 'Task name cannot be empty.');
      return;
    }
    const due = parseWibDateTime(dueDate, dueTime);
    if (due === null) {
      showError(taskError, 'Deadline must be a valid date and 24-hour time.');
      return;
    }
    const remainingMinutes = parseStrictNonNegativeInt(remainingRaw);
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
    }

    const payload = {
      name,
      due,
      remainingMinutes,
      type,
      minimumSession,
      priority,
    };

    const res = editId
      ? handlers.onSubmitEditTask(editId, payload)
      : handlers.onSubmitAddTask(payload);

    if (!res.ok) {
      showError(taskError, res.message);
      return;
    }
    taskForm.reset();
    closeDialog('task-dialog');
  });

  const reserveForm = doc.getElementById('reserve-form');
  const reserveError = doc.getElementById('reserve-error');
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
    closeDialog('reserve-dialog');
  });

  return {
    openAvailability(openerEl) {
      const { effectiveNow } = getStateSnapshot();
      clearError(availError);
      doc.getElementById('availability-title').textContent = 'Add availability';
      doc.getElementById('avail-submit-btn').textContent = 'Add availability';
      doc.getElementById('availability-note').hidden = false;
      doc.getElementById('avail-edit-id').value = '';
      doc.getElementById('avail-label').value = '';
      doc.getElementById('avail-date').value = formatWibDateInput(effectiveNow + 24 * 60);
      doc.getElementById('avail-start').value = '13:00';
      doc.getElementById('avail-end').value = '13:30';
      availDeleteBtn.hidden = true;
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      openDialog('availability-dialog', openerEl);
      doc.getElementById('avail-label').focus();
    },
    openEditSlot(slotId, openerEl) {
      const { state, mode } = getStateSnapshot();
      const slot = state.slots.find((s) => s.id === slotId);
      if (!slot) return;
      clearError(availError);
      doc.getElementById('availability-title').textContent = 'Edit slot';
      doc.getElementById('avail-submit-btn').textContent = 'Save slot';
      doc.getElementById('availability-note').hidden = true;
      doc.getElementById('avail-edit-id').value = slot.id;
      doc.getElementById('avail-label').value = slot.label;
      doc.getElementById('avail-date').value = formatWibDateInput(slot.start);
      doc.getElementById('avail-start').value = formatWibTime(slot.start);
      doc.getElementById('avail-end').value = formatWibTime(slot.end);
      availDeleteBtn.hidden = mode !== 'personal';
      resetDeleteArmed(availDeleteBtn, 'Delete slot');
      openDialog('availability-dialog', openerEl);
      doc.getElementById('avail-label').focus();
    },
    openAddTask(openerEl) {
      const { effectiveNow } = getStateSnapshot();
      clearError(taskError);
      doc.getElementById('task-title').textContent = 'Add task';
      doc.getElementById('task-edit-id').value = '';
      doc.getElementById('task-name').value = '';
      doc.getElementById('task-due-date').value = formatWibDateInput(effectiveNow + 24 * 60);
      doc.getElementById('task-due-time').value = '17:00';
      taskRemainingInput.value = '30';
      doc.getElementById('task-priority').value = 'medium';
      doc.getElementById('task-type').value = 'flexible';
      doc.getElementById('task-minimum').value = '15';
      taskDeleteBtn.hidden = true;
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      syncMinimumVisibility();
      syncPresetStates();
      openDialog('task-dialog', openerEl);
      doc.getElementById('task-name').focus();
    },
    openEditTask(taskId, openerEl) {
      const { state, mode } = getStateSnapshot();
      const task = state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      clearError(taskError);
      doc.getElementById('task-title').textContent = 'Edit task';
      doc.getElementById('task-edit-id').value = task.id;
      doc.getElementById('task-name').value = task.name;
      doc.getElementById('task-due-date').value = formatWibDateInput(task.due);
      doc.getElementById('task-due-time').value = formatWibTime(task.due);
      taskRemainingInput.value = String(task.remainingMinutes);
      doc.getElementById('task-priority').value = task.priority;
      doc.getElementById('task-type').value = task.type;
      doc.getElementById('task-minimum').value = task.minimumSession ? String(task.minimumSession) : '15';
      taskDeleteBtn.hidden = mode !== 'personal';
      resetDeleteArmed(taskDeleteBtn, 'Delete task');
      syncMinimumVisibility();
      syncPresetStates();
      openDialog('task-dialog', openerEl);
      doc.getElementById('task-name').focus();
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
        showError(reserveError, 'No eligible active slot fits this task uninterrupted.');
      } else {
        selectWrap.hidden = false;
        select.disabled = false;
        submitBtn.disabled = false;
        for (const slot of eligible) {
          const opt = doc.createElement('option');
          opt.value = slot.id;
          opt.textContent = `${slot.label} · ${formatWibSlotDate(slot.start)} ${formatWibRange(slot.start, slot.end)} (${slot.end - slot.start} min)`;
          select.appendChild(opt);
        }
      }

      openDialog('reserve-dialog', openerEl);
      if (!selectWrap.hidden) {
        select.focus();
      } else {
        doc.querySelector('#reserve-dialog [data-close-dialog="reserve-dialog"]')?.focus();
      }
    },
  };
}
