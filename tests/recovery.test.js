import { describe, test, assert } from './test-harness.js';
import { cloneState, createModeState, createTask, createSlot, createSession } from '../js/state.js';
import { createDemoInitialState, DEMO_IDS } from '../js/demo.js';
import { DEMO_REFERENCE_NOW, wibToEpochMin } from '../js/engine/time.js';
import { cancelSlotInState } from '../js/engine/scheduling.js';
import {
  deduplicateAndRankOptions,
  findRecoveryOptions,
  simulateSingleMove,
} from '../js/engine/recovery.js';

describe('A13 · Single-move candidate eligibility and base immutability', () => {
  test('freezes base state and excludes higher-priority donors and locked slots', () => {
    const base = createDemoInitialState();
    cancelSlotInState(base, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const snapshot = cloneState(base);

    const options = findRecoveryOptions(base, DEMO_REFERENCE_NOW);
    assert.ok(options.length >= 1);
    assert.deepEqual(base, snapshot);

    const highDonorState = cloneState(base);
    highDonorState.tasks.find((t) => t.id === DEMO_IDS.REPORT_TASK).priority = 'medium';
    highDonorState.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).priority = 'high';
    assert.equal(findRecoveryOptions(highDonorState, DEMO_REFERENCE_NOW).length, 0);

    const lockedState = cloneState(base);
    const slotC = lockedState.slots.find((s) => s.id === DEMO_IDS.SLOT_C);
    slotC.reservationId = 'res-lock';
    slotC.reservedTaskId = DEMO_IDS.SLIDES_TASK;
    const sessC = lockedState.sessions.find((s) => s.id === DEMO_IDS.SESSION_SLIDES_C);
    sessC.allocationType = 'manual';
    sessC.reservationId = 'res-lock';
    assert.equal(findRecoveryOptions(lockedState, DEMO_REFERENCE_NOW).length, 0);
  });
});

describe('A14 · Demo single-move produces Slides C -> D and Report in C', () => {
  test('generates exact demo card title, reason, and slot placement', () => {
    const base = createDemoInitialState();
    cancelSlotInState(base, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);

    const options = findRecoveryOptions(base, DEMO_REFERENCE_NOW);
    assert.equal(options.length, 1);

    const opt = options[0];
    assert.equal(opt.fromSlotId, DEMO_IDS.SLOT_C);
    assert.equal(opt.toSlotId, DEMO_IDS.SLOT_D);
    assert.equal(opt.recoveredMinutes, 30);
    assert.equal(opt.title, 'Move Slides to Friday and recover 30 min for Report.');
    assert.equal(
      opt.reason,
      'Friday is too late for Report, but Slides can finish at 14:30 before its 17:00 deadline.'
    );
    assert.equal(opt.shortfallsAfter[DEMO_IDS.REPORT_TASK], 0);
    assert.equal(opt.shortfallsAfter[DEMO_IDS.SLIDES_TASK], 0);

    const reportC = opt.resultingState.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C);
    const slidesD = opt.resultingState.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_D);
    assert.equal(reportC.taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(slidesD.taskId, DEMO_IDS.SLIDES_TASK);
  });
});

describe('A15 · Rejection of donor split, regression, and late destination', () => {
  test('rejects moves that split donor, miss donor deadline, or regress another task', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const sC = wibToEpochMin(2027, 1, 14, 16, 0);
    const sD = wibToEpochMin(2027, 1, 15, 14, 0);

    const lateState = createDemoInitialState();
    cancelSlotInState(lateState, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    lateState.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).due = wibToEpochMin(2027, 1, 15, 14, 29);
    assert.equal(findRecoveryOptions(lateState, DEMO_REFERENCE_NOW).length, 0);

    const shortGapState = createModeState('personal', {
      tasks: [
        createTask({ id: 't-target', name: 'Report', due: sC + 60, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
        createTask({ id: 't-donor', name: 'Slides', due: sD + 60, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium', order: 2 }),
      ],
      slots: [
        createSlot({ id: 'slot-c', label: 'C', start: sC, end: sC + 30, status: 'active' }),
        createSlot({ id: 'slot-d1', label: 'D1', start: sD, end: sD + 15, status: 'active' }),
        createSlot({ id: 'slot-d2', label: 'D2', start: sD + 30, end: sD + 45, status: 'active' }),
      ],
      sessions: [
        createSession({ id: 'sess-donor', taskId: 't-donor', slotId: 'slot-c', start: sC, end: sC + 30, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
      ],
    });
    assert.equal(findRecoveryOptions(shortGapState, refNow).length, 0);

    const exactDeadlineState = createDemoInitialState();
    cancelSlotInState(exactDeadlineState, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    exactDeadlineState.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).due = wibToEpochMin(2027, 1, 15, 14, 30);
    const exactOpts = findRecoveryOptions(exactDeadlineState, DEMO_REFERENCE_NOW);
    assert.equal(exactOpts.length, 1);

    const regressAttempt = simulateSingleMove(
      lateState,
      {
        targetTaskId: DEMO_IDS.REPORT_TASK,
        donorSessionId: DEMO_IDS.SESSION_SLIDES_C,
        toSlotId: DEMO_IDS.SLOT_D,
        toStart: sD,
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(regressAttempt.ok, false);
  });
});

describe('A16 · Deduplication, deterministic sorting, and 2-option cap', () => {
  test('deduplicates 3 unique + 1 duplicate and returns top 2 consistently', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const sC = wibToEpochMin(2027, 1, 14, 16, 0);
    const base = createModeState('personal', {
      tasks: [
        createTask({ id: 't-report', name: 'Report', due: wibToEpochMin(2027, 1, 14, 17, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
        createTask({ id: 't-slides', name: 'Slides', due: wibToEpochMin(2027, 1, 16, 17, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium', order: 2 }),
      ],
      slots: [
        createSlot({ id: 'slot-c', label: 'C', start: sC, end: sC + 30, status: 'active' }),
        createSlot({ id: 'slot-far', label: 'D3', start: wibToEpochMin(2027, 1, 16, 10, 0), end: wibToEpochMin(2027, 1, 16, 10, 30), status: 'active' }),
        createSlot({ id: 'slot-mid', label: 'D2', start: wibToEpochMin(2027, 1, 15, 16, 0), end: wibToEpochMin(2027, 1, 15, 16, 30), status: 'active' }),
        createSlot({ id: 'slot-near', label: 'D1', start: wibToEpochMin(2027, 1, 15, 10, 0), end: wibToEpochMin(2027, 1, 15, 10, 30), status: 'active' }),
      ],
      sessions: [
        createSession({ id: 'sess-slides', taskId: 't-slides', slotId: 'slot-c', start: sC, end: sC + 30, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
      ],
    });

    const first = findRecoveryOptions(base, refNow);
    const second = findRecoveryOptions(base, refNow);
    assert.equal(first.length, 2);
    assert.deepEqual(first.map((o) => o.id), second.map((o) => o.id));
    assert.equal(first[0].toSlotId, 'slot-near');
    assert.equal(first[1].toSlotId, 'slot-mid');

    const ranked = deduplicateAndRankOptions([
      { id: 'opt-c', targetTaskId: 't-1', recoveredMinutes: 15, startDeltaMinutes: 60, expectedScheduleSignature: 'sig-c' },
      { id: 'opt-dup', targetTaskId: 't-1', recoveredMinutes: 30, startDeltaMinutes: 120, expectedScheduleSignature: 'sig-a' },
      { id: 'opt-b', targetTaskId: 't-1', recoveredMinutes: 30, startDeltaMinutes: 240, expectedScheduleSignature: 'sig-b' },
      { id: 'opt-a', targetTaskId: 't-1', recoveredMinutes: 30, startDeltaMinutes: 120, expectedScheduleSignature: 'sig-a' },
    ]);
    assert.equal(ranked.length, 2);
    assert.deepEqual(ranked.map((o) => o.expectedScheduleSignature), ['sig-a', 'sig-b']);
  });
});

describe('Q2b · Recovery options remain available when another slot has a past manual session', () => {
  test('normalizes elapsed manual lock without throwing SESSION_IN_PAST and preserves independent recovery option', () => {
    const refNow = wibToEpochMin(2027, 1, 14, 15, 0);
    const base = createDemoInitialState();
    cancelSlotInState(base, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const pastStart = wibToEpochMin(2027, 1, 12, 10, 0);
    base.tasks.push(
      createTask({
        id: 't-past-single',
        name: 'Past Drill',
        due: wibToEpochMin(2027, 1, 15, 18, 0),
        remainingMinutes: 30,
        type: 'single',
        priority: 'high',
        order: 3,
      })
    );
    base.slots.push(
      createSlot({
        id: 'slot-past',
        label: 'Past',
        start: pastStart,
        end: pastStart + 30,
        status: 'active',
        reservationId: 'res-past',
        reservedTaskId: 't-past-single',
      })
    );
    base.sessions.push(
      createSession({
        id: 'sess-past',
        taskId: 't-past-single',
        slotId: 'slot-past',
        start: pastStart,
        end: pastStart + 30,
        allocationType: 'manual',
        reservationId: 'res-past',
        allocationStatus: 'scheduled',
      })
    );

    const options = findRecoveryOptions(base, refNow);
    assert.equal(options.length, 1);
    assert.equal(options[0].fromSlotId, DEMO_IDS.SLOT_C);
    assert.equal(options[0].toSlotId, DEMO_IDS.SLOT_D);
  });
});
