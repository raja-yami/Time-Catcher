import { describe, test, assert } from './test-harness.js';
import { cloneState } from '../js/state.js';
import { DEMO_IDS } from '../js/demo.js';
import { DEMO_REFERENCE_NOW, wibToEpochMin } from '../js/engine/time.js';
import { validateSchedule } from '../js/engine/validation.js';
import {
  previewOption,
  applyOption,
  undoLastApply,
  cancelSlot,
  restoreSlot,
  addAvailability,
  addTask,
  editSlot,
  editTask,
  inspectEditSlotImpact,
  inspectEditTaskImpact,
  reserveSingleSession,
  switchMode,
  resetDemo,
  isUndoAvailable,
} from '../js/engine/transactions.js';
import { makeCancelledDemoStore, makeDemoStore } from './fixtures.js';

describe('A17 · Preview binds metadata without mutating active state or history', () => {
  test('leaves active state, version, and undoBackup identical after Preview', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    const stateBefore = cloneState(store.modes.demo.state);
    const undoBefore = cloneState(store.modes.demo.undoBackup);

    const opt = cancelResult.options[0];
    const previewRes = previewOption(store, opt, DEMO_REFERENCE_NOW);
    assert.equal(previewRes.ok, true);
    assert.equal(previewRes.preview.mode, 'demo');
    assert.equal(previewRes.preview.baseVersion, stateBefore.version);
    assert.equal(previewRes.preview.donorSessionId, DEMO_IDS.SESSION_SLIDES_C);
    assert.equal(previewRes.preview.toSlotId, DEMO_IDS.SLOT_D);

    assert.deepEqual(store.modes.demo.state, stateBefore);
    assert.deepEqual(store.modes.demo.undoBackup, undoBefore);
  });
});

describe('A18 · Atomic Apply with re-simulation and stale rejection', () => {
  test('rejects stale option after schedule change and applies valid option atomically', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    const staleOption = cancelResult.options[0];

    editTask(store, DEMO_IDS.REPORT_TASK, { name: 'Report v2' }, DEMO_REFERENCE_NOW);
    const rejected = applyOption(store, staleOption, DEMO_REFERENCE_NOW);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.code, 'STALE_CARD');
    assert.equal(rejected.message, 'Your schedule changed. Review the updated options.');
    assert.equal(rejected.options.length, 1);
    assert.equal(isUndoAvailable(store), false);

    const freshOption = rejected.options[0];
    const applyRes = applyOption(store, freshOption, DEMO_REFERENCE_NOW);
    assert.equal(applyRes.ok, true);
    assert.equal(applyRes.shortfalls[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(applyRes.shortfalls[DEMO_IDS.SLIDES_TASK], 0);
    assert.equal(isUndoAvailable(store), true);
  });
});

describe('A19 · Single Undo for latest Apply only', () => {
  test('allows Undo once, rejects second Undo, and replaces backup on new Apply', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    const firstOpt = cancelResult.options[0];
    applyOption(store, firstOpt, DEMO_REFERENCE_NOW);
    assert.equal(isUndoAvailable(store), true);

    const undo1 = undoLastApply(store, DEMO_REFERENCE_NOW);
    assert.equal(undo1.ok, true);
    assert.equal(undo1.shortfalls[DEMO_IDS.REPORT_TASK], 30);
    assert.equal(undo1.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'cancelled');
    assert.equal(isUndoAvailable(store), false);

    const undo2 = undoLastApply(store, DEMO_REFERENCE_NOW);
    assert.equal(undo2.ok, false);
    assert.equal(undo2.code, 'UNDO_UNAVAILABLE');

    const secondOpt = undo1.options[0];
    applyOption(store, secondOpt, DEMO_REFERENCE_NOW);
    assert.equal(isUndoAvailable(store), true);
    assert.equal(store.modes.demo.undoBackup.applyVersion, store.modes.demo.state.version);
  });
});

describe('A20 · Restore slot after Undo vs after Apply', () => {
  test('after Undo keeps B and C, adds 30m Report in A, leaves 15m free in A', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    applyOption(store, cancelResult.options[0], DEMO_REFERENCE_NOW);
    undoLastApply(store, DEMO_REFERENCE_NOW);

    const res = restoreSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(res.ok, true);
    assert.equal(res.shortfalls[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(res.shortfalls[DEMO_IDS.SLIDES_TASK], 0);

    const inA = res.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_A);
    assert.equal(inA.length, 1);
    assert.equal(inA[0].taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(inA[0].end - inA[0].start, 30);

    const inB = res.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_B);
    const inC = res.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_C);
    assert.equal(inB[0].end - inB[0].start, 30);
    assert.equal(inC[0].taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(validateSchedule(res.state, DEMO_REFERENCE_NOW).valid, true);
  });

  test('after Apply keeps Report in B+C and Slides in D, leaves A active and empty', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    applyOption(store, cancelResult.options[0], DEMO_REFERENCE_NOW);

    const res = restoreSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(res.ok, true);
    assert.equal(res.shortfalls[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(res.shortfalls[DEMO_IDS.SLIDES_TASK], 0);
    assert.equal(res.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'active');
    assert.equal(res.state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_A).length, 0);
    assert.equal(res.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(res.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D).taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(isUndoAvailable(store), false);
  });
});

describe('A21 · Add availability fills shortfalls atomically without Preview', () => {
  test('adding 30m before Report deadline resolves shortfall while keeping Slides in C', () => {
    const { store } = makeCancelledDemoStore();
    const versionBefore = store.modes.demo.state.version;

    const res = addAvailability(
      store,
      {
        label: 'Extra',
        start: wibToEpochMin(2027, 1, 14, 13, 0),
        end: wibToEpochMin(2027, 1, 14, 13, 30),
      },
      DEMO_REFERENCE_NOW
    );

    assert.equal(res.ok, true);
    assert.equal(res.version, versionBefore + 1);
    assert.equal(res.shortfalls[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(res.shortfalls[DEMO_IDS.SLIDES_TASK], 0);
    assert.equal(res.options.length, 0);
    assert.equal(res.state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C).taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(res.state.sessions.find((s) => s.slotId === res.slot.id).taskId, DEMO_IDS.REPORT_TASK);
  });
});

describe('A22 · Version monotonicity and Undo invalidation', () => {
  test('invalid input keeps version, state, and Undo intact; valid mutations bump version and clear Undo', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    assert.equal(store.modes.demo.state.version, 2);

    applyOption(store, cancelResult.options[0], DEMO_REFERENCE_NOW);
    assert.equal(store.modes.demo.state.version, 3);
    assert.equal(isUndoAvailable(store), true);

    const stateSnapshot = cloneState(store.modes.demo.state);
    const badAdd = addAvailability(
      store,
      {
        label: 'Bad',
        start: wibToEpochMin(2027, 1, 14, 16, 0),
        end: wibToEpochMin(2027, 1, 14, 15, 0),
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(badAdd.ok, false);
    assert.equal(store.modes.demo.state.version, 3);
    assert.deepEqual(store.modes.demo.state, stateSnapshot);
    assert.equal(isUndoAvailable(store), true);

    const validAdd = addAvailability(
      store,
      {
        label: 'Extra',
        start: wibToEpochMin(2027, 1, 16, 10, 0),
        end: wibToEpochMin(2027, 1, 16, 10, 30),
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(validAdd.ok, true);
    assert.equal(store.modes.demo.state.version, 4);
    assert.equal(isUndoAvailable(store), false);

    const undoStore = makeCancelledDemoStore();
    applyOption(undoStore.store, undoStore.cancelResult.options[0], DEMO_REFERENCE_NOW);
    const vBeforeUndo = undoStore.store.modes.demo.state.version;
    undoLastApply(undoStore.store, DEMO_REFERENCE_NOW);
    assert.equal(undoStore.store.modes.demo.state.version, vBeforeUndo + 1);

    const clearByEdit = makeCancelledDemoStore();
    applyOption(clearByEdit.store, clearByEdit.cancelResult.options[0], DEMO_REFERENCE_NOW);
    editTask(clearByEdit.store, DEMO_IDS.REPORT_TASK, { name: 'Edited' }, DEMO_REFERENCE_NOW);
    assert.equal(isUndoAvailable(clearByEdit.store), false);

    const clearByCancel = makeCancelledDemoStore();
    applyOption(clearByCancel.store, clearByCancel.cancelResult.options[0], DEMO_REFERENCE_NOW);
    cancelSlot(clearByCancel.store, DEMO_IDS.SLOT_D, DEMO_REFERENCE_NOW);
    assert.equal(isUndoAvailable(clearByCancel.store), false);

    const clearByRestore = makeCancelledDemoStore();
    applyOption(clearByRestore.store, clearByRestore.cancelResult.options[0], DEMO_REFERENCE_NOW);
    restoreSlot(clearByRestore.store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(isUndoAvailable(clearByRestore.store), false);

    const clearByReset = makeCancelledDemoStore();
    applyOption(clearByReset.store, clearByReset.cancelResult.options[0], DEMO_REFERENCE_NOW);
    resetDemo(clearByReset.store);
    assert.equal(isUndoAvailable(clearByReset.store), false);
  });
});

describe('A23 · Mode switch clears preview and resetDemo isolates personal data', () => {
  test('switching modes clears preview and resetDemo restores Initial without touching personal', () => {
    const store = makeDemoStore();
    const personalNow = wibToEpochMin(2027, 1, 12, 9, 0);
    switchMode(store, 'personal');
    const addedTask = addTask(
      store,
      {
        name: 'Capstone Notes',
        due: wibToEpochMin(2027, 1, 20, 17, 0),
        remainingMinutes: 45,
        type: 'flexible',
        minimumSession: 15,
        priority: 'high',
      },
      personalNow
    );
    assert.equal(addedTask.ok, true);
    const personalSnapshot = cloneState(store.modes.personal.state);

    switchMode(store, 'demo');
    const cancelRes = cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    previewOption(store, cancelRes.options[0], DEMO_REFERENCE_NOW);
    assert.ok(store.modes.demo.preview);

    switchMode(store, 'personal');
    assert.equal(store.modes.demo.preview, null);
    assert.deepEqual(store.modes.personal.state, personalSnapshot);

    resetDemo(store);
    assert.deepEqual(store.modes.personal.state, personalSnapshot);
    assert.equal(store.modes.demo.undoBackup, null);
    assert.equal(store.modes.demo.preview, null);
    assert.equal(store.modes.demo.state.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'active');
    assert.equal(store.modes.demo.state.sessions.length, 3);
  });
});

describe('Q4, Q6 · Edit slot reservations, double cancel, and multi-task cancel diff', () => {
  test('Q4a: renaming overnight slot 23:00–00:00 keeps exact duration and both epochs', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 23, 0);
    const end = wibToEpochMin(2027, 1, 13, 0, 0);
    const added = addAvailability(store, { label: 'Late', start, end }, now);
    assert.equal(added.ok, true);

    const renamed = editSlot(store, added.slot.id, { label: 'Overnight Study', start, end }, now);
    assert.equal(renamed.ok, true);
    assert.equal(renamed.slot.start, start);
    assert.equal(renamed.slot.end, end);
    assert.equal(renamed.slot.end - renamed.slot.start, 60);
  });

  test('Q4b: trimming reserved 60m slot to 45m reports confirmation impact and releases lock cleanly', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const end = wibToEpochMin(2027, 1, 12, 11, 0);
    const task = addTask(
      store,
      { name: 'Exam', due: wibToEpochMin(2027, 1, 12, 18, 0), remainingMinutes: 60, type: 'single', priority: 'high' },
      now
    );
    const slot = addAvailability(store, { label: 'Block', start, end }, now);
    reserveSingleSession(store, task.task.id, slot.slot.id, now);

    const impact = inspectEditSlotImpact(store, slot.slot.id, { start, end: start + 45 }, now);
    assert.equal(impact.ok, true);
    assert.equal(impact.requiresConfirmation, true);
    assert.equal(impact.releasedReservation.minutes, 60);
    assert.equal(impact.releasedReservation.taskName, 'Exam');

    // Confirming with stale key fails without mutation
    const stale = editSlot(store, slot.slot.id, { start, end: start + 45 }, now, { confirmationKey: 'stale-key' });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'STALE_CONFIRMATION');
    assert.equal(store.modes.personal.state.slots.find((s) => s.id === slot.slot.id).reservationId !== null, true);

    // Confirming with valid key releases lock and keeps task at 60m
    const applied = editSlot(store, slot.slot.id, { start, end: start + 45 }, now, { confirmationKey: impact.confirmationKey });
    assert.equal(applied.ok, true);
    assert.equal(applied.releasedReservation.taskName, 'Exam');
    assert.equal(applied.state.slots.find((s) => s.id === slot.slot.id).reservationId, null);
    assert.equal(applied.state.tasks.find((t) => t.id === task.task.id).remainingMinutes, 60);
    assert.equal(validateSchedule(applied.state, now).shortfalls[task.task.id], 60);
  });

  test('Q6a: cancelling 45m slot containing X (30m) and Y (15m) aggregates lost/recovered per task', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const tx = addTask(store, { name: 'Task X', due: start + 120, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const ty = addTask(store, { name: 'Task Y', due: start + 120, remainingMinutes: 15, type: 'flexible', minimumSession: 15, priority: 'medium' }, now);
    const slot = addAvailability(store, { label: 'Shared', start, end: start + 45 }, now);

    const cancelled = cancelSlot(store, slot.slot.id, now);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.diff.byTask[tx.task.id].lostMinutes, 30);
    assert.equal(cancelled.diff.byTask[tx.task.id].recoveredMinutes, 0);
    assert.equal(cancelled.diff.byTask[tx.task.id].shortfallMinutes, 30);
    assert.equal(cancelled.diff.byTask[ty.task.id].lostMinutes, 15);
    assert.equal(cancelled.diff.byTask[ty.task.id].recoveredMinutes, 0);
    assert.equal(cancelled.diff.byTask[ty.task.id].shortfallMinutes, 15);
  });

  test('Q6b: double cancelSlot returns ALREADY_CANCELLED without bumping version or clearing preview/undo', () => {
    const { store, cancelResult } = makeCancelledDemoStore();
    const opt = cancelResult.options[0];
    previewOption(store, opt, DEMO_REFERENCE_NOW);
    const versionAfterPreview = store.modes.demo.state.version;

    const dup1 = cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(dup1.ok, false);
    assert.equal(dup1.code, 'ALREADY_CANCELLED');
    assert.equal(store.modes.demo.state.version, versionAfterPreview);
    assert.ok(store.modes.demo.preview);

    applyOption(store, opt, DEMO_REFERENCE_NOW);
    const versionAfterApply = store.modes.demo.state.version;
    const dup2 = cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(dup2.ok, false);
    assert.equal(dup2.code, 'ALREADY_CANCELLED');
    assert.equal(store.modes.demo.state.version, versionAfterApply);
    assert.equal(isUndoAvailable(store), true);
  });

  test('Q1 impact inspection distinguishes Single->Flexible and Flexible->Single', () => {
    const store = makeDemoStore();
    const impact = inspectEditTaskImpact(store, DEMO_IDS.REPORT_TASK, { type: 'single' }, DEMO_REFERENCE_NOW);
    assert.equal(impact.ok, true);
    assert.equal(impact.requiresConfirmation, true);
    assert.equal(impact.kind, 'flexible-to-single');
    assert.equal(impact.releasedAutoSessions.totalMinutes, 60);
  });
});
