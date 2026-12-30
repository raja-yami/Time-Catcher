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
import {
  computeCapacitySummary,
  computeFreeGaps,
  getReservationReviewItems,
} from '../engine/scheduling.js';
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
    dayChangeText = null,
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
  if (dayChangeText) {
    main.appendChild(el(doc, 'span', 'day-change-note', dayChangeText));
  }
  line.appendChild(main);

  const tags = el(doc, 'div', 'session-tags');
  if (isLeaving) {
    tags.appendChild(makeChip(doc, `${DIFF_LABELS.IF_APPLIED} · Moving out`, 'chip-preview'));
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
  message.replaceChildren();

  if (feedback?.text) {
    if (Array.isArray(feedback.items) && feedback.items.length > 1) {
      message.appendChild(el(doc, 'div', '', feedback.text));
      const list = el(doc, 'ul', 'feedback-list');
      for (const item of feedback.items) {
        list.appendChild(el(doc, 'li', '', item));
      }
      message.appendChild(list);
    } else {
      message.appendChild(el(doc, 'span', '', feedback.text));
    }
    if (feedback.note) {
      message.appendChild(el(doc, 'p', 'feedback-note', feedback.note));
    }
  }

  const link = doc.getElementById('recovery-link');
  if (link) {
    link.hidden = !doc.getElementById('shortfall-strip').classList.contains('is-risk');
    const destination = feedback?.showsShortfall ? banner : doc.getElementById('shortfall-summary');
    if (destination && link.parentElement !== destination) destination.appendChild(link);
  }
}

export function focusSlotAction(doc, slotId) {
  const selectorId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(slotId)
    : slotId;
  const row = doc.querySelector(`#slots-list [data-slot-id="${selectorId}"]`);
  const btn = row?.querySelector('[data-slot-action]:not(:disabled)');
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

export function renderStorageAlert(doc, storageState, handlers) {
  const banner = doc.getElementById('storage-alert-banner');
  const message = doc.getElementById('storage-alert-message');
  const actions = doc.getElementById('storage-alert-actions');
  if (!banner || !message || !actions) return;

  actions.replaceChildren();
  if (!storageState || !storageState.message) {
    banner.hidden = true;
    message.textContent = '';
    return;
  }

  banner.hidden = false;
  message.textContent = storageState.message;

  if (storageState.status === 'corrupt-blocked') {
    const downloadBtn = el(doc, 'button', 'btn btn-secondary', 'Download raw backup');
    downloadBtn.type = 'button';
    downloadBtn.addEventListener('click', () => handlers.onDownloadRawBackup?.());
    actions.appendChild(downloadBtn);

    const retryLoadBtn = el(doc, 'button', 'btn btn-secondary', 'Retry load');
    retryLoadBtn.type = 'button';
    retryLoadBtn.addEventListener('click', () => handlers.onRetryLoadStorage?.());
    actions.appendChild(retryLoadBtn);
  } else if (storageState.status === 'conflict') {
    const reloadBtn = el(doc, 'button', 'btn btn-secondary', 'Reload saved schedule');
    reloadBtn.type = 'button';
    reloadBtn.addEventListener('click', () => handlers.onReloadFromStorage?.());
    actions.appendChild(reloadBtn);
  } else if (storageState.status === 'unsaved-error' || storageState.status === 'unavailable') {
    const retrySaveBtn = el(doc, 'button', 'btn btn-secondary', 'Retry save');
    retrySaveBtn.type = 'button';
    retrySaveBtn.addEventListener('click', () => handlers.onRetrySaveStorage?.());
    actions.appendChild(retrySaveBtn);
  }
}

function renderCapacityStrip(doc, state, preview, options, effectiveNow) {
  const strip = doc.getElementById('capacity-strip');
  if (!strip) return;
  strip.replaceChildren();

  const summary = computeCapacitySummary(state, effectiveNow, options.length);
  const addMetric = (label, value, variant = '') => {
    const item = el(doc, 'span', variant ? `capacity-item ${variant}` : 'capacity-item');
    item.appendChild(doc.createTextNode(`${label}: `));
    item.appendChild(el(doc, 'strong', '', value));
    strip.appendChild(item);
  };

  addMetric(
    'Shortfall',
    `${summary.totalShortfall} min`,
    summary.totalShortfall > 0 ? 'is-risk' : 'is-ok'
  );
  addMetric(
    'Free before next deadline',
    summary.freeMinutesBeforeNearestDue === null ? 'N/A' : `${summary.freeMinutesBeforeNearestDue} min`
  );
  addMetric('Valid options', String(summary.validOptionsCount));
  if (summary.overdueTaskCount > 0) {
    addMetric('Overdue', String(summary.overdueTaskCount), 'is-risk');
  }
  if (preview && preview.shortfallsAfter) {
    const projectedShortfall = state.tasks
      .filter((t) => t.remainingMinutes > 0)
      .reduce((sum, t) => sum + Math.max(0, preview.shortfallsAfter[t.id] ?? 0), 0);
    strip.appendChild(
      makeChip(doc, `${DIFF_LABELS.IF_APPLIED}: ${projectedShortfall} min short`, 'chip-preview')
    );
  }
}

function renderPreviewBar(doc, state, preview, validation, options, handlers) {
  const bar = doc.getElementById('preview-bar');
  if (!bar) return;
  bar.replaceChildren();
  if (!preview) {
    bar.hidden = true;
    return;
  }

  const option = options.find((o) => o.id === preview.optionId) ?? null;
  const targetTask = option ? state.tasks.find((t) => t.id === option.targetTaskId) : null;
  const donorSession = state.sessions.find((s) => s.id === preview.donorSessionId);
  const donorName = donorSession ? getTaskName(state, donorSession.taskId) : 'Session';
  const fromHeading = formatSlotHeading(getSlotLabel(state, preview.fromSlotId));
  const toHeading = formatSlotHeading(getSlotLabel(state, preview.toSlotId));

  const info = el(doc, 'div', 'preview-bar-info');
  info.appendChild(el(doc, 'p', 'preview-bar-title', preview.title));
  const meta = el(doc, 'div', 'preview-bar-meta');
  meta.appendChild(el(doc, 'span', '', 'Active schedule unchanged'));
  if (targetTask && preview.shortfallsAfter[targetTask.id] !== undefined) {
    const beforeShort = validation.shortfalls[targetTask.id] ?? 0;
    const afterShort = preview.shortfallsAfter[targetTask.id];
    meta.appendChild(
      el(doc, 'span', '', `${targetTask.name} ${beforeShort} → ${afterShort} min if applied`)
    );
  }
  meta.appendChild(el(doc, 'span', '', `${donorName} ${fromHeading} → ${toHeading}`));
  info.appendChild(meta);

  const actions = el(doc, 'div', 'preview-bar-actions');
  const hideBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.HIDE_PREVIEW);
  hideBtn.type = 'button';
  hideBtn.dataset.focusKey = `option:hide:${preview.optionId}`;
  hideBtn.addEventListener('click', () => handlers.onClearPreview(preview.optionId));

  const applyBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.APPLY);
  applyBtn.type = 'button';
  applyBtn.dataset.focusKey = 'preview-bar:apply';
  applyBtn.addEventListener('click', () => {
    if (option) handlers.onApplyOption(option);
  });

  actions.appendChild(hideBtn);
  actions.appendChild(applyBtn);

  bar.appendChild(info);
  bar.appendChild(actions);
  bar.hidden = false;
}

function renderReviewAlerts(doc, state, effectiveNow, handlers) {
  const wrap = doc.getElementById('review-alerts');
  if (!wrap) return;
  wrap.replaceChildren();
  const items = getReservationReviewItems(state, effectiveNow);
  if (items.length === 0) {
    wrap.hidden = true;
    return;
  }

  wrap.hidden = false;
  for (const item of items) {
    const box = el(doc, 'div', 'review-alert-item');
    const slotHeading = formatSlotHeading(item.slotLabel);
    const reasonText =
      item.reason === 'cancelled'
        ? 'was cancelled'
        : item.isInProgress
          ? 'is in progress (protected until review or end)'
          : 'has passed';
    box.appendChild(
      el(
        doc,
        'p',
        'review-alert-text',
        `${DIFF_LABELS.REVIEW_REQUIRED}: "${item.taskName}" (${item.remainingMinutes} min) — ${slotHeading} ${formatWibSlotDate(item.start)} ${formatWibRange(item.start, item.end)} ${reasonText}.`
      )
    );
    const actions = el(doc, 'div', 'review-alert-actions');
    const logBtn = el(doc, 'button', 'btn btn-secondary', 'Log progress');
    logBtn.type = 'button';
    logBtn.dataset.focusKey = `review:log:${item.slotId}`;
    logBtn.addEventListener('click', (e) => handlers.onOpenEditTask(item.taskId, e.currentTarget));

    const reserveBtn = el(doc, 'button', 'btn btn-primary', ACTION_LABELS.RESERVE_SLOT);
    reserveBtn.type = 'button';
    reserveBtn.dataset.focusKey = `review:reserve:${item.slotId}`;
    reserveBtn.addEventListener('click', (e) => handlers.onOpenReserve(item.taskId, e.currentTarget));

    const clearBtn = el(doc, 'button', 'btn btn-quiet', 'Clear review');
    clearBtn.type = 'button';
    clearBtn.dataset.focusKey = `review:clear:${item.slotId}`;
    clearBtn.addEventListener('click', () => handlers.onDismissReview(item.slotId));

    actions.appendChild(logBtn);
    actions.appendChild(reserveBtn);
    actions.appendChild(clearBtn);
    box.appendChild(actions);
    wrap.appendChild(box);
  }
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
    storageState = null,
  } = context;

  const btnDemo = doc.getElementById('btn-mode-demo');
  const btnPersonal = doc.getElementById('btn-mode-personal');
  btnDemo.setAttribute('aria-pressed', String(mode === 'demo'));
  btnPersonal.setAttribute('aria-pressed', String(mode === 'personal'));

  const isDark = theme === 'dark';
  for (const id of ['btn-theme-toggle', 'btn-theme-toggle-desktop']) {
    const btnTheme = doc.getElementById(id);
    if (!btnTheme) continue;
    btnTheme.setAttribute('aria-pressed', String(isDark));
    btnTheme.textContent = isDark ? 'Light theme' : 'Dark theme';
    btnTheme.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  }

  const clockBanner = doc.getElementById('clock-banner');
  const rawClockText =
    mode === 'demo'
      ? formatDemoClockBanner(effectiveNow)
      : `My schedule · ${formatWibShortDate(effectiveNow)} · ${formatWibTimeWithZone(effectiveNow)}`;
  clockBanner.textContent = rawClockText.replace(' WIB', '\u00A0WIB');

  const validation = validateSchedule(state, effectiveNow);
  const activeTasks = state.tasks.filter((t) => t.remainingMinutes > 0);
  const totalShortfall = activeTasks.reduce(
    (sum, t) => sum + Math.max(0, validation.shortfalls[t.id] ?? 0),
    0
  );
  const shortfallStrip = doc.getElementById('shortfall-strip');
  const shortfallDetails = doc.getElementById('shortfall-details');
  const shortfallDetailsSummary = doc.getElementById('shortfall-details-summary');
  const shortfallDetailsList = doc.getElementById('shortfall-details-list');
  const atRiskTasks = activeTasks.filter((t) => (validation.shortfalls[t.id] ?? 0) > 0);

  if (state.tasks.length === 0) {
    shortfallStrip.textContent = 'No tasks scheduled yet.';
    shortfallStrip.className = 'clock-meta';
    if (shortfallDetails) shortfallDetails.hidden = true;
  } else if (atRiskTasks.length === 1) {
    const t = atRiskTasks[0];
    shortfallStrip.textContent = `${t.name}: ${validation.shortfalls[t.id]} min needed`;
    shortfallStrip.className = 'clock-meta is-risk';
    if (shortfallDetails) shortfallDetails.hidden = true;
  } else if (atRiskTasks.length > 1) {
    shortfallStrip.textContent = `${atRiskTasks.length} tasks short · ${totalShortfall} min total`;
    shortfallStrip.className = 'clock-meta is-risk';
    if (shortfallDetails && shortfallDetailsSummary && shortfallDetailsList) {
      shortfallDetails.hidden = false;
      shortfallDetailsSummary.textContent = `Show ${atRiskTasks.length} short tasks`;
      shortfallDetailsList.replaceChildren();
      for (const t of atRiskTasks) {
        shortfallDetailsList.appendChild(
          el(doc, 'li', '', `${t.name}: ${validation.shortfalls[t.id]} min needed`)
        );
      }
    }
  } else {
    shortfallStrip.textContent = MESSAGES.ALL_FIT;
    shortfallStrip.className = 'clock-meta is-ok';
    if (shortfallDetails) shortfallDetails.hidden = true;
  }

  renderCapacityStrip(doc, state, preview, options, effectiveNow);
  renderStorageAlert(doc, storageState, handlers);

  const btnUndo = doc.getElementById('btn-undo');
  btnUndo.disabled = !undoAvailable;

  // Determine single primary CTA per context (U1)
  const hasSingleShort = atRiskTasks.some((t) => t.type === 'single');
  let primaryCta = 'none';
  if (preview) {
    primaryCta = 'preview-apply';
  } else if (mode === 'demo' && totalShortfall === 0 && state.slots.some((s) => s.id === 'slot-a' && s.status === 'active')) {
    primaryCta = 'cancel-slot-a';
  } else if (totalShortfall > 0 && options.length > 0) {
    primaryCta = 'first-option-preview';
  } else if (hasSingleShort) {
    primaryCta = 'reserve-single';
  } else if (totalShortfall > 0 && options.length === 0) {
    primaryCta = 'empty-add-availability';
  } else if (state.tasks.length === 0) {
    primaryCta = 'empty-add-task';
  }

  const btnAddTask = doc.getElementById('btn-add-task');
  const btnAddAvailability = doc.getElementById('btn-add-availability');
  if (btnAddTask) btnAddTask.className = 'btn btn-secondary';
  if (btnAddAvailability) btnAddAvailability.className = 'btn btn-secondary';

  for (const id of ['btn-reset-demo', 'btn-reset-demo-secondary']) {
    const btnReset = doc.getElementById(id);
    if (btnReset) btnReset.hidden = mode !== 'demo';
  }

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

  renderPreviewBar(doc, state, preview, validation, options, handlers);
  renderReviewAlerts(doc, state, effectiveNow, handlers);

  const showMobileBar = totalShortfall > 0 && options.length > 0 && !preview;
  const mobileBar = doc.getElementById('mobile-recovery-bar');
  const mobileText = doc.getElementById('mobile-recovery-text');
  const workspace = doc.getElementById('main-content');
  const footer = doc.querySelector('.site-footer');
  if (mobileBar && mobileText) {
    mobileBar.hidden = !showMobileBar;
    workspace?.classList.toggle('has-mobile-bar', showMobileBar);
    footer?.classList.toggle('has-mobile-bar', showMobileBar);
    if (showMobileBar) {
      const topTask = atRiskTasks[0];
      const topShort = topTask ? validation.shortfalls[topTask.id] : totalShortfall;
      const moveLabel = options.length === 1 ? '1 swap' : `${options.length} swaps`;
      mobileText.textContent = `${topTask ? topTask.name : 'Schedule'}: ${topShort} min short · ${moveLabel}`;
    } else {
      mobileText.textContent = '';
    }
  }

  renderSlots(doc, mode, state, preview, effectiveNow, primaryCta, handlers);
  renderRecovery(doc, state, preview, options, totalShortfall, primaryCta, handlers);
  renderTasks(doc, mode, state, preview, validation, options, effectiveNow, primaryCta, handlers);
}

function renderSlots(doc, mode, state, preview, effectiveNow, primaryCta, handlers) {
  const container = doc.getElementById('slots-list');
  container.replaceChildren();

  const sortedSlots = [...state.slots].sort(
    (a, b) => a.start - b.start || a.end - b.end || a.label.localeCompare(b.label)
  );

  if (sortedSlots.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', 'No study slots added yet.'));
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Add free study time so Time Catcher can place your tasks.')
    );
    const cta = el(
      doc,
      'button',
      primaryCta === 'empty-add-availability' ? 'btn btn-primary' : 'btn btn-secondary',
      ACTION_LABELS.ADD_AVAILABILITY
    );
    cta.type = 'button';
    cta.dataset.focusKey = 'empty:add-availability';
    cta.addEventListener('click', (e) => handlers.onOpenAvailability(e.currentTarget));
    empty.appendChild(cta);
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

    const slotHeading = formatSlotHeading(slot.label);
    const hasEnded = Number.isInteger(effectiveNow) && slot.end <= effectiveNow;

    const top = el(doc, 'div', 'slot-top');
    const identity = el(doc, 'div', 'slot-identity');
    const headingLine = el(doc, 'div', 'slot-heading-line');
    headingLine.appendChild(el(doc, 'span', 'slot-code', slotHeading));

    if (slot.status === 'cancelled') {
      headingLine.appendChild(makeChip(doc, DIFF_LABELS.CANCELLED, 'chip-cancelled'));
    } else if (slot.reservationId !== null) {
      headingLine.appendChild(makeChip(doc, 'Locked', 'chip-neutral'));
    } else if (slot.reservationNeedsReview === true) {
      headingLine.appendChild(makeChip(doc, 'Review', 'chip-risk'));
    }
    const donorSession = preview
      ? state.sessions.find((s) => s.id === preview.donorSessionId)
      : null;
    const donorPreviewName = donorSession ? getTaskName(state, donorSession.taskId) : 'Session';
    if (isSource) {
      headingLine.appendChild(
        makeChip(doc, `${DIFF_LABELS.IF_APPLIED} · ${donorPreviewName} moves out`, 'chip-preview')
      );
    }
    if (isTarget) {
      headingLine.appendChild(
        makeChip(doc, `${DIFF_LABELS.IF_APPLIED} · ${donorPreviewName} moves here`, 'chip-preview')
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
    editBtn.dataset.focusKey = `slot:edit:${slot.id}`;
    editBtn.setAttribute('aria-label', `${ACTION_LABELS.EDIT_SLOT} ${slotHeading}`);
    editBtn.addEventListener('click', (e) => handlers.onOpenEditSlot(slot.id, e.currentTarget));
    rowActions.appendChild(editBtn);

    const isPrimaryCancel = primaryCta === 'cancel-slot-a' && slot.id === 'slot-a' && slot.status === 'active';
    const actionBtn = el(
      doc,
      'button',
      isPrimaryCancel
        ? 'btn btn-primary'
        : slot.status === 'active'
          ? 'btn btn-cancel-slot'
          : 'btn btn-secondary',
      slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT
    );
    actionBtn.type = 'button';
    actionBtn.dataset.slotAction = slot.status === 'active' ? 'cancel' : 'restore';
    actionBtn.dataset.focusKey = `slot:${slot.status === 'active' ? 'cancel' : 'restore'}:${slot.id}`;
    actionBtn.setAttribute(
      'aria-label',
      `${slot.status === 'active' ? ACTION_LABELS.CANCEL_SLOT : ACTION_LABELS.RESTORE_SLOT} ${slotHeading}`
    );
    if (slot.status === 'active' && hasEnded) {
      actionBtn.disabled = true;
      actionBtn.title = MESSAGES.SLOT_ENDED;
    }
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
        note.appendChild(
          el(doc, 'span', 'session-time', 'Slot cancelled. Restore reopens this slot without reverting earlier changes.')
        );
        sessionsWrap.appendChild(note);
      }
    } else {
      const slotSessions = state.sessions
        .filter((s) => s.slotId === slot.id)
        .sort((a, b) => a.start - b.start);

      for (const session of slotSessions) {
        const isLeavingDonor = Boolean(preview && preview.donorSessionId === session.id);
        const dayChangeText =
          isLeavingDonor && preview
            ? formatWibDayKey(preview.fromStart) !== formatWibDayKey(preview.toStart)
              ? `${formatWibSlotDate(preview.fromStart)} → ${formatWibSlotDate(preview.toStart)}`
              : null
            : null;
        sessionsWrap.appendChild(
          renderSessionLine(doc, state, session, {
            diff: state.lastDiff,
            isProjected: false,
            isLeaving: isLeavingDonor,
            dayChangeText,
          })
        );
      }

      if (slotSessions.length > 0 && !hasEnded) {
        const totalInSlot = slotSessions.reduce((sum, s) => sum + (s.end - s.start), 0);
        const names = [...new Set(slotSessions.map((s) => getTaskName(state, s.taskId)))].join(', ');
        sessionsWrap.appendChild(
          el(doc, 'p', 'slot-impact-note', `Cancelling releases ${totalInSlot} min (${names}).`)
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
        endedLine.appendChild(
          el(
            doc,
            'span',
            'session-time',
            slot.reservationNeedsReview
              ? `${DIFF_LABELS.REVIEW_REQUIRED}. Blocked until reviewed.`
              : MESSAGES.SLOT_ENDED
          )
        );
        sessionsWrap.appendChild(endedLine);
      }

      if (preview && (isSource || isTarget)) {
        for (const pSession of projectedInSlot) {
          const movedHere = isTarget && pSession.id === preview.donorSessionId;
          const dayChangeText =
            movedHere && formatWibDayKey(preview.fromStart) !== formatWibDayKey(preview.toStart)
              ? `${formatWibSlotDate(preview.fromStart)} → ${formatWibSlotDate(preview.toStart)}`
              : null;
          sessionsWrap.appendChild(
            renderSessionLine(doc, state, pSession, {
              diff: preview.diff,
              isProjected: true,
              sourceLabel: isTarget ? formatSlotHeading(getSlotLabel(state, preview.fromSlotId)) : null,
              dayChangeText,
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

function renderRecovery(doc, state, preview, options, totalShortfall, primaryCta, handlers) {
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
    const addBtn = el(
      doc,
      'button',
      primaryCta === 'empty-add-availability' ? 'btn btn-primary' : 'btn btn-secondary',
      ACTION_LABELS.ADD_AVAILABILITY
    );
    addBtn.type = 'button';
    addBtn.dataset.focusKey = 'recovery:add-availability';
    addBtn.addEventListener('click', (e) => handlers.onOpenAvailability(e.currentTarget));
    noneBox.appendChild(addBtn);
    container.appendChild(noneBox);
    return;
  }

  options.forEach((option, index) => {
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
    const fromHeading = formatSlotHeading(getSlotLabel(state, option.fromSlotId));
    const toHeading = formatSlotHeading(getSlotLabel(state, option.toSlotId));

    const facts = el(doc, 'dl', 'recovery-facts');
    const addFact = (label, value) => {
      const pair = el(doc, 'div');
      pair.appendChild(el(doc, 'dt', '', label));
      pair.appendChild(el(doc, 'dd', '', value));
      facts.appendChild(pair);
    };

    addFact(
      `${donorName} moves`,
      `${fromHeading} ${formatWibSlotDate(option.fromStart)} ${formatWibRange(option.fromStart, option.fromEnd)} → ${toHeading} ${formatWibSlotDate(option.toStart)} ${formatWibRange(option.toStart, option.toEnd)}`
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
    const isFirstPreviewPrimary = primaryCta === 'first-option-preview' && index === 0;
    const previewBtn = el(
      doc,
      'button',
      isActivePreview
        ? 'btn btn-quiet'
        : isFirstPreviewPrimary
          ? 'btn btn-primary'
          : 'btn btn-secondary',
      isActivePreview ? ACTION_LABELS.HIDE_PREVIEW : ACTION_LABELS.PREVIEW
    );
    previewBtn.type = 'button';
    previewBtn.dataset.focusKey = `option:preview:${option.id}`;
    previewBtn.setAttribute('aria-pressed', String(isActivePreview));
    previewBtn.addEventListener('click', () => {
      if (isActivePreview) {
        handlers.onClearPreview(option.id);
      } else {
        handlers.onPreviewOption(option);
      }
    });

    const applyBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.APPLY);
    applyBtn.type = 'button';
    applyBtn.dataset.focusKey = `option:apply:${option.id}`;
    applyBtn.addEventListener('click', () => handlers.onApplyOption(option));

    actions.appendChild(previewBtn);
    actions.appendChild(applyBtn);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

function buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, primaryCta, handlers) {
  const scheduled = validation.scheduledByTask[task.id] ?? 0;
  const shortfall = validation.shortfalls[task.id] ?? 0;
  const isCompleted = task.remainingMinutes === 0;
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
  if (isCompleted) {
    topActions.appendChild(makeChip(doc, 'Completed', 'chip-ok'));
  } else if (shortfall > 0) {
    topActions.appendChild(makeChip(doc, `${shortfall} min short`, 'chip-risk'));
  } else {
    topActions.appendChild(el(doc, 'span', 'task-status-ok', 'On track'));
  }

  const editBtn = el(doc, 'button', 'btn btn-text-quiet', ACTION_LABELS.EDIT_TASK);
  editBtn.type = 'button';
  editBtn.dataset.focusKey = `task:edit:${task.id}`;
  editBtn.setAttribute('aria-label', `${ACTION_LABELS.EDIT_TASK} ${task.name}`);
  editBtn.addEventListener('click', (e) => handlers.onOpenEditTask(task.id, e.currentTarget));
  topActions.appendChild(editBtn);

  top.appendChild(topActions);
  row.appendChild(top);

  const numbers = el(doc, 'div', 'task-numbers');
  numbers.appendChild(
    el(doc, 'span', '', `${scheduled} / ${task.remainingMinutes} min scheduled`)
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

  if (!isCompleted && shortfall > 0) {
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

  if (mode === 'personal' && isCompleted) {
    const reopenBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.REOPEN);
    reopenBtn.type = 'button';
    reopenBtn.dataset.taskAction = 'reopen';
    reopenBtn.dataset.focusKey = `task:reopen:${task.id}`;
    reopenBtn.setAttribute('aria-label', `Reopen ${task.name}`);
    reopenBtn.addEventListener('click', (e) =>
      handlers.onOpenEditTask(task.id, e.currentTarget, { reopen: true })
    );
    actions.appendChild(reopenBtn);
  }

  if (mode === 'personal' && !isCompleted) {
    const logMinutes = Math.min(15, task.remainingMinutes);
    const logBtn = el(doc, 'button', 'btn btn-secondary', `Log ${logMinutes}m`);
    logBtn.type = 'button';
    logBtn.dataset.taskAction = 'log-15';
    logBtn.dataset.focusKey = `task:log-15:${task.id}`;
    logBtn.title = `Log ${logMinutes} minutes completed`;
    logBtn.setAttribute('aria-label', `Log ${logMinutes} minutes completed for ${task.name}`);
    logBtn.addEventListener('click', (e) => handlers.onQuickReduceTask(task.id, logMinutes, e.currentTarget));
    actions.appendChild(logBtn);

    const doneBtn = el(doc, 'button', 'btn btn-secondary', ACTION_LABELS.MARK_DONE);
    doneBtn.type = 'button';
    doneBtn.dataset.taskAction = 'mark-done';
    doneBtn.dataset.focusKey = `task:done:${task.id}`;
    doneBtn.setAttribute('aria-label', `Mark ${task.name} done`);
    doneBtn.addEventListener('click', () => handlers.onMarkTaskDone(task.id));
    actions.appendChild(doneBtn);
  }

  if (!isCompleted && task.type === 'single' && shortfall > 0) {
    const reserveBtn = el(
      doc,
      'button',
      primaryCta === 'reserve-single' ? 'btn btn-primary' : 'btn btn-secondary',
      ACTION_LABELS.RESERVE_SLOT
    );
    reserveBtn.type = 'button';
    reserveBtn.dataset.focusKey = `task:reserve:${task.id}`;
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

function renderTasks(doc, mode, state, preview, validation, options, effectiveNow, primaryCta, handlers) {
  const container = doc.getElementById('tasks-list');
  container.replaceChildren();

  if (state.tasks.length === 0) {
    const empty = el(doc, 'div', 'empty-state');
    empty.appendChild(el(doc, 'p', '', MESSAGES.NO_TASKS));
    empty.appendChild(
      el(doc, 'p', 'empty-detail', 'Enter an assignment and its deadline to start tracking time.')
    );
    const cta = el(
      doc,
      'button',
      primaryCta === 'empty-add-task' ? 'btn btn-primary' : 'btn btn-secondary',
      ACTION_LABELS.ADD_TASK
    );
    cta.type = 'button';
    cta.dataset.focusKey = 'empty:add-task';
    cta.addEventListener('click', (e) => handlers.onOpenAddTask(e.currentTarget));
    empty.appendChild(cta);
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
      buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, primaryCta, handlers)
    );
  }

  if (completedTasks.length > 0) {
    const group = el(doc, 'details', 'completed-group');
    group.appendChild(el(doc, 'summary', 'completed-summary', `Completed (${completedTasks.length})`));
    const body = el(doc, 'div', 'completed-list');
    for (const task of completedTasks) {
      body.appendChild(
        buildTaskRow(doc, mode, task, state, preview, validation, options, effectiveNow, primaryCta, handlers)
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
  const taskById = new Map(state.tasks.map((t) => [t.id, t]));
  const items = [];
  let hasShortfall = false;

  if (cancelledSlot && cancelledSlot.reservationNeedsReview) {
    const task = taskById.get(cancelledSlot.reservedTaskId);
    if (task && task.type === 'single') {
      hasShortfall = true;
      items.push(
        `${task.name}: ${DIFF_LABELS.REVIEW_REQUIRED}. ${formatSingleSessionMessage(task.remainingMinutes)}`
      );
    }
  }

  const affectedEntries = Object.values(diff.byTask)
    .filter((entry) => entry.lostMinutes > 0)
    .sort((a, b) => {
      const oa = taskById.get(a.taskId)?.order ?? 0;
      const ob = taskById.get(b.taskId)?.order ?? 0;
      return oa - ob;
    });

  for (const entry of affectedEntries) {
    if (entry.shortfallMinutes > 0) hasShortfall = true;
    const task = taskById.get(entry.taskId);
    if (task && task.type === 'single' && cancelledSlot?.reservedTaskId === task.id) {
      continue;
    }
    const summary = formatCancelSummary({
      lostMinutes: entry.lostMinutes,
      recoveredMinutes: entry.recoveredMinutes,
      shortfallMinutes: entry.shortfallMinutes,
    });
    if (affectedEntries.length === 1 && items.length === 0) {
      items.push(summary);
    } else {
      items.push(`${task?.name ?? entry.taskId}: ${summary}`);
    }
  }

  if (items.length === 0) {
    return {
      text: 'Slot cancelled.',
      note: 'Restore reopens this slot without reverting earlier changes.',
      tone: 'neutral',
      showsShortfall: false,
      items: [],
    };
  }

  if (items.length === 1) {
    return {
      text: items[0],
      note: 'Restore reopens this slot without reverting earlier changes.',
      tone: hasShortfall ? 'risk' : 'ok',
      showsShortfall: hasShortfall,
      items,
    };
  }

  return {
    text: `${items.length} tasks affected by cancelling ${cancelledSlot ? formatSlotHeading(cancelledSlot.label) : 'this slot'}:`,
    note: 'Restore reopens this slot without reverting earlier changes.',
    tone: hasShortfall ? 'risk' : 'ok',
    showsShortfall: hasShortfall,
    items,
  };
}
