import { createAppStore, createModeState } from './state.js';
import { createDemoInitialState } from './demo.js';
import {
  hasPersonalData,
  loadPersonalState,
  loadThemePreference,
  PERSONAL_STORAGE_KEY,
  savePersonalState,
  saveThemePreference,
} from './storage.js';
import { getEffectiveReferenceNow } from './engine/time.js';
import { findRecoveryOptions } from './engine/recovery.js';
import {
  addAvailability,
  addTask,
  applyOption,
  cancelSlot,
  clearPreview,
  deleteSlot,
  deleteTask,
  dismissReservationReview,
  editSlot,
  editTask,
  inspectEditSlotImpact,
  inspectEditTaskImpact,
  isUndoAvailable,
  normalizeModeState,
  previewOption,
  reserveSingleSession,
  resetDemo,
  restoreSlot,
  switchMode,
  undoLastApply,
} from './engine/transactions.js';
import { bindDialogs } from './ui/forms.js';
import {
  buildCancelFeedback,
  focusSlotAction,
  focusTaskAction,
  renderScheduleView,
} from './ui/schedule.js';

export function createTimeCatcherApp(rootDocument = document, options = {}) {
  const clock = typeof options.clock === 'function' ? options.clock : () => new Date();
  const storage = options.storage;
  const personalNowAtLoad = getEffectiveReferenceNow('personal', clock());
  const loaded = loadPersonalState(storage, personalNowAtLoad);

  const storageState = {
    status: loaded.status,
    available: loaded.available,
    autosaveBlocked: loaded.status === 'corrupt',
    lastKnownRaw: loaded.raw ?? null,
    corruptRaw: loaded.status === 'corrupt' ? loaded.raw : null,
    hasUnsavedEdits: false,
    message: null,
  };

  if (loaded.status === 'corrupt') {
    storageState.status = 'corrupt-blocked';
    storageState.message =
      'Saved personal data could not be verified and was preserved untouched. Autosave is paused. Download a raw backup or retry loading.';
  } else if (loaded.status === 'unavailable') {
    storageState.message =
      'Browser storage is blocked or unavailable. Changes stay in memory only and will be lost on reload.';
  }

  const initialPersonal = loaded.state ?? createModeState('personal', { version: 1 });
  const initialMode =
    loaded.status === 'loaded' && hasPersonalData(initialPersonal) ? 'personal' : 'demo';

  const store = createAppStore({
    demoState: createDemoInitialState(1),
    personalState: initialPersonal,
    activeMode: initialMode,
  });

  let feedback = null;
  let theme = loadThemePreference(storage);

  function persistIfPersonal() {
    if (store.activeMode !== 'personal') return;
    storageState.hasUnsavedEdits = true;
    if (storageState.autosaveBlocked) {
      return;
    }
    const saved = savePersonalState(store.modes.personal.state, storage, {
      expectedRaw: storageState.lastKnownRaw,
    });
    if (saved.ok) {
      storageState.status = 'saved';
      storageState.available = true;
      storageState.lastKnownRaw = saved.raw;
      storageState.hasUnsavedEdits = false;
      storageState.message = null;
    } else if (saved.code === 'CONFLICT') {
      storageState.status = 'conflict';
      storageState.autosaveBlocked = true;
      storageState.message =
        'My schedule changed in another tab. Autosave is paused to prevent overwriting newer data. Reload to view the saved schedule.';
    } else if (saved.code === 'QUOTA_EXCEEDED') {
      storageState.status = 'unsaved-error';
      storageState.available = false;
      storageState.message =
        'Not saved: browser storage is full. Keep this tab open, or clear space and select Retry save.';
    } else {
      storageState.status = 'unavailable';
      storageState.available = false;
      storageState.message =
        'Not saved: browser storage is unavailable. Changes stay in memory only and will be lost on reload.';
    }
  }

  function getNow() {
    return getEffectiveReferenceNow(store.activeMode, clock());
  }

  function applyTheme(nextTheme) {
    theme = nextTheme === 'dark' ? 'dark' : 'light';
    rootDocument.documentElement.dataset.theme = theme;
  }

  function jumpToRecovery(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const heading = rootDocument.getElementById('recovery-heading');
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    }
  }

  function getSnapshot() {
    const mode = store.activeMode;
    const entry = store.modes[mode];
    const effectiveNow = getNow();
    const normalized = normalizeModeState(store, mode, effectiveNow);
    return {
      mode,
      state: normalized,
      preview: entry.preview,
      options: findRecoveryOptions(normalized, effectiveNow),
      effectiveNow,
      undoAvailable: isUndoAvailable(store, mode),
      feedback,
      theme,
      storageAvailable: storageState.available,
      storageState: { ...storageState },
    };
  }

  function findFocusElement(focusKey) {
    if (!focusKey) return null;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(focusKey)
        : focusKey;
    return rootDocument.querySelector(`[data-focus-key="${escaped}"]`);
  }

  function restoreFocus(focusKey, fallbackHeadingId = null) {
    if (!focusKey && !fallbackHeadingId) return;
    const target = findFocusElement(focusKey);
    if (target && !target.disabled && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
      return;
    }
    if (fallbackHeadingId) {
      const heading = rootDocument.getElementById(fallbackHeadingId);
      if (heading && typeof heading.focus === 'function') {
        heading.focus({ preventScroll: true });
      }
    }
  }

  function render(renderOpts = {}) {
    const activeEl = rootDocument.activeElement;
    const prevKey =
      activeEl && activeEl !== rootDocument.body
        ? activeEl.getAttribute?.('data-focus-key') ?? null
        : null;
    const shouldRestore = Boolean(renderOpts.focusKey || renderOpts.fallbackHeadingId || prevKey);

    renderScheduleView(rootDocument, getSnapshot(), handlers);

    if (shouldRestore) {
      restoreFocus(renderOpts.focusKey ?? prevKey, renderOpts.fallbackHeadingId ?? null);
    }
  }

  function scrollSlotIntoViewIfNeeded(slotId) {
    if (!slotId) return;
    const selectorId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(slotId)
        : slotId;
    const sourceEl = rootDocument.querySelector(`#slots-list [data-slot-id="${selectorId}"]`);
    if (
      sourceEl &&
      typeof sourceEl.getBoundingClientRect === 'function' &&
      typeof sourceEl.scrollIntoView === 'function'
    ) {
      const rect = sourceEl.getBoundingClientRect();
      const viewHeight = rootDocument.defaultView?.innerHeight ?? 0;
      if (viewHeight > 0 && (rect.top < 0 || rect.bottom > viewHeight)) {
        const reduced = rootDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        sourceEl.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      }
    }
  }

  let dialogs = null;

  const handlers = {
    onOpenAvailability(opener) {
      dialogs.openAvailability(opener);
    },
    onOpenEditSlot(slotId, opener) {
      dialogs.openEditSlot(slotId, opener);
    },
    onOpenAddTask(opener) {
      dialogs.openAddTask(opener);
    },
    onOpenEditTask(taskId, opener, opts) {
      dialogs.openEditTask(taskId, opener, opts);
    },
    onOpenReserve(taskId, opener) {
      dialogs.openReserve(taskId, opener);
    },
    onInspectEditSlot(slotId, payload) {
      return inspectEditSlotImpact(store, slotId, payload, getNow());
    },
    onInspectEditTask(taskId, payload) {
      return inspectEditTaskImpact(store, taskId, payload, getNow());
    },
    onDownloadRawBackup() {
      if (storageState.corruptRaw === null) return;
      const win = rootDocument.defaultView;
      if (!win || typeof Blob === 'undefined' || !win.URL?.createObjectURL) return;
      const blob = new Blob([storageState.corruptRaw], { type: 'application/json' });
      const url = win.URL.createObjectURL(blob);
      const a = rootDocument.createElement('a');
      a.href = url;
      a.download = 'time-catcher-personal-backup.json';
      rootDocument.body.appendChild(a);
      a.click();
      a.remove();
      win.URL.revokeObjectURL(url);
    },
    onRetryLoadStorage() {
      const retried = loadPersonalState(storage, getEffectiveReferenceNow('personal', clock()));
      if (retried.status === 'loaded') {
        store.modes.personal.state = retried.state;
        store.modes.personal.preview = null;
        store.modes.personal.undoBackup = null;
        storageState.status = 'saved';
        storageState.available = true;
        storageState.autosaveBlocked = false;
        storageState.lastKnownRaw = retried.raw;
        storageState.corruptRaw = null;
        storageState.hasUnsavedEdits = false;
        storageState.message = null;
        feedback = { text: 'Saved personal schedule loaded.', tone: 'ok' };
      } else if (retried.status === 'empty') {
        storageState.status = 'empty';
        storageState.available = true;
        storageState.autosaveBlocked = false;
        storageState.lastKnownRaw = null;
        storageState.corruptRaw = null;
        storageState.message = null;
        feedback = { text: 'No saved personal schedule found.', tone: 'neutral' };
      } else {
        storageState.message =
          'Saved personal data is still unreadable and was preserved untouched. Autosave remains paused.';
        feedback = { text: 'Retry failed: stored data is still unreadable.', tone: 'risk' };
      }
      render();
    },
    onRetrySaveStorage() {
      const saved = savePersonalState(store.modes.personal.state, storage, {
        expectedRaw: storageState.lastKnownRaw,
      });
      if (saved.ok) {
        storageState.status = 'saved';
        storageState.available = true;
        storageState.autosaveBlocked = false;
        storageState.lastKnownRaw = saved.raw;
        storageState.hasUnsavedEdits = false;
        storageState.message = null;
        feedback = { text: 'My schedule saved.', tone: 'ok' };
      } else if (saved.code === 'CONFLICT') {
        storageState.status = 'conflict';
        storageState.autosaveBlocked = true;
        storageState.message =
          'My schedule changed in another tab. Reload before saving to avoid overwriting newer data.';
        feedback = { text: saved.error, tone: 'risk' };
      } else if (saved.code === 'QUOTA_EXCEEDED') {
        storageState.status = 'unsaved-error';
        storageState.available = false;
        storageState.message =
          'Not saved: browser storage is full. Keep this tab open, or clear space and select Retry save.';
        feedback = { text: 'Storage is full. Changes remain in memory.', tone: 'risk' };
      } else {
        storageState.status = 'unavailable';
        storageState.available = false;
        storageState.message =
          'Not saved: browser storage is unavailable. Changes stay in memory only and will be lost on reload.';
        feedback = { text: 'Browser storage is still unavailable.', tone: 'risk' };
      }
      render();
    },
    onReloadFromStorage() {
      const win = rootDocument.defaultView;
      if (storageState.hasUnsavedEdits && typeof win?.confirm === 'function') {
        const proceed = win.confirm(
          'Reloading replaces unsaved changes in this tab with the latest saved schedule. Continue?'
        );
        if (!proceed) return;
      }
      const reloaded = loadPersonalState(storage, getEffectiveReferenceNow('personal', clock()));
      if (reloaded.status === 'loaded') {
        store.modes.personal.state = reloaded.state;
        store.modes.personal.preview = null;
        store.modes.personal.undoBackup = null;
        storageState.status = 'saved';
        storageState.available = true;
        storageState.autosaveBlocked = false;
        storageState.lastKnownRaw = reloaded.raw;
        storageState.hasUnsavedEdits = false;
        storageState.message = null;
        feedback = { text: 'Reloaded latest saved personal schedule.', tone: 'ok' };
      } else if (reloaded.status === 'empty') {
        store.modes.personal.state = createModeState('personal', { version: 1 });
        storageState.status = 'empty';
        storageState.autosaveBlocked = false;
        storageState.lastKnownRaw = null;
        storageState.hasUnsavedEdits = false;
        storageState.message = null;
        feedback = { text: 'Saved personal schedule is now empty.', tone: 'neutral' };
      } else {
        storageState.status = 'corrupt-blocked';
        storageState.autosaveBlocked = true;
        storageState.corruptRaw = reloaded.raw;
        storageState.message =
          'Saved personal data could not be verified and was preserved untouched. Autosave is paused.';
        feedback = { text: 'Could not reload corrupted data.', tone: 'risk' };
      }
      render();
    },
    onCancelSlot(slotId, fromKeyboard = false) {
      const res = cancelSlot(store, slotId, getNow());
      if (!res.ok) {
        feedback = { text: res.message, tone: 'risk' };
        render({ focusKey: `slot:cancel:${slotId}`, fallbackHeadingId: 'schedule-heading' });
        return;
      }
      persistIfPersonal();
      feedback = buildCancelFeedback(res.state, slotId);
      render({
        focusKey: `slot:restore:${slotId}`,
        fallbackHeadingId: 'schedule-heading',
      });
      if (fromKeyboard) focusSlotAction(rootDocument, slotId);
    },
    onRestoreSlot(slotId, fromKeyboard = false) {
      const res = restoreSlot(store, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Slot restored and shortfalls updated.', tone: 'ok' };
      } else {
        const conflictId = res.errors?.[0]?.conflictSlotId;
        const conflictSlot = conflictId
          ? store.modes[store.activeMode].state.slots.find((s) => s.id === conflictId)
          : null;
        const suffix = conflictSlot ? ` (${conflictSlot.label})` : '';
        feedback = { text: `${res.message}${suffix}`, tone: 'risk' };
      }
      render({
        focusKey: res.ok ? `slot:cancel:${slotId}` : `slot:restore:${slotId}`,
        fallbackHeadingId: 'schedule-heading',
      });
      if (fromKeyboard) focusSlotAction(rootDocument, slotId);
    },
    onDismissReview(slotId) {
      const res = dismissReservationReview(store, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Reservation review cleared.', tone: 'neutral' };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render({ fallbackHeadingId: 'schedule-heading' });
    },
    onPreviewOption(option) {
      const res = previewOption(store, option, getNow());
      if (res.ok) {
        feedback = {
          text: `Previewing: ${option.title} Active schedule is unchanged until you select Apply.`,
          tone: 'preview',
        };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render({
        focusKey: res.ok ? `option:preview:${option.id}` : null,
        fallbackHeadingId: 'recovery-heading',
      });
      if (res.ok && option?.fromSlotId) {
        scrollSlotIntoViewIfNeeded(option.fromSlotId);
      }
    },
    onClearPreview(optionId = null) {
      const activeOptionId = optionId ?? store.modes[store.activeMode].preview?.optionId ?? null;
      clearPreview(store);
      feedback = null;
      render({
        focusKey: activeOptionId ? `option:preview:${activeOptionId}` : null,
        fallbackHeadingId: 'recovery-heading',
      });
    },
    onApplyOption(option) {
      const res = applyOption(store, option, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = {
          text: 'Schedule change applied. You can undo this change once.',
          tone: 'ok',
        };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render({
        focusKey: res.ok ? 'action:undo' : null,
        fallbackHeadingId: 'recovery-heading',
      });
    },
    onSubmitAvailability(payload) {
      const res = addAvailability(store, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Availability added and shortfalls updated.', tone: 'ok' };
        render({ fallbackHeadingId: 'schedule-heading' });
      }
      return res;
    },
    onSubmitEditSlot(slotId, payload, opts = {}) {
      const res = editSlot(store, slotId, payload, getNow(), opts);
      if (res.ok) {
        persistIfPersonal();
        if (res.releasedReservation) {
          feedback = {
            text: `Updated ${res.slot.label}. Reservation for ${res.releasedReservation.taskName} (${res.releasedReservation.minutes} min) was released and needs to be reserved again.`,
            tone: 'risk',
            showsShortfall: true,
          };
        } else {
          feedback = { text: `Updated slot: ${res.slot.label}.`, tone: 'ok' };
        }
        render({ fallbackHeadingId: 'schedule-heading' });
      }
      return res;
    },
    onDeleteSlot(slotId) {
      const res = deleteSlot(store, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Slot deleted. Tasks were kept.', tone: 'neutral' };
        render({ fallbackHeadingId: 'schedule-heading' });
      }
      return res;
    },
    onSubmitAddTask(payload) {
      const res = addTask(store, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Added task: ${res.task.name}.`, tone: 'ok' };
        render({ fallbackHeadingId: 'tasks-heading' });
      }
      return res;
    },
    onSubmitEditTask(taskId, payload, opts = {}) {
      const res = editTask(store, taskId, payload, getNow(), opts);
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Updated task: ${payload.name}.`, tone: 'ok' };
        render({ fallbackHeadingId: 'tasks-heading' });
      }
      return res;
    },
    onDeleteTask(taskId) {
      const res = deleteTask(store, taskId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Task deleted.', tone: 'neutral' };
        render({ fallbackHeadingId: 'tasks-heading' });
      }
      return res;
    },
    onQuickReduceTask(taskId, deltaMinutes, openerEl = null) {
      const task = store.modes[store.activeMode].state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const actualDelta = Math.min(deltaMinutes, task.remainingMinutes);
      const nextRemaining = Math.max(0, task.remainingMinutes - actualDelta);

      if (task.type === 'single') {
        const hasLock = store.modes[store.activeMode].state.sessions.some(
          (s) => s.taskId === taskId && s.allocationType === 'manual'
        );
        if (hasLock) {
          dialogs.openEditTask(taskId, openerEl, { remainingMinutes: nextRemaining });
          return;
        }
      }

      if (task.type === 'flexible' && nextRemaining > 0 && nextRemaining < task.minimumSession) {
        dialogs.openEditTask(taskId, openerEl, {
          remainingMinutes: nextRemaining,
          promptMinSession: true,
        });
        return;
      }

      const res = editTask(store, taskId, { remainingMinutes: nextRemaining }, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback =
          nextRemaining === 0
            ? { text: `Completed ${task.name}.`, tone: 'ok' }
            : {
                text: `Logged ${actualDelta}m on ${task.name} (${nextRemaining} min remaining).`,
                tone: 'ok',
              };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render({
        focusKey: nextRemaining === 0 ? `task:reopen:${taskId}` : `task:log-15:${taskId}`,
        fallbackHeadingId: 'tasks-heading',
      });
      if (res.ok) focusTaskAction(rootDocument, taskId, nextRemaining === 0 ? 'reopen' : 'log-15');
    },
    onMarkTaskDone(taskId) {
      const task = store.modes[store.activeMode].state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const impact = inspectEditTaskImpact(store, taskId, { remainingMinutes: 0 }, getNow());
      if (impact.ok && impact.requiresConfirmation) {
        dialogs.openEditTask(taskId, null, { remainingMinutes: 0 });
        return;
      }
      const res = editTask(store, taskId, { remainingMinutes: 0 }, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Completed ${task.name}.`, tone: 'ok' };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render({
        focusKey: `task:reopen:${taskId}`,
        fallbackHeadingId: 'tasks-heading',
      });
      if (res.ok) focusTaskAction(rootDocument, taskId, 'reopen');
    },
    onSubmitReserve(taskId, slotId) {
      const res = reserveSingleSession(store, taskId, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Manual slot reservation locked.', tone: 'ok' };
        render({ fallbackHeadingId: 'tasks-heading' });
      }
      return res;
    },
  };

  dialogs = bindDialogs(rootDocument, getSnapshot, handlers);

  rootDocument.getElementById('recovery-link')?.addEventListener('click', jumpToRecovery);
  rootDocument.getElementById('mobile-recovery-btn')?.addEventListener('click', jumpToRecovery);

  function safeSwitchMode(targetMode) {
    if (dialogs.hasDirtyDraft()) {
      const win = rootDocument.defaultView;
      if (typeof win?.confirm === 'function' && !win.confirm('Discard unsaved dialog changes and switch mode?')) {
        return;
      }
    }
    switchMode(store, targetMode);
    feedback = null;
    render({ focusKey: `mode:${targetMode}` });
  }

  rootDocument.getElementById('btn-mode-demo')?.addEventListener('click', () => {
    safeSwitchMode('demo');
  });

  rootDocument.getElementById('btn-mode-personal')?.addEventListener('click', () => {
    safeSwitchMode('personal');
  });

  const handleThemeToggle = () => {
    applyTheme(theme === 'light' ? 'dark' : 'light');
    saveThemePreference(theme, storage);
    render();
  };
  rootDocument.getElementById('btn-theme-toggle')?.addEventListener('click', handleThemeToggle);
  rootDocument.getElementById('btn-theme-toggle-desktop')?.addEventListener('click', handleThemeToggle);

  rootDocument.getElementById('btn-add-availability')?.addEventListener('click', (e) => {
    dialogs.openAvailability(e.currentTarget);
  });

  rootDocument.getElementById('btn-add-task')?.addEventListener('click', (e) => {
    dialogs.openAddTask(e.currentTarget);
  });

  rootDocument.getElementById('btn-undo')?.addEventListener('click', () => {
    const res = undoLastApply(store, getNow());
    if (res.ok) {
      persistIfPersonal();
      feedback = {
        text: 'Last applied change undone. Cancelled slots remain cancelled.',
        tone: 'neutral',
      };
    } else {
      feedback = { text: res.message, tone: 'risk' };
    }
    const firstOpt = res.options?.[0];
    render({
      focusKey: firstOpt ? `option:preview:${firstOpt.id}` : null,
      fallbackHeadingId: 'recovery-heading',
    });
  });

  const handleResetDemo = () => {
    resetDemo(store);
    feedback = { text: 'Demo reset to the initial schedule.', tone: 'neutral' };
    render({ fallbackHeadingId: 'schedule-heading' });
  };
  rootDocument.getElementById('btn-reset-demo')?.addEventListener('click', handleResetDemo);
  rootDocument.getElementById('btn-reset-demo-secondary')?.addEventListener('click', handleResetDemo);

  const win = rootDocument.defaultView;
  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('storage', (event) => {
      if (event.key !== PERSONAL_STORAGE_KEY) return;
      if (event.newValue !== storageState.lastKnownRaw) {
        storageState.status = 'conflict';
        storageState.autosaveBlocked = true;
        storageState.message =
          'My schedule changed in another tab. Autosave is paused to prevent overwriting newer data. Reload to view the saved schedule.';
        render();
      }
    });
    win.addEventListener('beforeunload', (event) => {
      if (dialogs.hasDirtyDraft() || (storageState.hasUnsavedEdits && storageState.status !== 'saved')) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  applyTheme(theme);
  render();

  return { store, render, getSnapshot };
}

if (typeof document !== 'undefined') {
  createTimeCatcherApp(document);
}
