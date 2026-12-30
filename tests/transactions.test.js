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
  editTask,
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
