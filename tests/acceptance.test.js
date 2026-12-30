import { describe, test, assert } from './test-harness.js';
import { cloneState, createModeState, createTask, createSlot, createSession } from '../js/state.js';
import { createDemoInitialState, DEMO_IDS } from '../js/demo.js';
import { DEMO_REFERENCE_NOW, formatWibRange, wibToEpochMin } from '../js/engine/time.js';
import { validateSchedule } from '../js/engine/validation.js';
import { cancelSlotInState, fillShortfalls, mergeSessions } from '../js/engine/scheduling.js';
import { findRecoveryOptions, simulateSingleMove } from '../js/engine/recovery.js';
import {
  addAvailability,
  applyOption,
  cancelSlot,
  editTask,
  isUndoAvailable,
  previewOption,
  restoreSlot,
  switchMode,
  undoLastApply,
} from '../js/engine/transactions.js';
import {
  ACTION_LABELS,
  DIFF_LABELS,
  MESSAGES,
  formatCancelSummary,
  formatSingleSessionMessage,
} from '../js/ui/messages.en.js';
import { makeCancelledDemoStore, makeDemoStore } from './fixtures.js';

describe('T02 · English message catalog (Phase A catalog scope)', () => {
  test('matches all required §4.5 strings and formats 30-minute single-session copy', () => {
    assert.equal(MESSAGES.LATE_FREE_TIME, 'The remaining free time is after your deadline.');
    assert.equal(
      formatSingleSessionMessage(30),
      'Reserve one uninterrupted 30-minute slot.'
    );
    assert.equal(MESSAGES.NO_SAFE_MOVE, 'No safe single move found. Try adding availability.');
    assert.equal(MESSAGES.STALE_CARD, 'Your schedule changed. Review the updated options.');
    assert.equal(
      MESSAGES.RESTORE_OVERLAP,
      'This slot overlaps an active slot. Edit the times first.'
    );
    assert.equal(MESSAGES.SLOT_ENDED, 'This slot has already ended.');
    assert.equal(MESSAGES.NO_TASKS, 'Add a task to get started.');
    assert.equal(MESSAGES.ALL_FIT, 'All estimated work fits.');
    assert.equal(MESSAGES.INVALID_TIME_RANGE, 'End time must be later than start time.');
    assert.equal(
      formatCancelSummary({ lostMinutes: 45, recoveredMinutes: 15, shortfallMinutes: 30 }),
      '45 min lost · 15 min recovered · 30 min still needed.'
    );
    assert.equal(ACTION_LABELS.TRY_EXAMPLE, 'Try an example');
    assert.equal(ACTION_LABELS.RESTORE_SLOT, 'Restore slot');
    assert.equal(ACTION_LABELS.ADD_AVAILABILITY, 'Add availability');
    assert.equal(DIFF_LABELS.IF_APPLIED, 'If applied');
    assert.equal(DIFF_LABELS.MOVED, 'Moved');
  });
});

describe('T03 · Session merge acceptance checks', () => {
  test('merges demo B to Extended · +15 min, allows touching +5m, keeps all mismatches separate', () => {
    const demo = createDemoInitialState();
    cancelSlotInState(demo, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const inB = demo.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_B);
    assert.equal(inB.length, 1);
    assert.equal(formatWibRange(inB[0].start, inB[0].end), '15:00–15:30');
    assert.equal(demo.lastDiff.sessionChanges[0].label, 'Extended · +15 min');

    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const touch5 = createModeState('personal', {
      tasks: [createTask({ id: 't1', name: 'Notes', due: start + 120, remainingMinutes: 20, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 })],
      slots: [createSlot({ id: 's1', label: 'S1', start, end: start + 25, status: 'active' })],
      sessions: [createSession({ id: 'a1', taskId: 't1', slotId: 's1', start, end: start + 15, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' })],
    });
    fillShortfalls(touch5, refNow);
    assert.equal(touch5.sessions.length, 1);
    assert.equal(touch5.sessions[0].end - touch5.sessions[0].start, 20);

    const base = createSession({ id: 'b', taskId: 't1', slotId: 's1', start, end: start + 15, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' });
    const unmergeable = [
      { ...base, id: 'gap1', start: start + 16, end: start + 31 },
      { ...base, id: 'diffSlot', slotId: 's2', start: start + 15, end: start + 30 },
      { ...base, id: 'diffTask', taskId: 't2', start: start + 15, end: start + 30 },
      { ...base, id: 'diffType', allocationType: 'manual', reservationId: 'r1', start: start + 15, end: start + 30 },
      { ...base, id: 'diffStatus', allocationStatus: 'pending', start: start + 15, end: start + 30 },
    ];
    for (const right of unmergeable) {
      assert.equal(mergeSessions([base, right]).length, 2, right.id);
    }
  });
});

describe('T04 · Priority and non-regression acceptance checks', () => {
  test('allows equal Medium priority, blocks higher donor priority, and rejects 1m donor regression', () => {
    const bothMedium = createDemoInitialState();
    cancelSlotInState(bothMedium, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    bothMedium.tasks.find((t) => t.id === DEMO_IDS.REPORT_TASK).priority = 'medium';
    bothMedium.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).priority = 'medium';
    const medOpts = findRecoveryOptions(bothMedium, DEMO_REFERENCE_NOW);
    assert.equal(medOpts.length, 1);
    assert.equal(medOpts[0].fromSlotId, DEMO_IDS.SLOT_C);
    assert.equal(medOpts[0].toSlotId, DEMO_IDS.SLOT_D);

    const higherDonor = cloneState(bothMedium);
    higherDonor.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).priority = 'high';
    assert.equal(findRecoveryOptions(higherDonor, DEMO_REFERENCE_NOW).length, 0);

    const regressOneMin = cloneState(bothMedium);
    regressOneMin.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).due = wibToEpochMin(2027, 1, 15, 14, 29);
    const sim = simulateSingleMove(
      regressOneMin,
      {
        targetTaskId: DEMO_IDS.REPORT_TASK,
        donorSessionId: DEMO_IDS.SESSION_SLIDES_C,
        toSlotId: DEMO_IDS.SLOT_D,
        toStart: wibToEpochMin(2027, 1, 15, 14, 0),
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(sim.ok, false);
  });
});

describe('T05 · Undo acceptance check', () => {
  test('Cancel -> Preview -> Apply -> Undo leaves A cancelled, B Report 30, C Slides 30, D empty', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    const opt = cancelResult.options[0];
    previewOption(store, opt, DEMO_REFERENCE_NOW);
    applyOption(store, opt, DEMO_REFERENCE_NOW);

    const undoRes = undoLastApply(store, DEMO_REFERENCE_NOW);
    assert.equal(undoRes.ok, true);
    assert.equal(undoRes.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'cancelled');
    assert.equal(undoRes.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_A).length, 0);

    const inB = undoRes.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_B);
    assert.equal(inB.length, 1);
    assert.equal(inB[0].taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(inB[0].end - inB[0].start, 30);

    const inC = undoRes.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_C);
    assert.equal(inC.length, 1);
    assert.equal(inC[0].taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(inC[0].end - inC[0].start, 30);

    assert.equal(undoRes.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_D).length, 0);
    assert.equal(isUndoAvailable(store), false);
    assert.equal(undoLastApply(store, DEMO_REFERENCE_NOW).ok, false);
  });
});

describe('T06 · Restore slot acceptance checks', () => {
  test('restores A directly after cancel, after Undo, after Apply, and after Apply + rename', () => {
    const direct = makeCancelledDemoStore();
    const directRes = restoreSlot(direct.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(directRes.ok, true);
    assert.equal(directRes.shortfalls[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(directRes.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_A).end - directRes.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_A).start, 30);

    const afterUndo = makeCancelledDemoStore();
    applyOption(afterUndo.store, afterUndo.cancelResult.options[0], DEMO_REFERENCE_NOW);
    undoLastApply(afterUndo.store, DEMO_REFERENCE_NOW);
    const undoRestore = restoreSlot(afterUndo.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(undoRestore.ok, true);
    assert.equal(undoRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_A).end - undoRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_A).start, 30);
    assert.equal(undoRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.SLIDES_TASK);

    const afterApplyRename = makeCancelledDemoStore();
    applyOption(afterApplyRename.store, afterApplyRename.cancelResult.options[0], DEMO_REFERENCE_NOW);
    editTask(afterApplyRename.store, DEMO_IDS.REPORT_TASK, { name: 'Report Final' }, DEMO_REFERENCE_NOW);
    const renameRestore = restoreSlot(afterApplyRename.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(renameRestore.ok, true);
    assert.equal(renameRestore.state.tasks.find((t) => t.id === DEMO_IDS.REPORT_TASK).name, 'Report Final');
    assert.equal(renameRestore.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'active');
    assert.equal(renameRestore.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_A).length, 0);
    assert.equal(renameRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(renameRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(renameRestore.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D).taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(isUndoAvailable(afterApplyRename.store), false);
  });
});

describe('T07 · Conflict and stale card acceptance checks', () => {
  test('rejects Restore overlap without losing new slot and rejects stale cards across edit, restore, mode switch, and clock advance', () => {
    const overlap = makeCancelledDemoStore();
    const added = addAvailability(
      overlap.store,
      {
        label: 'Overlap A',
        start: wibToEpochMin(2027, 1, 13, 19, 15),
        end: wibToEpochMin(2027, 1, 13, 19, 45),
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(added.ok, true);
    const restoreRejected = restoreSlot(overlap.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(restoreRejected.ok, false);
    assert.equal(restoreRejected.code, 'RESTORE_OVERLAP');
    assert.ok(overlap.store.modes.demo.state.slots.some((s) => s.id === added.slot.id));

    const editStale = makeCancelledDemoStore();
    const cardBeforeEdit = editStale.cancelResult.options[0];
    editTask(editStale.store, DEMO_IDS.REPORT_TASK, { name: 'Report Renamed' }, DEMO_REFERENCE_NOW);
    const editApply = applyOption(editStale.store, cardBeforeEdit, DEMO_REFERENCE_NOW);
    assert.equal(editApply.ok, false);
    assert.equal(editApply.code, 'STALE_CARD');

    const restoreStale = makeCancelledDemoStore();
    const cardBeforeRestore = restoreStale.cancelResult.options[0];
    restoreSlot(restoreStale.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const restoreApply = applyOption(restoreStale.store, cardBeforeRestore, DEMO_REFERENCE_NOW);
    assert.equal(restoreApply.ok, false);
    assert.equal(restoreApply.code, 'STALE_CARD');

    const modeStale = makeCancelledDemoStore();
    const cardFromDemo = modeStale.cancelResult.options[0];
    switchMode(modeStale.store, 'personal');
    const modeApply = applyOption(modeStale.store, cardFromDemo, DEMO_REFERENCE_NOW);
    assert.equal(modeApply.ok, false);
    assert.equal(modeApply.code, 'STALE_CARD');

    const personalStore = makeDemoStore();
    switchMode(personalStore, 'personal');
    const t0 = wibToEpochMin(2027, 1, 12, 8, 0);
    const sCStart = wibToEpochMin(2027, 1, 12, 10, 0);
    const sDStart = wibToEpochMin(2027, 1, 12, 12, 0);
    personalStore.modes.personal.state = createModeState('personal', {
      version: 1,
      tasks: [
        createTask({ id: 'p-rep', name: 'Report', due: wibToEpochMin(2027, 1, 12, 11, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
        createTask({ id: 'p-sli', name: 'Slides', due: wibToEpochMin(2027, 1, 12, 15, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium', order: 2 }),
      ],
      slots: [
        createSlot({ id: 'p-c', label: 'C', start: sCStart, end: sCStart + 30, status: 'active' }),
        createSlot({ id: 'p-d', label: 'D', start: sDStart, end: sDStart + 30, status: 'active' }),
      ],
      sessions: [
        createSession({ id: 'ps-sli', taskId: 'p-sli', slotId: 'p-c', start: sCStart, end: sCStart + 30, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
      ],
    });
    const opts = findRecoveryOptions(personalStore.modes.personal.state, t0);
    assert.equal(opts.length, 1);
    const clockPassed = wibToEpochMin(2027, 1, 12, 12, 5);
    const lateApply = applyOption(personalStore, opts[0], clockPassed);
    assert.equal(lateApply.ok, false);
    assert.equal(lateApply.code, 'STALE_CARD');
  });
});

describe('A24 · End-to-end integration Initial -> Cancel A -> Preview -> Apply', () => {
  test('matches every slot A-D against reference table with Report 0 -> 30 -> 30 -> 0 and Slides 0', () => {
    const store = makeDemoStore();
    const reportSeq = [];
    const slidesSeq = [];

    const check0 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW);
    assert.equal(check0.valid, true);
    reportSeq.push(check0.shortfalls[DEMO_IDS.REPORT_TASK]);
    slidesSeq.push(check0.shortfalls[DEMO_IDS.SLIDES_TASK]);

    const cancelRes = cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(cancelRes.ok, true);
    const check1 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW);
    assert.equal(check1.valid, true);
    reportSeq.push(check1.shortfalls[DEMO_IDS.REPORT_TASK]);
    slidesSeq.push(check1.shortfalls[DEMO_IDS.SLIDES_TASK]);
    assert.equal(store.modes.demo.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'cancelled');
    assert.equal(formatWibRange(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).start, store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).end), '15:00–15:30');
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(store.modes.demo.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_D).length, 0);

    const previewRes = previewOption(store, cancelRes.options[0], DEMO_REFERENCE_NOW);
    assert.equal(previewRes.ok, true);
    const check2 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW);
    reportSeq.push(check2.shortfalls[DEMO_IDS.REPORT_TASK]);
    slidesSeq.push(check2.shortfalls[DEMO_IDS.SLIDES_TASK]);

    const applyRes = applyOption(store, cancelRes.options[0], DEMO_REFERENCE_NOW);
    assert.equal(applyRes.ok, true);
    const check3 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW);
    assert.equal(check3.valid, true);
    reportSeq.push(check3.shortfalls[DEMO_IDS.REPORT_TASK]);
    slidesSeq.push(check3.shortfalls[DEMO_IDS.SLIDES_TASK]);

    assert.equal(store.modes.demo.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'cancelled');
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).end - store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_B).start, 30);
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).end - store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).start, 30);
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D).taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D).end - store.modes.demo.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D).start, 30);

    assert.deepEqual(reportSeq, [0, 30, 30, 0]);
    assert.deepEqual(slidesSeq, [0, 0, 0, 0]);
  });
});
