import {
  formatDemoClockBanner,
  formatWibRange,
  formatWibShortDate,
  formatWibSlotDate,
  formatWibTime,
  formatWibTimeWithZone,
} from '../engine/time.js';
import { validateSchedule } from '../engine/validation.js';
import { computeFreeGaps } from '../engine/scheduling.js';
import {
  ACTION_LABELS,
  DIFF_LABELS,
  MESSAGES,
  explainTaskShortfall,
  formatCancelSummary,
  formatExtendedLabel,
  formatSingleSessionMessage,
} from './messages.en.js';

function el(doc, tag, className = '', text = null) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = text;
  return node;
}

function makeChip(doc, text, variant) {
  return el(doc, 'span', `state-chip ${variant}`, text);
}

function formatPriorityLabel(priority) {
  if (priority === 'high') return 'High';
  if (priority === 'medium') return 'Medium';
  return 'Low';
}

function getSlotLabel(state, slotId) {
  const slot = state.slots.find((s) => s.id === slotId);
  return slot ? slot.label : slotId;
}

function getTaskName(state, taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  return task ? task.name : taskId;
}

function findSessionDiff(diff, session) {
  if (!diff || !Array.isArray(diff.sessionChanges)) return null;
  return (
    diff.sessionChanges.find(
      (c) =>
        c.slotId === session.slotId &&
        c.taskId === session.taskId &&
        c.start === session.start &&
        c.end === session.end
    ) ?? null
  );
}

function renderSessionLine(doc, state, session, options = {}) {
  const { diff = null, isProjected = false, sourceLabel = null } = options;
  const line = el(doc, 'div', isProjected ? 'session-line is-projected' : 'session-line');

  const main = el(doc, 'div', 'session-main');
  main.appendChild(el(doc, 'span', 'session-task', getTaskName(state, session.taskId)));
  const duration = session.end - session.start;
  main.appendChild(
    el(
      doc,
      'span',
      'session-time',
      `${formatWibRange(session.start, session.end)} (${duration} min)`
    )
  );
  line.appendChild(main);

  const tags = el(doc, 'div', 'session-tags');
  if (isProjected) {
    tags.appendChild(makeChip(doc, DIFF_LABELS.IF_APPLIED, 'chip-preview'));
  }

  const change = findSessionDiff(diff, session);
  if (change) {
    if (change.type === 'Extended') {
      tags.appendChild(
        makeChip(doc, formatExtendedLabel(change.deltaMinutes), 'chip-extended')
      );
    } else if (change.type === 'Moved') {
      const fromText = sourceLabel ? `${DIFF_LABELS.MOVED} from ${sourceLabel}` : DIFF_LABELS.MOVED;
      tags.appendChild(makeChip(doc, fromText, 'chip-moved'));
    } else if (change.type === 'Added') {
      tags.appendChild(makeChip(doc, DIFF_LABELS.ADDED, 'chip-added'));
    }
  }

  if (session.allocationType === 'manual') {
    tags.appendChild(makeChip(doc, 'Manual lock', 'chip-neutral'));
  } else if (!change && !isProjected) {
    tags.appendChild(makeChip(doc, 'Automatic', 'chip-neutral'));
  }

  line.appendChild(tags);
  return line;
}

export function renderScheduleFeedback(doc, feedback) {
  const banner = doc.getElementById('feedback-banner');
  const message = doc.getElementById('feedback-message');
  banner.hidden = !feedback?.text;
  banner.className = feedback?.tone ? `feedback-banner tone-${feedback.tone}` : 'feedback-banner';
  message.setAttribute('role', feedback?.tone === 'risk' ? 'alert' : 'status');
  message.textContent = feedback?.text ?? '';

  const link = doc.getElementById('recovery-link');
  link.hidden = !doc.getElementById('shortfall-strip').classList.contains('is-risk');
  const destination = feedback?.showsShortfall ? banner : doc.getElementById('shortfall-summary');
  if (link.parentElement !== destination) destination.appendChild(link);
}

export function focusRestoreSlot(doc, slotId) {
  const row = doc.querySelector(`#slots-list [data-slot-id="${CSS.escape(slotId)}"].is-cancelled`);
  row?.querySelector('button').focus();
}

export function renderScheduleView(doc, context, handlers) {
  const {
    mode,
    state,
    preview,
    options,
    effectiveNow,
    undoAvailable,
    feedback,
    theme,
  } = context;

  const btnDemo = doc.getElementById('btn-mode-demo');
  const btnPersonal = doc.getElementById('btn-mode-personal');
  btnDemo.setAttribute('aria-pressed', String(mode === 'demo'));
  btnPersonal.setAttribute('aria-pressed', String(mode === 'personal'));

  const btnTheme = doc.getElementById('btn-theme-toggle');
  if (btnTheme) {
    const isDark = theme === 'dark';
    btnTheme.setAttribute('aria-pressed', String(isDark));
    btnTheme.textContent = isDark ? 'Light theme' : 'Dark theme';
    btnTheme.setAttribute(
      'aria-label',
      isDark ? 'Switch to light theme' : 'Switch to dark theme'
    );
  }

  const clockBanner = doc.getElementById('clock-banner');
  if (mode === 'demo') {
    clockBanner.textContent = formatDemoClockBanner(effectiveNow);
  } else {
    clockBanner.textContent = `My schedule · ${formatWibShortDate(effectiveNow)} · ${formatWibTimeWithZone(effectiveNow)}`;
  }

  const validation = validateSchedule(state, effectiveNow);
  const totalShortfall = Object.values(validation.shortfalls).reduce(
    (sum, val) => sum + Math.max(0, val),
    0
  );
  const shortfallStrip = doc.getElementById('shortfall-strip');
  if (state.tasks.length === 0) {
    shortfallStrip.textContent = MESSAGES.NO_TASKS;
    shortfallStrip.className = 'clock-meta';
  } else if (totalShortfall > 0) {
    const atRisk = state.tasks
      .filter((t) => (validation.shortfalls[t.id] ?? 0) > 0)
      .map((t) => `${t.name}: ${validation.shortfalls[t.id]} min needed`);
    shortfallStrip.textContent = atRisk.join(' · ');
    shortfallStrip.className = 'clock-meta is-risk';
  } else {
    shortfallStrip.textContent = MESSAGES.ALL_FIT;
    shortfallStrip.className = 'clock-meta is-ok';
  }

  const btnUndo = doc.getElementById('btn-undo');
  btnUndo.disabled = !undoAvailable;

  const btnReset = doc.getElementById('btn-reset-demo');
  btnReset.hidden = mode !== 'demo';

  for (const note of doc.querySelectorAll('[data-personal-schedule-note]')) {
    note.hidden = mode !== 'personal';
    const dialog = note.closest('dialog');
    if (note.hidden) {
      dialog?.removeAttribute('aria-describedby');
    } else {
      note.textContent = MESSAGES.PERSONAL_SCHEDULE_LIFETIME;
      dialog?.setAttribute('aria-describedby', note.id);
    }
  }

  renderScheduleFeedback(doc, feedback);

  const previewIndicator = doc.getElementById('preview-indicator');
  previewIndicator.hidden = !preview;

  renderSlots(doc, state, preview, effectiveNow, handlers);
  renderRecovery(doc, state, preview, options, totalShortfall, handlers);
  renderTasks(doc, state, preview, validation, options, effectiveNow, handlers);
}

function renderSlots(doc, state, preview, effectiveNow, handlers) {
  const container = doc.getElementById('slots-list');
  container.replaceChildren();

  const sortedSlots = [...state.slots].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.label.localeCompare(b.label)
  );

  if (sortedSlots.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', 'No study slots added yet.'));
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Add confirmed free time so tasks can be placed before their deadlines.')
    );
    const addBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.ADD_AVAILABILITY);
    addBtn.type = 'button';
    addBtn.addEventListener('click', (e) => handlers.onOpenAvailability(e.currentTarget));
    empty.appendChild(addBtn);
    container.appendChild(empty);
    return;
  }

  const allCancelled = sortedSlots.every((s) => s.status === 'cancelled');
  const activeGaps = computeFreeGaps(state, effectiveNow);

  for (const slot of sortedSlots) {
    const rowClasses = ['slot-row'];
    const isSource = preview && preview.fromSlotId === slot.id;
    const isTarget = preview && preview.toSlotId === slot.id;
    if (slot.status === 'cancelled') rowClasses.push('is-cancelled');
    if (isSource) rowClasses.push('is-preview-source');
    if (isTarget) rowClasses.push('is-preview-target');

    const row = el(doc, 'article', rowClasses.join(' '));
    row.dataset.slotId = slot.id;

    const top = el(doc, 'div', 'slot-top');
    const identity = el(doc, 'div', 'slot-identity');
    const headingLine = el(doc, 'div', 'slot-heading-line');
    headingLine.appendChild(el(doc, 'span', 'slot-code', `Slot ${slot.label}`));

    if (slot.status === 'cancelled') {
      headingLine.appendChild(makeChip(doc, DIFF_LABELS.CANCELLED, 'chip-cancelled'));
    } else if (slot.reservationId !== null) {
      headingLine.appendChild(makeChip(doc, 'Reserved', 'chip-neutral'));
    }
    if (isSource) {
      headingLine.appendChild(makeChip(doc, `${DIFF_LABELS.IF_APPLIED}: donor moved`, 'chip-preview'));
    }
    if (isTarget) {
      headingLine.appendChild(makeChip(doc, `${DIFF_LABELS.IF_APPLIED}: destination`, 'chip-preview'));
    }

    identity.appendChild(headingLine);
    identity.appendChild(
      el(
        doc,
        'span',
        'slot-when',
        `${formatWibSlotDate(slot.start)} · ${formatWibRange(slot.start, slot.end)} (${slot.end - slot.start} min)`
      )
    );
    top.appendChild(identity);

    const actionBtn = el(
      doc,
      'button',
      slot.status === 'active' ? 'btn btn-danger-outline' : 'btn btn-secondary',
      slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT
    );
    actionBtn.type = 'button';
    actionBtn.setAttribute(
      'aria-label',
      `${slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT} ${slot.label}`
    );
    actionBtn.addEventListener('keydown', (event) => {
      // Enter can keep dispatching after the focused button becomes Restore.
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    });
    if (slot.status === 'active') {
      actionBtn.addEventListener('click', (event) => handlers.onCancelSlot(slot.id, event.detail === 0));
    } else {
      actionBtn.addEventListener('click', () => handlers.onRestoreSlot(slot.id));
    }
    top.appendChild(actionBtn);
    row.appendChild(top);

    const sessionsWrap = el(doc, 'div', 'slot-sessions');
    if (slot.status === 'cancelled') {
      if (slot.reservationNeedsReview) {
        const review = el(
          doc,
          'p',
          'review-callout',
          `${DIFF_LABELS.REVIEW_REQUIRED}. Single-session reservations are never moved automatically.`
        );
        sessionsWrap.appendChild(review);
      } else {
        const note = el(doc, 'div', 'session-line is-free');
        note.appendChild(el(doc, 'span', 'session-time', 'Slot cancelled. Sessions removed from totals.'));
        sessionsWrap.appendChild(note);
      }
    } else {
      const slotSessions = state.sessions
        .filter((s) => s.slotId === slot.id)
        .sort((a, b) => a.start - b.start);

      for (const session of slotSessions) {
        sessionsWrap.appendChild(
          renderSessionLine(doc, state, session, {
            diff: state.lastDiff,
            isProjected: false,
          })
        );
      }

      const slotGaps = activeGaps.filter((g) => g.slotId === slot.id);
      for (const gap of slotGaps) {
        const freeLine = el(doc, 'div', 'session-line is-free');
        freeLine.appendChild(
          el(
            doc,
            'span',
            'session-time',
            `Free · ${formatWibRange(gap.start, gap.end)} (${gap.end - gap.start} min)`
          )
        );
        sessionsWrap.appendChild(freeLine);
      }

      if (slotSessions.length === 0 && slotGaps.length === 0) {
        const endedLine = el(doc, 'div', 'session-line is-free');
        endedLine.appendChild(el(doc, 'span', 'session-time', MESSAGES.SLOT_ENDED));
        sessionsWrap.appendChild(endedLine);
      }

      if (preview && (isSource || isTarget)) {
        const projectedInSlot = preview.projectedState.sessions
          .filter((s) => s.slotId === slot.id)
          .sort((a, b) => a.start - b.start);
        for (const pSession of projectedInSlot) {
          sessionsWrap.appendChild(
            renderSessionLine(doc, state, pSession, {
              diff: preview.diff,
              isProjected: true,
              sourceLabel: isTarget ? `Slot ${getSlotLabel(state, preview.fromSlotId)}` : null,
            })
          );
        }
      }
    }

    row.appendChild(sessionsWrap);
    container.appendChild(row);
  }

  if (allCancelled) {
    const notice = el(doc, 'div', 'empty-state');
    notice.appendChild(el(doc, 'p', '', 'All study slots are currently cancelled.'));
    notice.appendChild(
      el(doc, 'p', 'empty-detail', 'Restore a slot above or add new availability to reschedule work.')
    );
    container.appendChild(notice);
  }
}

function renderRecovery(doc, state, preview, options, totalShortfall, handlers) {
  const container = doc.getElementById('recovery-list');
  container.replaceChildren();

  if (state.tasks.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', MESSAGES.NO_TASKS));
    container.appendChild(empty);
    return;
  }

  if (totalShortfall <= 0) {
    const okBox = el(doc, 'div', 'empty-state');
    okBox.appendChild(el(doc, 'p', '', MESSAGES.ALL_FIT));
    okBox.appendChild(
      el(doc, 'p', 'empty-detail', 'Every task is scheduled before its deadline.')
    );
    container.appendChild(okBox);
    return;
  }

  if (options.length === 0) {
    const noneBox = el(doc, 'div', 'empty-state');
    noneBox.appendChild(el(doc, 'p', '', MESSAGES.NO_SAFE_MOVE));
    noneBox.appendChild(
      el(doc, 'p', 'empty-detail', 'No single automatic move improves shortfall without hurting another task.')
    );
    const addBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.ADD_AVAILABILITY);
    addBtn.type = 'button';
    addBtn.addEventListener('click', (e) => handlers.onOpenAvailability(e.currentTarget));
    noneBox.appendChild(addBtn);
    container.appendChild(noneBox);
    return;
  }

  for (const option of options) {
    const isActivePreview = Boolean(preview && preview.optionId === option.id);
    const card = el(
      doc,
      'article',
      isActivePreview ? 'recovery-card is-active-preview' : 'recovery-card'
    );
    card.dataset.optionId = option.id;

    card.appendChild(el(doc, 'h3', 'recovery-title', option.title));
    card.appendChild(el(doc, 'p', 'recovery-reason', option.reason));

    const donorName = getTaskName(state, option.donorTaskId);
    const targetName = getTaskName(state, option.targetTaskId);
    const fromLabel = getSlotLabel(state, option.fromSlotId);
    const toLabel = getSlotLabel(state, option.toSlotId);

    const facts = el(doc, 'dl', 'recovery-facts');
    const addFact = (label, value) => {
      const pair = el(doc, 'div');
      pair.appendChild(el(doc, 'dt', '', label));
      pair.appendChild(el(doc, 'dd', '', value));
      facts.appendChild(pair);
    };

    addFact(
      `${donorName} moves`,
      `${fromLabel} ${formatWibSlotDate(option.fromStart)} ${formatWibRange(option.fromStart, option.fromEnd)} → ${toLabel} ${formatWibSlotDate(option.toStart)} ${formatWibRange(option.toStart, option.toEnd)}`
    );
    addFact('Recovered for ' + targetName, `${option.recoveredMinutes} min`);
    addFact(
      `${donorName} deadline`,
      `${formatWibSlotDate(option.donorDue)}, ${formatWibTime(option.donorDue)} WIB`
    );
    addFact(
      `${DIFF_LABELS.IF_APPLIED} (${targetName})`,
      `${option.shortfallsAfter[option.targetTaskId]} min still needed`
    );
    card.appendChild(facts);

    const actions = el(doc, 'div', 'recovery-actions');
    const previewBtn = el(
      doc,
      'button',
      isActivePreview ? 'btn btn-quiet' : 'btn btn-secondary',
      isActivePreview ? 'Hide preview' : ACTION_LABELS.PREVIEW
    );
    previewBtn.type = 'button';
    previewBtn.setAttribute('aria-pressed', String(isActivePreview));
    previewBtn.addEventListener('click', () => {
      if (isActivePreview) {
        handlers.onClearPreview();
      } else {
        handlers.onPreviewOption(option);
      }
    });

    const applyBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.APPLY);
    applyBtn.type = 'button';
    applyBtn.addEventListener('click', () => handlers.onApplyOption(option));

    actions.appendChild(previewBtn);
    actions.appendChild(applyBtn);
    card.appendChild(actions);
    container.appendChild(card);
  }
}

function renderTasks(doc, state, preview, validation, options, effectiveNow, handlers) {
  const container = doc.getElementById('tasks-list');
  container.replaceChildren();

  if (state.tasks.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', MESSAGES.NO_TASKS));
    const addBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.ADD_TASK);
    addBtn.type = 'button';
    addBtn.addEventListener('click', (e) => handlers.onOpenAddTask(e.currentTarget));
    empty.appendChild(addBtn);
    container.appendChild(empty);
    return;
  }

  const orderedTasks = [...state.tasks].sort((a, b) => a.order - b.order);
  for (const task of orderedTasks) {
    const scheduled = validation.scheduledByTask[task.id] ?? 0;
    const shortfall = validation.shortfalls[task.id] ?? 0;
    const taskOptions = options.filter((o) => o.targetTaskId === task.id);

    const row = el(doc, 'article', 'task-row');
    row.dataset.taskId = task.id;

    const top = el(doc, 'div', 'task-row-top');
    const info = el(doc, 'div');
    info.appendChild(el(doc, 'h3', 'task-name', task.name));
    const typeLabel =
      task.type === 'flexible'
        ? `Flexible (min ${task.minimumSession} min)`
        : 'Single session';
    info.appendChild(
      el(
        doc,
        'p',
        'task-meta',
        `${typeLabel} · ${formatPriorityLabel(task.priority)} · Due ${formatWibSlotDate(task.due)}, ${formatWibTime(task.due)} WIB`
      )
    );
    top.appendChild(info);

    if (shortfall > 0) {
      top.appendChild(makeChip(doc, `${shortfall} min short`, 'chip-risk'));
    } else {
      top.appendChild(makeChip(doc, '0 min short', 'chip-ok'));
    }
    row.appendChild(top);

    const numbers = el(doc, 'div', 'task-numbers');
    numbers.appendChild(el(doc, 'span', '', `Remaining: ${task.remainingMinutes} min`));
    numbers.appendChild(el(doc, 'span', '', `Scheduled: ${scheduled} min`));
    if (preview && preview.shortfallsAfter[task.id] !== undefined) {
      numbers.appendChild(
        makeChip(
          doc,
          `${DIFF_LABELS.IF_APPLIED}: ${preview.shortfallsAfter[task.id]} min short`,
          'chip-preview'
        )
      );
    }
    row.appendChild(numbers);

    const explanationText =
      task.type === 'single' && shortfall > 0
        ? formatSingleSessionMessage(task.remainingMinutes)
        : explainTaskShortfall({
            task,
            state,
            referenceNow: effectiveNow,
            shortfall,
            taskOptions,
          });
    const explanation = el(
      doc,
      'p',
      shortfall > 0 ? 'task-explanation is-risk' : 'task-explanation',
      explanationText
    );
    row.appendChild(explanation);

    const actions = el(doc, 'div', 'task-actions');
    const editBtn = el(doc, 'button', 'btn btn-quiet', ACTION_LABELS.EDIT_TASK);
    editBtn.type = 'button';
    editBtn.setAttribute('aria-label', `${ACTION_LABELS.EDIT_TASK} ${task.name}`);
    editBtn.addEventListener('click', (e) => handlers.onOpenEditTask(task.id, e.currentTarget));
    actions.appendChild(editBtn);

    if (task.type === 'single' && shortfall > 0) {
      const reserveBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.RESERVE_SLOT);
      reserveBtn.type = 'button';
      reserveBtn.setAttribute('aria-label', `${ACTION_LABELS.RESERVE_SLOT} for ${task.name}`);
      reserveBtn.addEventListener('click', (e) =>
        handlers.onOpenReserve(task.id, e.currentTarget)
      );
      actions.appendChild(reserveBtn);
    }

    row.appendChild(actions);
    container.appendChild(row);
  }
}

export function buildCancelFeedback(state, cancelledSlotId) {
  const diff = state.lastDiff;
  if (!diff || !cancelledSlotId) return null;
  const cancelledSlot = state.slots.find((s) => s.id === cancelledSlotId);
  if (cancelledSlot && cancelledSlot.reservationNeedsReview) {
    const task = state.tasks.find((t) => t.id === cancelledSlot.reservedTaskId);
    if (task && task.type === 'single') {
      return {
        text: `${DIFF_LABELS.REVIEW_REQUIRED}. ${formatSingleSessionMessage(task.remainingMinutes)}`,
        tone: 'risk',
      };
    }
  }

  const affected = Object.values(diff.byTask).find((entry) => entry.lostMinutes > 0);
  if (!affected) {
    return { text: 'Slot cancelled.', tone: 'neutral' };
  }
  return {
    text: formatCancelSummary({
      lostMinutes: affected.lostMinutes,
      recoveredMinutes: affected.recoveredMinutes,
      shortfallMinutes: affected.shortfallMinutes,
    }),
    tone: affected.shortfallMinutes > 0 ? 'risk' : 'ok',
    showsShortfall: affected.shortfallMinutes > 0,
  };
}
