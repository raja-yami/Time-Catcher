import { createAppStore, createModeState } from './state.js';
import { createDemoInitialState } from './demo.js';
import {
  hasPersonalData,
  loadPersonalState,
  loadThemePreference,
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
  editSlot,
  editTask,
  isUndoAvailable,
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
  const loaded = loadPersonalState(storage);
  let storageAvailable = loaded.available;

  const initialPersonal = loaded.state ?? createModeState('personal', { version: 1 });
  const initialMode = hasPersonalData(initialPersonal) ? 'personal' : 'demo';

  const store = createAppStore({
    demoState: createDemoInitialState(1),
    personalState: initialPersonal,
    activeMode: initialMode,
  });

  let feedback = null;
  let theme = loadThemePreference(storage);

  function persistIfPersonal() {
    if (store.activeMode !== 'personal') return;
    const saved = savePersonalState(store.modes.personal.state, storage);
    storageAvailable = saved.available;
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
    return {
      mode,
      state: entry.state,
      preview: entry.preview,
      options: findRecoveryOptions(entry.state, effectiveNow),
      effectiveNow,
      undoAvailable: isUndoAvailable(store, mode),
      feedback,
      theme,
      storageAvailable,
    };
  }

  function render() {
    renderScheduleView(rootDocument, getSnapshot(), handlers);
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
    onOpenEditTask(taskId, opener) {
      dialogs.openEditTask(taskId, opener);
    },
    onOpenReserve(taskId, opener) {
      dialogs.openReserve(taskId, opener);
    },
    onCancelSlot(slotId, fromKeyboard = false) {
      const res = cancelSlot(store, slotId, getNow());
      if (!res.ok) {
        feedback = { text: res.message, tone: 'risk' };
        render();
        return;
      }
      persistIfPersonal();
      feedback = buildCancelFeedback(res.state, slotId);
      render();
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
      render();
      if (fromKeyboard) focusSlotAction(rootDocument, slotId);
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
      render();
      if (res.ok && option?.fromSlotId) {
        const selectorId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(option.fromSlotId)
            : option.fromSlotId;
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
            sourceEl.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
          }
        }
      }
    },
    onClearPreview() {
      clearPreview(store);
      feedback = null;
      render();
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
      render();
    },
    onSubmitAvailability(payload) {
      const res = addAvailability(store, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Availability added and shortfalls updated.', tone: 'ok' };
        render();
      }
      return res;
    },
    onSubmitEditSlot(slotId, payload) {
      const res = editSlot(store, slotId, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Updated slot: ${res.slot.label}.`, tone: 'ok' };
        render();
      }
      return res;
    },
    onDeleteSlot(slotId) {
      const res = deleteSlot(store, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Slot deleted.', tone: 'neutral' };
        render();
      }
      return res;
    },
    onSubmitAddTask(payload) {
      const res = addTask(store, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Added task: ${res.task.name}.`, tone: 'ok' };
        render();
      }
      return res;
    },
    onSubmitEditTask(taskId, payload) {
      const res = editTask(store, taskId, payload, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Updated task: ${payload.name}.`, tone: 'ok' };
        render();
      }
      return res;
    },
    onDeleteTask(taskId) {
      const res = deleteTask(store, taskId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Task deleted.', tone: 'neutral' };
        render();
      }
      return res;
    },
    onQuickReduceTask(taskId, deltaMinutes) {
      const task = store.modes[store.activeMode].state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const nextRemaining = Math.max(0, task.remainingMinutes - deltaMinutes);
      const res = editTask(store, taskId, { remainingMinutes: nextRemaining }, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback =
          nextRemaining === 0
            ? { text: `Marked ${task.name} done.`, tone: 'ok' }
            : {
                text: `${task.name}: ${nextRemaining} min remaining. Use Edit task to adjust.`,
                tone: 'ok',
              };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render();
      if (res.ok) focusTaskAction(rootDocument, taskId, 'log-15');
    },
    onMarkTaskDone(taskId) {
      const task = store.modes[store.activeMode].state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const res = editTask(store, taskId, { remainingMinutes: 0 }, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: `Marked ${task.name} done.`, tone: 'ok' };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render();
      if (res.ok) focusTaskAction(rootDocument, taskId, 'mark-done');
    },
    onSubmitReserve(taskId, slotId) {
      const res = reserveSingleSession(store, taskId, slotId, getNow());
      if (res.ok) {
        persistIfPersonal();
        feedback = { text: 'Manual slot reservation locked.', tone: 'ok' };
        render();
      }
      return res;
    },
  };

  dialogs = bindDialogs(rootDocument, getSnapshot, handlers);

  rootDocument.getElementById('recovery-link').addEventListener('click', jumpToRecovery);
  rootDocument.getElementById('mobile-recovery-btn')?.addEventListener('click', jumpToRecovery);

  rootDocument.getElementById('btn-mode-demo').addEventListener('click', () => {
    switchMode(store, 'demo');
    feedback = null;
    render();
  });

  rootDocument.getElementById('btn-mode-personal').addEventListener('click', () => {
    switchMode(store, 'personal');
    feedback = null;
    render();
  });

  rootDocument.getElementById('btn-theme-toggle').addEventListener('click', () => {
    applyTheme(theme === 'light' ? 'dark' : 'light');
    saveThemePreference(theme, storage);
    render();
  });

  rootDocument.getElementById('btn-add-availability').addEventListener('click', (e) => {
    dialogs.openAvailability(e.currentTarget);
  });

  rootDocument.getElementById('btn-add-task').addEventListener('click', (e) => {
    dialogs.openAddTask(e.currentTarget);
  });

  rootDocument.getElementById('btn-undo').addEventListener('click', () => {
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
    render();
  });

  rootDocument.getElementById('btn-reset-demo').addEventListener('click', () => {
    resetDemo(store);
    feedback = { text: 'Demo reset to the initial schedule.', tone: 'neutral' };
    render();
  });

  applyTheme(theme);
  render();

  return { store, render, getSnapshot };
}

if (typeof document !== 'undefined') {
  createTimeCatcherApp(document);
}
