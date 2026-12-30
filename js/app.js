import { createAppStore, createModeState } from './state.js';
import { createDemoInitialState } from './demo.js';
import { getEffectiveReferenceNow } from './engine/time.js';
import { findRecoveryOptions } from './engine/recovery.js';
import {
  addAvailability,
  addTask,
  applyOption,
  cancelSlot,
  clearPreview,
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
import { buildCancelFeedback, focusRestoreSlot, renderScheduleFeedback, renderScheduleView } from './ui/schedule.js';

export function createTimeCatcherApp(rootDocument = document, options = {}) {
  const clock = typeof options.clock === 'function' ? options.clock : () => new Date();
  const store = createAppStore({
    demoState: createDemoInitialState(1),
    personalState: createModeState('personal', { version: 1 }),
    activeMode: 'demo',
  });

  let feedback = null;
  let theme = 'light';

  function getNow() {
    return getEffectiveReferenceNow(store.activeMode, clock());
  }

  function applyTheme(nextTheme) {
    theme = nextTheme === 'dark' ? 'dark' : 'light';
    rootDocument.documentElement.dataset.theme = theme;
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
    onOpenAddTask(opener) {
      dialogs.openAddTask(opener);
    },
    onOpenEditTask(taskId, opener) {
      dialogs.openEditTask(taskId, opener);
    },
    onOpenReserve(taskId, opener) {
      dialogs.openReserve(taskId, opener);
    },
    onCancelSlot(slotId, fromKeyboard) {
      const res = cancelSlot(store, slotId, getNow());
      if (!res.ok) {
        feedback = { text: res.message, tone: 'risk' };
        renderScheduleFeedback(rootDocument, feedback);
        return;
      }
      feedback = buildCancelFeedback(res.state, slotId);
      render();
      if (fromKeyboard) focusRestoreSlot(rootDocument, slotId);
    },
    onRestoreSlot(slotId) {
      const res = restoreSlot(store, slotId, getNow());
      if (res.ok) {
        feedback = { text: 'Slot restored and shortfalls updated.', tone: 'ok' };
      } else {
        feedback = { text: res.message, tone: 'risk' };
      }
      render();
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
    },
    onClearPreview() {
      clearPreview(store);
      feedback = null;
      render();
    },
    onApplyOption(option) {
      const res = applyOption(store, option, getNow());
      if (res.ok) {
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
        feedback = { text: 'Availability added and shortfalls updated.', tone: 'ok' };
        render();
      }
      return res;
    },
    onSubmitAddTask(payload) {
      const res = addTask(store, payload, getNow());
      if (res.ok) {
        feedback = { text: `Added task: ${res.task.name}.`, tone: 'ok' };
        render();
      }
      return res;
    },
    onSubmitEditTask(taskId, payload) {
      const res = editTask(store, taskId, payload, getNow());
      if (res.ok) {
        feedback = { text: `Updated task: ${payload.name}.`, tone: 'ok' };
        render();
      }
      return res;
    },
    onSubmitReserve(taskId, slotId) {
      const res = reserveSingleSession(store, taskId, slotId, getNow());
      if (res.ok) {
        feedback = { text: 'Manual slot reservation locked.', tone: 'ok' };
        render();
      }
      return res;
    },
  };

  dialogs = bindDialogs(rootDocument, getSnapshot, handlers);

  rootDocument.getElementById('recovery-link').addEventListener('click', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const heading = rootDocument.getElementById('recovery-heading');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  });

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

  applyTheme('light');
  render();

  return { store, render, getSnapshot };
}

if (typeof document !== 'undefined') {
  createTimeCatcherApp(document);
}
