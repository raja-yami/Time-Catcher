import {
  formatDemoClockBanner,
  formatWibDayHeading,
  formatWibDayKey,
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

const SINGLE_LETTER_LABEL = /^[A-Z]$/;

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

export function formatSlotHeading(label) {
  const clean = String(label ?? '').trim();
  if (!clean) return 'Study block';
  if (SINGLE_LETTER_LABEL.test(clean)) return `Slot ${clean}`;
  return clean;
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
  const {
    diff = null,
    isProjected = false,
    isLeaving = false,
    sourceLabel = null,
  } = options;

  const classes = ['session-line'];
  if (isProjected) classes.push('is-projected');
  if (isLeaving) classes.push('is-leaving');

  const line = el(doc, 'div', classes.join(' '));
  const duration = session.end - session.start;
  line.style.setProperty('--dur', String(duration));

  const main = el(doc, 'div', 'session-main');
  main.appendChild(el(doc, 'span', 'session-task', getTaskName(state, session.taskId)));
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
  if (isLeaving) {
    tags.appendChild(makeChip(doc, 'Moving out', 'chip-preview'));
  }

  const change = findSessionDiff(diff, session);
  if (isProjected) {
    if (change && !isLeaving) {
      if (change.type === 'Extended') {
        tags.appendChild(
          makeChip(
            doc,
            `${DIFF_LABELS.IF_APPLIED} · ${formatExtendedLabel(change.deltaMinutes)}`,
            'chip-preview'
          )
        );
      } else if (change.type === 'Moved') {
        const fromText = sourceLabel ? `${DIFF_LABELS.MOVED} from ${sourceLabel}` : DIFF_LABELS.MOVED;
        tags.appendChild(
          makeChip(doc, `${DIFF_LABELS.IF_APPLIED} · ${fromText}`, 'chip-moved')
        );
      } else if (change.type === 'Added') {
        tags.appendChild(
          makeChip(doc, `${DIFF_LABELS.IF_APPLIED} · ${DIFF_LABELS.ADDED}`, 'chip-preview')
        );
      } else {
        tags.appendChild(makeChip(doc, DIFF_LABELS.IF_APPLIED, 'chip-preview'));
      }
    } else {
      tags.appendChild(makeChip(doc, DIFF_LABELS.IF_APPLIED, 'chip-preview'));
    }
  } else if (change && !isLeaving) {
    if (change.type === 'Extended') {
      tags.appendChild(makeChip(doc, formatExtendedLabel(change.deltaMinutes), 'chip-extended'));
    } else if (change.type === 'Moved') {
      const fromText = sourceLabel ? `${DIFF_LABELS.MOVED} from ${sourceLabel}` : DIFF_LABELS.MOVED;
      tags.appendChild(makeChip(doc, fromText, 'chip-moved'));
    } else if (change.type === 'Added') {
      tags.appendChild(makeChip(doc, DIFF_LABELS.ADDED, 'chip-added'));
    }
  }

  if (session.allocationType === 'manual') {
    tags.appendChild(makeChip(doc, 'Locked', 'chip-neutral'));
  }

  if (tags.childNodes.length > 0) {
    line.appendChild(tags);
  }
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

export function focusSlotAction(doc, slotId) {
  const selectorId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(slotId)
    : slotId;
  const row = doc.querySelector(`#slots-list [data-slot-id="${selectorId}"]`);
  const btn = row?.querySelector('[data-slot-action]');
  if (btn && typeof btn.focus === 'function') btn.focus();
}

export function focusRestoreSlot(doc, slotId) {
  focusSlotAction(doc, slotId);
}

export function focusTaskAction(doc, taskId, action) {
  const selectorId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(taskId)
    : taskId;
  const target =
    doc.querySelector(`#tasks-list [data-task-id="${selectorId}"] [data-task-action="${action}"]`) ??
    doc.querySelector('#tasks-list .completed-summary') ??
    doc.getElementById('btn-add-task');
  if (target && typeof target.focus === 'function') target.focus();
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
    storageAvailable = true,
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
  const rawClockText =
    mode === 'demo'
      ? formatDemoClockBanner(effectiveNow)
      : `My schedule · ${formatWibShortDate(effectiveNow)} · ${formatWibTimeWithZone(effectiveNow)}`;
  clockBanner.textContent = rawClockText.replace(' WIB', '\u00A0WIB');

  const validation = validateSchedule(state, effectiveNow);
  const totalShortfall = Object.values(validation.shortfalls).reduce(
    (sum, val) => sum + Math.max(0, val),
    0
  );
  const shortfallStrip = doc.getElementById('shortfall-strip');
  const atRiskTasks = state.tasks.filter((t) => (validation.shortfalls[t.id] ?? 0) > 0);

  if (state.tasks.length === 0) {
    shortfallStrip.textContent = 'No tasks scheduled yet.';
    shortfallStrip.className = 'clock-meta';
  } else if (totalShortfall > 0) {
    const atRisk = atRiskTasks.map((t) => `${t.name}: ${validation.shortfalls[t.id]} min needed`);
    shortfallStrip.textContent = atRisk.join(' · ');
    shortfallStrip.className = 'clock-meta is-risk';
  } else {
    shortfallStrip.textContent = MESSAGES.ALL_FIT;
    shortfallStrip.className = 'clock-meta is-ok';
  }

  const btnUndo = doc.getElementById('btn-undo');
  btnUndo.disabled = !undoAvailable;

  const btnAddTask = doc.getElementById('btn-add-task');
  const btnAddAvailability = doc.getElementById('btn-add-availability');
  if (options.length > 0) {
    if (btnAddTask) btnAddTask.className = 'btn btn-secondary';
    if (btnAddAvailability) btnAddAvailability.className = 'btn btn-secondary';
  } else if (state.tasks.length === 0 || totalShortfall === 0) {
    if (btnAddTask) btnAddTask.className = 'btn btn-primary';
    if (btnAddAvailability) btnAddAvailability.className = 'btn btn-secondary';
  } else {
    if (btnAddTask) btnAddTask.className = 'btn btn-secondary';
    if (btnAddAvailability) btnAddAvailability.className = 'btn btn-primary';
  }

  const btnReset = doc.getElementById('btn-reset-demo');
  btnReset.hidden = mode !== 'demo';

  const personalNoticeText = storageAvailable
    ? MESSAGES.PERSONAL_SCHEDULE_LIFETIME
    : MESSAGES.PERSONAL_STORAGE_FALLBACK;

  for (const note of doc.querySelectorAll('[data-personal-schedule-note]')) {
    note.hidden = mode !== 'personal';
    const dialog = note.closest('dialog');
    if (note.hidden) {
      dialog?.removeAttribute('aria-describedby');
    } else {
      note.textContent = personalNoticeText;
      dialog?.setAttribute('aria-describedby', note.id);
    }
  }

  renderScheduleFeedback(doc, feedback);

  const previewIndicator = doc.getElementById('preview-indicator');
  previewIndicator.hidden = !preview;

  const recoveryPanel = doc.getElementById('recovery-panel');
  const showMobileBar = totalShortfall > 0 && options.length > 0;
  if (recoveryPanel) {
    recoveryPanel.classList.toggle('is-sticky', showMobileBar);
  }

  const mobileBar = doc.getElementById('mobile-recovery-bar');
  const mobileText = doc.getElementById('mobile-recovery-text');
  const workspace = doc.getElementById('main-content');
  if (mobileBar && mobileText) {
    mobileBar.hidden = !showMobileBar;
    workspace?.classList.toggle('has-mobile-bar', showMobileBar);
    if (showMobileBar) {
      const topTask = atRiskTasks[0];
      const topShort = topTask ? validation.shortfalls[topTask.id] : totalShortfall;
      const moveLabel = options.length === 1 ? '1 swap' : `${options.length} swaps`;
      mobileText.textContent = `${topTask ? topTask.name : 'Schedule'}: ${topShort} min short · ${moveLabel}`;
    } else {
      mobileText.textContent = '';
    }
  }

  renderSlots(doc, mode, state, preview, effectiveNow, handlers);
  renderRecovery(doc, state, preview, options, totalShortfall, handlers);
  renderTasks(doc, mode, state, preview, validation, options, effectiveNow, handlers);
}

function renderSlots(doc, mode, state, preview, effectiveNow, handlers) {
  const container = doc.getElementById('slots-list');
  container.replaceChildren();

  const sortedSlots = [...state.slots].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.label.localeCompare(b.label)
  );

  if (sortedSlots.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', 'No study slots added yet.'));
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Use Add availability above to enter free study time.')
    );
    container.appendChild(empty);
    return;
  }

  const allCancelled = sortedSlots.every((s) => s.status === 'cancelled');
  const activeGaps = computeFreeGaps(state, effectiveNow);
  let lastDayKey = null;

  for (const slot of sortedSlots) {
    const dayKey = formatWibDayKey(slot.start);
    if (dayKey !== lastDayKey) {
      lastDayKey = dayKey;
      const heading = el(
        doc,
        'h3',
        'day-group-heading',
        formatWibDayHeading(slot.start, {
          referenceNow: effectiveNow,
          isPersonal: mode === 'personal',
        })
      );
      container.appendChild(heading);
    }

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
    const slotHeading = formatSlotHeading(slot.label);
    headingLine.appendChild(el(doc, 'span', 'slot-code', slotHeading));

    if (slot.status === 'cancelled') {
      headingLine.appendChild(makeChip(doc, DIFF_LABELS.CANCELLED, 'chip-cancelled'));
    } else if (slot.reservationId !== null) {
      headingLine.appendChild(makeChip(doc, 'Locked', 'chip-neutral'));
    }
    const donorSession = preview
      ? state.sessions.find((s) => s.id === preview.donorSessionId)
      : null;
    const donorPreviewName = donorSession ? getTaskName(state, donorSession.taskId) : 'Session';
    if (isSource) {
      headingLine.appendChild(
        makeChip(doc, `Preview: ${donorPreviewName} moves out`, 'chip-preview')
      );
    }
    if (isTarget) {
      headingLine.appendChild(
        makeChip(doc, `Preview: ${donorPreviewName} moves here`, 'chip-preview')
      );
    }

    identity.appendChild(headingLine);
    identity.appendChild(
      el(
        doc,
        'span',
        'slot-when',
        `${formatWibRange(slot.start, slot.end)} (${slot.end - slot.start} min)`
      )
    );
    top.appendChild(identity);

    const rowActions = el(doc, 'div', 'slot-actions');

    const editBtn = el(doc, 'button', 'btn btn-text-quiet', ACTION_LABELS.EDIT_SLOT);
    editBtn.type = 'button';
    editBtn.setAttribute('aria-label', `${ACTION_LABELS.EDIT_SLOT} ${slotHeading}`);
    editBtn.addEventListener('click', (e) => handlers.onOpenEditSlot(slot.id, e.currentTarget));
    rowActions.appendChild(editBtn);

    const actionBtn = el(
      doc,
      'button',
      slot.status === 'active' ? 'btn btn-cancel-slot' : 'btn btn-secondary',
      slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT
    );
    actionBtn.type = 'button';
    actionBtn.dataset.slotAction = slot.status === 'active' ? 'cancel' : 'restore';
    actionBtn.setAttribute(
      'aria-label',
      `${slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT} ${slot.label}`
    );
    actionBtn.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    });
    if (slot.status === 'active') {
      actionBtn.addEventListener('click', (event) =>
        handlers.onCancelSlot(slot.id, event.detail === 0)
      );
    } else {
      actionBtn.addEventListener('click', (event) =>
        handlers.onRestoreSlot(slot.id, event.detail === 0)
      );
    }
    rowActions.appendChild(actionBtn);
    top.appendChild(rowActions);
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
        const isLeavingDonor = Boolean(preview && preview.donorSessionId === session.id);
        sessionsWrap.appendChild(
          renderSessionLine(doc, state, session, {
            diff: state.lastDiff,
            isProjected: false,
            isLeaving: isLeavingDonor,
          })
        );
      }

      const projectedInSlot =
        preview && (isSource || isTarget)
          ? preview.projectedState.sessions
              .filter((s) => s.slotId === slot.id)
              .sort((a, b) => a.start - b.start)
          : [];

      const slotGaps = activeGaps.filter((g) => g.slotId === slot.id);
      for (const gap of slotGaps) {
        const segments =
          preview && isTarget
            ? projectedInSlot.reduce(
                (acc, ps) =>
                  acc.flatMap((seg) => {
                    if (ps.end <= seg.start || ps.start >= seg.end) return [seg];
                    const parts = [];
                    if (ps.start > seg.start) parts.push({ start: seg.start, end: ps.start });
                    if (ps.end < seg.end) parts.push({ start: ps.end, end: seg.end });
                    return parts;
                  }),
                [{ start: gap.start, end: gap.end }]
              )
            : [{ start: gap.start, end: gap.end }];

        for (const seg of segments) {
          const freeLine = el(doc, 'div', 'session-line is-free');
          freeLine.style.setProperty('--dur', String(seg.end - seg.start));
          freeLine.appendChild(
            el(
              doc,
              'span',
              'session-time',
              `Free · ${formatWibRange(seg.start, seg.end)} (${seg.end - seg.start} min)`
            )
          );
          sessionsWrap.appendChild(freeLine);
        }
      }

      if (slotSessions.length === 0 && slotGaps.length === 0) {
        const endedLine = el(doc, 'div', 'session-line is-free');
        endedLine.appendChild(el(doc, 'span', 'session-time', MESSAGES.SLOT_ENDED));
        sessionsWrap.appendChild(endedLine);
      }

      if (preview && (isSource || isTarget)) {
        for (const pSession of projectedInSlot) {
          sessionsWrap.appendChild(
            renderSessionLine(doc, state, pSession, {
              diff: preview.diff,
              isProjected: true,
              sourceLabel: isTarget ? formatSlotHeading(getSlotLabel(state, preview.fromSlotId)) : null,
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
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Recovery options appear here if a cancelled slot leaves a task short.')
    );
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
      `${formatWibSlotDate(option.donorDue)}, ${formatWibTime(option.donorDue)}\u00A0WIB`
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

function buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, handlers) {
  const scheduled = validation.scheduledByTask[task.id] ?? 0;
  const shortfall = validation.shortfalls[task.id] ?? 0;
  const taskOptions = options.filter((o) => o.targetTaskId === task.id);

  const row = el(doc, 'article', 'task-row');
  row.dataset.taskId = task.id;

  const top = el(doc, 'div', 'task-row-top');
  const info = el(doc, 'div', 'task-info');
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
      `${typeLabel} · ${formatPriorityLabel(task.priority)} · Due ${formatWibSlotDate(task.due)}, ${formatWibTime(task.due)}\u00A0WIB`
    )
  );
  top.appendChild(info);

  const topActions = el(doc, 'div', 'task-top-actions');
  if (shortfall > 0) {
    topActions.appendChild(makeChip(doc, `${shortfall} min short`, 'chip-risk'));
  } else {
    topActions.appendChild(el(doc, 'span', 'task-status-ok', 'On track'));
  }

  const editBtn = el(doc, 'button', 'btn btn-text-quiet', ACTION_LABELS.EDIT_TASK);
  editBtn.type = 'button';
  editBtn.setAttribute('aria-label', `${ACTION_LABELS.EDIT_TASK} ${task.name}`);
  editBtn.addEventListener('click', (e) => handlers.onOpenEditTask(task.id, e.currentTarget));
  topActions.appendChild(editBtn);

  top.appendChild(topActions);
  row.appendChild(top);

  const numbers = el(doc, 'div', 'task-numbers');
  numbers.appendChild(
    el(doc, 'span', '', `${scheduled} min scheduled · ${task.remainingMinutes} min remaining`)
  );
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

  if (shortfall > 0) {
    const explanationText =
      task.type === 'single'
        ? formatSingleSessionMessage(task.remainingMinutes)
        : explainTaskShortfall({
            task,
            state,
            referenceNow: effectiveNow,
            shortfall,
            taskOptions,
          });
    row.appendChild(el(doc, 'p', 'task-explanation is-risk', explanationText));
  }

  const actions = el(doc, 'div', 'task-actions');

  if (mode === 'personal' && task.remainingMinutes > 0) {
    const minusBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.LOG_15M);
    minusBtn.type = 'button';
    minusBtn.dataset.taskAction = 'log-15';
    minusBtn.title = 'Log 15 minutes completed';
    minusBtn.setAttribute('aria-label', `Log 15 minutes completed for ${task.name}`);
    minusBtn.addEventListener('click', () => handlers.onQuickReduceTask(task.id, 15));
    actions.appendChild(minusBtn);

    const doneBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.MARK_DONE);
    doneBtn.type = 'button';
    doneBtn.dataset.taskAction = 'mark-done';
    doneBtn.setAttribute('aria-label', `Mark ${task.name} done`);
    doneBtn.addEventListener('click', () => handlers.onMarkTaskDone(task.id));
    actions.appendChild(doneBtn);
  }

  if (task.type === 'single' && shortfall > 0) {
    const reserveBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.RESERVE_SLOT);
    reserveBtn.type = 'button';
    reserveBtn.setAttribute('aria-label', `${ACTION_LABELS.RESERVE_SLOT} for ${task.name}`);
    reserveBtn.addEventListener('click', (e) =>
      handlers.onOpenReserve(task.id, e.currentTarget)
    );
    actions.appendChild(reserveBtn);
  }

  if (actions.childNodes.length > 0) {
    row.appendChild(actions);
  }
  return row;
}

function renderTasks(doc, mode, state, preview, validation, options, effectiveNow, handlers) {
  const container = doc.getElementById('tasks-list');
  container.replaceChildren();

  if (state.tasks.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', MESSAGES.NO_TASKS));
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Use Add task above to enter an assignment and its deadline.')
    );
    container.appendChild(empty);
    return;
  }

  const orderedTasks = [...state.tasks].sort((a, b) => a.order - b.order);
  const activeTasks =
    mode === 'personal'
      ? orderedTasks.filter((t) => t.remainingMinutes > 0)
      : orderedTasks;
  const completedTasks =
    mode === 'personal'
      ? orderedTasks.filter((t) => t.remainingMinutes <= 0)
      : [];

  for (const task of activeTasks) {
    container.appendChild(
      buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, handlers)
    );
  }

  if (completedTasks.length > 0) {
    const group = el(doc, 'details', 'completed-group');
    group.appendChild(el(doc, 'summary', 'completed-summary', `Completed (${completedTasks.length})`));
    const body = el(doc, 'div', 'completed-list');
    for (const task of completedTasks) {
      body.appendChild(
        buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, handlers)
      );
    }
    group.appendChild(body);
    container.appendChild(group);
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
        showsShortfall: true,
      };
    }
  }

  const affected = Object.values(diff.byTask).find((entry) => entry.lostMinutes > 0);
  if (!affected) {
    return { text: 'Slot cancelled.', tone: 'neutral', showsShortfall: false };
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
