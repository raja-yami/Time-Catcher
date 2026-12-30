import { describe, test, assert } from './test-harness.js';
import {
  DEMO_REFERENCE_NOW_ISO,
  DEMO_REFERENCE_NOW,
  isoToEpochMin,
  wibToEpochMin,
  getLiveReferenceNow,
  getEffectiveReferenceNow,
  formatWibTime,
  formatWibTimeWithZone,
  formatWibShortDate,
  formatWibSlotDate,
  formatWibDayName,
  formatDemoClockBanner,
  formatWibRange,
} from '../js/engine/time.js';
import {
  mergeSessions,
  computeFreeGaps,
  computeCapacitySummary,
  fillShortfalls,
  computeScheduleDiff,
  removeSlotSessions,
  cancelSlotInState,
  editTaskInState,
  normalizeTimeInState,
  getBlockedIntervals,
  getReservationReviewItems,
  reserveSingleSessionInState,
} from '../js/engine/scheduling.js';
import {
  intervalsOverlap,
  getEffectiveSlotWindow,
  validateTaskInput,
  validateSlotInput,
  validateSchedule,
} from '../js/engine/validation.js';
import { createDemoInitialState, DEMO_IDS } from '../js/demo.js';
import {
  PRIORITY_RANK,
  cloneState,
  createTask,
  createSlot,
  createSession,
  createModeState,
  createAppStore,
} from '../js/state.js';

describe('A02 · Models and state isolation', () => {
  test('priority ranking orders High > Medium > Low', () => {
    assert.ok(PRIORITY_RANK.high > PRIORITY_RANK.medium);
    assert.ok(PRIORITY_RANK.medium > PRIORITY_RANK.low);
  });

  test('cloneState isolates mutations from source and sibling mode', () => {
    const sourceTask = createTask({
      id: 'task-1',
      name: 'Report',
      due: 1000,
      remainingMinutes: 60,
      type: 'flexible',
      minimumSession: 15,
      priority: 'high',
      order: 1,
    });
    const sourceSlot = createSlot({
      id: 'slot-1',
      label: 'A',
      start: 800,
      end: 845,
      status: 'active',
    });
    const sourceSession = createSession({
      id: 'sess-1',
      taskId: 'task-1',
      slotId: 'slot-1',
      start: 800,
      end: 845,
      allocationType: 'automatic',
      reservationId: null,
      allocationStatus: 'scheduled',
    });

    const demoState = createModeState('demo', {
      tasks: [sourceTask],
      slots: [sourceSlot],
      sessions: [sourceSession],
    });
    const personalState = createModeState('personal', {
      tasks: [sourceTask],
      slots: [sourceSlot],
      sessions: [sourceSession],
    });

    const store = createAppStore({ demoState, personalState });
    const snapshot = cloneState(store.modes.demo.state);
    snapshot.tasks[0].name = 'Mutated';
    snapshot.slots[0].status = 'cancelled';
    snapshot.sessions[0].fragments[0].origin = 'moved';

    assert.equal(sourceTask.name, 'Report');
    assert.equal(sourceSlot.status, 'active');
    assert.equal(store.modes.demo.state.tasks[0].name, 'Report');
    assert.equal(store.modes.demo.state.slots[0].status, 'active');
    assert.equal(store.modes.demo.state.sessions[0].fragments[0].origin, 'initial');
    assert.equal(store.modes.personal.state.tasks[0].name, 'Report');
    assert.equal(store.modes.personal.state.slots[0].status, 'active');
    assert.equal(store.modes.demo.preview, null);
    assert.equal(store.modes.demo.undoBackup, null);
  });

  test('single session task clears minimumSession to null', () => {
    const singleTask = createTask({
      id: 'task-single',
      name: 'Exam Drill',
      due: 2000,
      remainingMinutes: 45,
      type: 'single',
      minimumSession: 15,
      priority: 'high',
      order: 2,
    });
    assert.equal(singleTask.type, 'single');
    assert.equal(singleTask.minimumSession, null);
  });
});

describe('A03 · Reference clock and WIB formatting', () => {
  test('locks demo referenceNow and formats 2027-01-11T01:00:00Z as 08:00 WIB', () => {
    assert.equal(DEMO_REFERENCE_NOW_ISO, '2027-01-11T01:00:00Z');
    assert.equal(DEMO_REFERENCE_NOW, wibToEpochMin(2027, 1, 11, 8, 0));
    assert.equal(formatWibTime(DEMO_REFERENCE_NOW), '08:00');
    assert.equal(formatWibTimeWithZone(DEMO_REFERENCE_NOW), '08:00 WIB');
    assert.equal(formatWibShortDate(DEMO_REFERENCE_NOW), 'Mon, Jan 11, 2027');
    assert.equal(
      formatDemoClockBanner(DEMO_REFERENCE_NOW),
      'Demo · Mon, Jan 11, 2027 · 08:00 WIB'
    );
    assert.equal(getEffectiveReferenceNow('demo', isoToEpochMin('2027-01-30T12:00:00Z')), DEMO_REFERENCE_NOW);
  });

  test('My schedule floors live device clock to whole minutes', () => {
    const sampleDate = new Date('2027-01-12T03:45:59.999Z');
    const floored = getLiveReferenceNow(sampleDate);
    assert.equal(Number.isInteger(floored), true);
    assert.equal(floored, isoToEpochMin('2027-01-12T03:45:00Z'));
    assert.equal(getEffectiveReferenceNow('personal', sampleDate), floored);
    assert.equal(formatWibSlotDate(wibToEpochMin(2027, 1, 13, 19, 0)), 'Wed, Jan 13');
    assert.equal(formatWibDayName(wibToEpochMin(2027, 1, 15, 14, 0)), 'Friday');
    assert.equal(
      formatWibRange(wibToEpochMin(2027, 1, 14, 15, 0), wibToEpochMin(2027, 1, 14, 15, 30)),
      '15:00–15:30'
    );
  });
});

describe('A04 · Demo initial schedule', () => {
  test('loads exact Initial table without reallocating', () => {
    const state = createDemoInitialState();
    assert.equal(state.mode, 'demo');
    assert.equal(state.tasks.length, 2);
    assert.equal(state.slots.length, 4);
    assert.equal(state.sessions.length, 3);

    const reportSessions = state.sessions.filter((s) => s.taskId === DEMO_IDS.REPORT_TASK);
    const slidesSessions = state.sessions.filter((s) => s.taskId === DEMO_IDS.SLIDES_TASK);
    const reportMinutes = reportSessions.reduce((sum, s) => sum + (s.end - s.start), 0);
    const slidesMinutes = slidesSessions.reduce((sum, s) => sum + (s.end - s.start), 0);

    assert.equal(reportMinutes, 60);
    assert.equal(slidesMinutes, 30);

    const reportB = reportSessions.find((s) => s.slotId === DEMO_IDS.SLOT_B);
    assert.ok(reportB);
    assert.equal(formatWibRange(reportB.start, reportB.end), '15:00–15:15');
    assert.equal(reportB.allocationType, 'automatic');

    const slidesC = slidesSessions.find((s) => s.slotId === DEMO_IDS.SLOT_C);
    assert.ok(slidesC);
    assert.equal(formatWibRange(slidesC.start, slidesC.end), '16:00–16:30');
    assert.equal(slidesC.allocationType, 'automatic');

    const slotDSessions = state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_D);
    assert.equal(slotDSessions.length, 0);

    const copy = createDemoInitialState();
    copy.tasks[0].name = 'Changed';
    assert.equal(state.tasks[0].name, 'Report');
  });
});

describe('A05 · Whole minutes and half-open intervals [start, end)', () => {
  test('accepts touching slots and rejects 1-minute overlap', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const baseStart = wibToEpochMin(2027, 1, 12, 10, 0);
    const existing = [
      createSlot({ id: 'slot-1', label: 'S1', start: baseStart, end: baseStart + 30, status: 'active' }),
    ];

    assert.equal(intervalsOverlap(baseStart, baseStart + 30, baseStart + 30, baseStart + 60), false);
    assert.equal(intervalsOverlap(baseStart, baseStart + 30, baseStart + 29, baseStart + 60), true);

    const touching = validateSlotInput({ start: baseStart + 30, end: baseStart + 60 }, existing, refNow);
    assert.equal(touching.valid, true);

    const overlapOneMin = validateSlotInput({ start: baseStart + 29, end: baseStart + 60 }, existing, refNow);
    assert.equal(overlapOneMin.valid, false);
    assert.equal(overlapOneMin.errors[0].code, 'RESTORE_OVERLAP');

    const fractional = validateSlotInput({ start: baseStart + 30.5, end: baseStart + 60 }, existing, refNow);
    assert.equal(fractional.valid, false);

    const badTask = validateTaskInput({
      name: 'Notes',
      due: baseStart + 120,
      remainingMinutes: 30.5,
      type: 'flexible',
      minimumSession: 15,
      priority: 'low',
    });
    assert.equal(badTask.valid, false);
  });

  test('clips slot availability before referenceNow without altering task estimate', () => {
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const end = wibToEpochMin(2027, 1, 12, 11, 0);
    const slot = createSlot({ id: 'slot-clip', label: 'Clip', start, end, status: 'active' });
    const nowMid = wibToEpochMin(2027, 1, 12, 10, 20);
    const nowEnd = wibToEpochMin(2027, 1, 12, 11, 0);

    assert.deepEqual(getEffectiveSlotWindow(slot, nowMid), { start: nowMid, end });
    assert.equal(getEffectiveSlotWindow(slot, nowEnd), null);
  });
});

describe('A06 · Cancel slot removes only that slot before refill', () => {
  test('cancelling A drops Report A and leaves Report 15m in B and Slides 30m in C', () => {
    const state = createDemoInitialState();
    const before = cloneState(state);
    removeSlotSessions(state, DEMO_IDS.SLOT_A);

    const slotA = state.slots.find((s) => s.id === DEMO_IDS.SLOT_A);
    assert.equal(slotA.status, 'cancelled');

    const reportMinutes = state.sessions
      .filter((s) => s.taskId === DEMO_IDS.REPORT_TASK)
      .reduce((sum, s) => sum + (s.end - s.start), 0);
    const slidesC = state.sessions.find((s) => s.slotId === DEMO_IDS.SLOT_C);

    assert.equal(reportMinutes, 15);
    assert.ok(slidesC);
    assert.equal(slidesC.taskId, DEMO_IDS.SLIDES_TASK);
    assert.equal(slidesC.end - slidesC.start, 30);
    assert.equal(before.slots.find((s) => s.id === DEMO_IDS.SLOT_A).status, 'active');
  });
});

describe('A07 · Deterministic flexible refill ordering', () => {
  test('orders by due asc, priority desc, order asc without shifting existing sessions or locks', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const dueEarly = wibToEpochMin(2027, 1, 12, 18, 0);
    const dueLate = wibToEpochMin(2027, 1, 13, 18, 0);
    const s1Start = wibToEpochMin(2027, 1, 12, 9, 0);
    const s2Start = wibToEpochMin(2027, 1, 12, 10, 0);
    const sLockStart = wibToEpochMin(2027, 1, 12, 11, 0);

    const state = createModeState('personal', {
      tasks: [
        createTask({ id: 't-late-high', name: 'Late High', due: dueLate, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
        createTask({ id: 't-early-med', name: 'Early Med', due: dueEarly, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium', order: 2 }),
        createTask({ id: 't-early-high-2', name: 'Early High 2', due: dueEarly, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 4 }),
        createTask({ id: 't-early-high-1', name: 'Early High 1', due: dueEarly, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 3 }),
        createTask({ id: 't-locked', name: 'Locked', due: dueLate, remainingMinutes: 30, type: 'single', priority: 'high', order: 5 }),
      ],
      slots: [
        createSlot({ id: 'slot-1', label: 'S1', start: s1Start, end: s1Start + 30, status: 'active' }),
        createSlot({ id: 'slot-2', label: 'S2', start: s2Start, end: s2Start + 30, status: 'active' }),
        createSlot({ id: 'slot-lock', label: 'SL', start: sLockStart, end: sLockStart + 30, status: 'active', reservationId: 'res-1', reservedTaskId: 't-locked' }),
      ],
      sessions: [
        createSession({ id: 'sess-lock', taskId: 't-locked', slotId: 'slot-lock', start: sLockStart, end: sLockStart + 30, allocationType: 'manual', reservationId: 'res-1', allocationStatus: 'scheduled' }),
      ],
    });

    fillShortfalls(state, refNow);

    const s1 = state.sessions.find((s) => s.slotId === 'slot-1');
    const s2 = state.sessions.find((s) => s.slotId === 'slot-2');
    const sLock = state.sessions.find((s) => s.slotId === 'slot-lock');

    assert.equal(s1.taskId, 't-early-high-1');
    assert.equal(s2.taskId, 't-early-high-2');
    assert.equal(sLock.taskId, 't-locked');
    assert.equal(sLock.reservationId, 'res-1');
    assert.equal(sLock.start, sLockStart);
    assert.equal(computeFreeGaps(state, refNow).length, 0);
  });
});

describe('A08 · Touch-merge and fragment provenance', () => {
  test('allows sub-minimum 5-minute fragment touching a 15-minute session (15 + 5 -> 20)', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-1',
          name: 'Essay',
          due: wibToEpochMin(2027, 1, 12, 12, 0),
          remainingMinutes: 20,
          type: 'flexible',
          minimumSession: 15,
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [
        createSlot({ id: 'slot-1', label: 'S1', start, end: start + 30, status: 'active' }),
      ],
      sessions: [
        createSession({
          id: 'sess-1',
          taskId: 't-1',
          slotId: 'slot-1',
          start,
          end: start + 15,
          allocationType: 'automatic',
          reservationId: null,
          allocationStatus: 'scheduled',
        }),
      ],
    });

    fillShortfalls(state, refNow);
    assert.equal(state.sessions.length, 1);
    assert.equal(state.sessions[0].start, start);
    assert.equal(state.sessions[0].end, start + 20);
    assert.equal(state.sessions[0].fragments.length, 2);
    assert.equal(state.sessions[0].fragments[0].origin, 'initial');
    assert.equal(state.sessions[0].fragments[1].origin, 'added');
  });

  test('keeps sessions separate across gap, slot boundary, task, type, reservation, or status', () => {
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const base = createSession({
      id: 's-a',
      taskId: 't-1',
      slotId: 'slot-1',
      start,
      end: start + 15,
      allocationType: 'automatic',
      reservationId: null,
      allocationStatus: 'scheduled',
    });

    const cases = [
      { ...base, id: 's-gap', start: start + 16, end: start + 31 },
      { ...base, id: 's-slot', slotId: 'slot-2', start: start + 15, end: start + 30 },
      { ...base, id: 's-task', taskId: 't-2', start: start + 15, end: start + 30 },
      { ...base, id: 's-type', allocationType: 'manual', reservationId: 'res-1', start: start + 15, end: start + 30 },
      { ...base, id: 's-status', allocationStatus: 'review', start: start + 15, end: start + 30 },
    ];

    for (const right of cases) {
      const merged = mergeSessions([base, right]);
      assert.equal(merged.length, 2, `Should not merge with ${right.id}`);
    }
  });
});

describe('A09 · Post-merge validation and shortfall accounting', () => {
  test('keeps old session when standalone 5m fragment fails minimum and rejects negative shortfall', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-1',
          name: 'Reading',
          due: wibToEpochMin(2027, 1, 12, 14, 0),
          remainingMinutes: 25,
          type: 'flexible',
          minimumSession: 15,
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [
        createSlot({ id: 'slot-1', label: 'S1', start, end: start + 15, status: 'active' }),
        createSlot({ id: 'slot-2', label: 'S2', start: start + 30, end: start + 40, status: 'active' }),
      ],
      sessions: [
        createSession({
          id: 'sess-1',
          taskId: 't-1',
          slotId: 'slot-1',
          start,
          end: start + 15,
          allocationType: 'automatic',
          reservationId: null,
          allocationStatus: 'scheduled',
        }),
      ],
    });

    fillShortfalls(state, refNow);
    const check = validateSchedule(state, refNow);
    assert.equal(check.valid, true);
    assert.equal(state.sessions.length, 1);
    assert.equal(check.shortfalls['t-1'], 10);

    const overScheduled = cloneState(state);
    overScheduled.slots.push(
      createSlot({ id: 'slot-3', label: 'S3', start: start + 60, end: start + 90, status: 'active' })
    );
    overScheduled.sessions.push(
      createSession({
        id: 'sess-over',
        taskId: 't-1',
        slotId: 'slot-3',
        start: start + 60,
        end: start + 90,
        allocationType: 'automatic',
        reservationId: null,
        allocationStatus: 'scheduled',
      })
    );
    const invalidCheck = validateSchedule(overScheduled, refNow);
    assert.equal(invalidCheck.valid, false);
    assert.ok(invalidCheck.errors.some((e) => e.code === 'NEGATIVE_SHORTFALL'));
  });
});

describe('A10 · Full demo cancel A flow', () => {
  test('B becomes one Report 15:00–15:30 Extended · +15 min with 45 lost, 15 recovered, 30 shortfall', () => {
    const state = createDemoInitialState();
    cancelSlotInState(state, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);

    const check = validateSchedule(state, DEMO_REFERENCE_NOW);
    assert.equal(check.valid, true);
    assert.equal(check.shortfalls[DEMO_IDS.REPORT_TASK], 30);
    assert.equal(check.shortfalls[DEMO_IDS.SLIDES_TASK], 0);

    const reportInB = state.sessions.filter((s) => s.slotId === DEMO_IDS.SLOT_B);
    assert.equal(reportInB.length, 1);
    assert.equal(reportInB[0].taskId, DEMO_IDS.REPORT_TASK);
    assert.equal(formatWibRange(reportInB[0].start, reportInB[0].end), '15:00–15:30');

    const reportDiff = state.lastDiff.byTask[DEMO_IDS.REPORT_TASK];
    assert.equal(reportDiff.lostMinutes, 45);
    assert.equal(reportDiff.recoveredMinutes, 15);
    assert.equal(reportDiff.shortfallMinutes, 30);

    const slidesDiff = state.lastDiff.byTask[DEMO_IDS.SLIDES_TASK];
    assert.equal(slidesDiff.shortfallMinutes, 0);

    const extChange = state.lastDiff.sessionChanges.find((c) => c.slotId === DEMO_IDS.SLOT_B);
    assert.ok(extChange);
    assert.equal(extChange.type, 'Extended');
    assert.equal(extChange.label, 'Extended · +15 min');
    assert.equal(state.lastDiff.sessionChanges.length, 1);
  });
});

describe('A11 · Edit task trims deadline and excess from latest session', () => {
  test('reduces 60 -> 30 with 45 scheduled (30 + 15) to 30 and shortfall 0 without touching others', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const s1 = wibToEpochMin(2027, 1, 12, 10, 0);
    const s2 = wibToEpochMin(2027, 1, 12, 11, 0);
    const sOther = wibToEpochMin(2027, 1, 12, 12, 0);

    const state = createModeState('personal', {
      tasks: [
        createTask({ id: 't-main', name: 'Draft', due: wibToEpochMin(2027, 1, 12, 18, 0), remainingMinutes: 60, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
        createTask({ id: 't-other', name: 'Quiz', due: wibToEpochMin(2027, 1, 12, 18, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'low', order: 2 }),
      ],
      slots: [
        createSlot({ id: 'slot-1', label: 'S1', start: s1, end: s1 + 30, status: 'active' }),
        createSlot({ id: 'slot-2', label: 'S2', start: s2, end: s2 + 15, status: 'active' }),
        createSlot({ id: 'slot-other', label: 'SO', start: sOther, end: sOther + 30, status: 'active' }),
      ],
      sessions: [
        createSession({ id: 'sess-1', taskId: 't-main', slotId: 'slot-1', start: s1, end: s1 + 30, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
        createSession({ id: 'sess-2', taskId: 't-main', slotId: 'slot-2', start: s2, end: s2 + 15, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
        createSession({ id: 'sess-other', taskId: 't-other', slotId: 'slot-other', start: sOther, end: sOther + 30, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
      ],
    });

    const result = editTaskInState(state, 't-main', { remainingMinutes: 30 }, refNow);
    assert.equal(result.ok, true);

    const check = validateSchedule(state, refNow);
    assert.equal(check.valid, true);
    assert.equal(check.scheduledByTask['t-main'], 30);
    assert.equal(check.shortfalls['t-main'], 0);
    assert.equal(check.scheduledByTask['t-other'], 30);
    assert.equal(state.sessions.find((s) => s.id === 'sess-other').start, sOther);
  });

  test('releases trimmed tail fragment failing minimum after merge (25 + 20 -> 25)', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const s1 = wibToEpochMin(2027, 1, 12, 10, 0);
    const s2 = wibToEpochMin(2027, 1, 12, 11, 0);

    const state = createModeState('personal', {
      tasks: [
        createTask({ id: 't-main', name: 'Draft', due: wibToEpochMin(2027, 1, 12, 18, 0), remainingMinutes: 60, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
      ],
      slots: [
        createSlot({ id: 'slot-1', label: 'S1', start: s1, end: s1 + 25, status: 'active' }),
        createSlot({ id: 'slot-2', label: 'S2', start: s2, end: s2 + 20, status: 'active' }),
      ],
      sessions: [
        createSession({ id: 'sess-1', taskId: 't-main', slotId: 'slot-1', start: s1, end: s1 + 25, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
        createSession({ id: 'sess-2', taskId: 't-main', slotId: 'slot-2', start: s2, end: s2 + 20, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }),
      ],
    });

    editTaskInState(state, 't-main', { remainingMinutes: 30 }, refNow);
    const check = validateSchedule(state, refNow);
    assert.equal(check.valid, true);
    assert.equal(check.scheduledByTask['t-main'], 25);
    assert.equal(check.shortfalls['t-main'], 5);
  });

  test('advancing deadline clips past due and drops fragment below minimum', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 15, 0);

    const stateKeep = createModeState('personal', {
      tasks: [
        createTask({ id: 't-1', name: 'Lab', due: wibToEpochMin(2027, 1, 12, 17, 0), remainingMinutes: 45, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
      ],
      slots: [createSlot({ id: 'slot-1', label: 'S1', start, end: start + 45, status: 'active' })],
      sessions: [createSession({ id: 'sess-1', taskId: 't-1', slotId: 'slot-1', start, end: start + 45, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' })],
    });
    editTaskInState(stateKeep, 't-1', { due: wibToEpochMin(2027, 1, 12, 15, 25) }, refNow);
    assert.equal(stateKeep.sessions.length, 1);
    assert.equal(stateKeep.sessions[0].end - stateKeep.sessions[0].start, 25);

    const stateDrop = cloneState(stateKeep);
    editTaskInState(stateDrop, 't-1', { due: wibToEpochMin(2027, 1, 12, 15, 10) }, refNow);
    assert.equal(stateDrop.sessions.length, 0);
    assert.equal(validateSchedule(stateDrop, refNow).shortfalls['t-1'], 45);
  });
});

describe('A12 · Single session manual reservation and review on cancel', () => {
  test('reserves single session manually and flags reservationNeedsReview without auto-moving', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const s1 = wibToEpochMin(2027, 1, 12, 10, 0);
    const s2 = wibToEpochMin(2027, 1, 12, 12, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-single',
          name: 'Timed Exam',
          due: wibToEpochMin(2027, 1, 12, 18, 0),
          remainingMinutes: 45,
          type: 'single',
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [
        createSlot({ id: 'slot-short', label: 'Short', start: s1, end: s1 + 30, status: 'active' }),
        createSlot({ id: 'slot-fit', label: 'Fit', start: s2, end: s2 + 45, status: 'active' }),
        createSlot({ id: 'slot-backup', label: 'Backup', start: s2 + 60, end: s2 + 105, status: 'active' }),
      ],
      sessions: [],
    });

    const tooShort = reserveSingleSessionInState(state, 't-single', 'slot-short', refNow);
    assert.equal(tooShort.ok, false);

    const reserved = reserveSingleSessionInState(state, 't-single', 'slot-fit', refNow);
    assert.equal(reserved.ok, true);
    const fitSlot = state.slots.find((s) => s.id === 'slot-fit');
    assert.equal(fitSlot.reservationId, reserved.reservationId);
    assert.equal(validateSchedule(state, refNow).valid, true);

    cancelSlotInState(state, 'slot-fit', refNow);
    assert.equal(fitSlot.status, 'cancelled');
    assert.equal(fitSlot.reservationNeedsReview, true);
    assert.equal(state.sessions.length, 0);
    assert.equal(validateSchedule(state, refNow).shortfalls['t-single'], 45);
  });
});

describe('Q1, Q2, U4 · Repair audit regressions', () => {
  test('Q1a: switching Single 60m reserved task to Flexible 30m clears lock and prevents NEGATIVE_SHORTFALL', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const s1 = wibToEpochMin(2027, 1, 12, 10, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-single',
          name: 'Mock Exam',
          due: wibToEpochMin(2027, 1, 13, 18, 0),
          remainingMinutes: 60,
          type: 'single',
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [createSlot({ id: 'slot-1', label: 'A', start: s1, end: s1 + 60, status: 'active' })],
      sessions: [],
    });

    const reserved = reserveSingleSessionInState(state, 't-single', 'slot-1', refNow);
    assert.equal(reserved.ok, true);

    const switched = editTaskInState(
      state,
      't-single',
      { type: 'flexible', remainingMinutes: 30, minimumSession: 15 },
      refNow
    );
    assert.equal(switched.ok, true);
    const slot = state.slots.find((s) => s.id === 'slot-1');
    assert.equal(slot.reservationId, null);
    assert.equal(slot.reservedTaskId, null);
    assert.equal(slot.reservationNeedsReview, false);

    const check = validateSchedule(state, refNow);
    assert.equal(check.valid, true);
    assert.ok(check.scheduledByTask['t-single'] <= 30);
    assert.equal(check.errors.some((e) => e.code === 'NEGATIVE_SHORTFALL'), false);
    assert.equal(state.sessions.every((s) => s.allocationType === 'automatic' && s.reservationId === null), true);
  });

  test('Q1b: switching Flexible 60m (2×30m) to Single removes all auto sessions and allows single 60m reserve', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const s1 = wibToEpochMin(2027, 1, 12, 10, 0);
    const s2 = wibToEpochMin(2027, 1, 12, 12, 0);
    const s60 = wibToEpochMin(2027, 1, 12, 15, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-flex',
          name: 'Essay',
          due: wibToEpochMin(2027, 1, 13, 18, 0),
          remainingMinutes: 60,
          type: 'flexible',
          minimumSession: 15,
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [
        createSlot({ id: 's1', label: 'A', start: s1, end: s1 + 30, status: 'active' }),
        createSlot({ id: 's2', label: 'B', start: s2, end: s2 + 30, status: 'active' }),
        createSlot({ id: 's60', label: 'C', start: s60, end: s60 + 60, status: 'active' }),
      ],
      sessions: [],
    });

    fillShortfalls(state, refNow);
    assert.equal(state.sessions.length, 2);

    const switched = editTaskInState(state, 't-flex', { type: 'single' }, refNow);
    assert.equal(switched.ok, true);
    const task = state.tasks.find((t) => t.id === 't-flex');
    assert.equal(task.minimumSession, null);
    assert.equal(task.remainingMinutes, 60);
    assert.equal(state.sessions.filter((s) => s.taskId === 't-flex').length, 0);
    assert.equal(validateSchedule(state, refNow).valid, true);

    const res = reserveSingleSessionInState(state, 't-flex', 's60', refNow);
    assert.equal(res.ok, true);
    assert.equal(validateSchedule(state, refNow).valid, true);
  });

  test('Q2a: manual reservation at start === now stays valid; past start releases lock, flags review, and blocks slot', () => {
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    const end = wibToEpochMin(2027, 1, 12, 11, 0);
    const makeBase = () => {
      const s = createModeState('personal', {
        tasks: [
          createTask({
            id: 't-single',
            name: 'Lab Exam',
            due: wibToEpochMin(2027, 1, 12, 18, 0),
            remainingMinutes: 60,
            type: 'single',
            priority: 'high',
            order: 1,
          }),
          createTask({
            id: 't-flex',
            name: 'Reading',
            due: wibToEpochMin(2027, 1, 12, 18, 0),
            remainingMinutes: 30,
            type: 'flexible',
            minimumSession: 15,
            priority: 'low',
            order: 2,
          }),
        ],
        slots: [
          createSlot({ id: 'slot-m', label: 'M', start, end, status: 'active' }),
        ],
        sessions: [],
      });
      reserveSingleSessionInState(s, 't-single', 'slot-m', wibToEpochMin(2027, 1, 12, 9, 0));
      return s;
    };

    const atStart = makeBase();
    normalizeTimeInState(atStart, start);
    assert.equal(validateSchedule(atStart, start).valid, true);
    assert.equal(atStart.sessions.length, 1);
    assert.equal(atStart.slots[0].reservationId !== null, true);

    const inProgress = makeBase();
    const now1001 = wibToEpochMin(2027, 1, 12, 10, 1);
    normalizeTimeInState(inProgress, now1001);
    assert.equal(validateSchedule(inProgress, now1001).valid, true);
    assert.equal(inProgress.sessions.length, 0);
    assert.equal(inProgress.slots[0].reservationId, null);
    assert.equal(inProgress.slots[0].reservationNeedsReview, true);
    assert.equal(inProgress.tasks.find((t) => t.id === 't-single').remainingMinutes, 60);
    assert.equal(getBlockedIntervals(inProgress, now1001).length, 1);
    fillShortfalls(inProgress, now1001);
    assert.equal(inProgress.sessions.length, 0);
    const reviewItems = getReservationReviewItems(inProgress, now1001);
    assert.equal(reviewItems.length, 1);
    assert.equal(reviewItems[0].isInProgress, true);

    const ended = makeBase();
    normalizeTimeInState(ended, end);
    assert.equal(validateSchedule(ended, end).valid, true);
    assert.equal(ended.slots[0].reservationNeedsReview, true);
    assert.equal(getBlockedIntervals(ended, end).length, 0);
  });

  test('U4a: capacity summary unions free gaps clipped to nearest upcoming deadline', () => {
    const refNow = wibToEpochMin(2027, 1, 12, 14, 0);
    const due = wibToEpochMin(2027, 1, 12, 17, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't1',
          name: 'Homework',
          due,
          remainingMinutes: 30,
          type: 'flexible',
          minimumSession: 30,
          priority: 'high',
          order: 1,
        }),
      ],
      slots: [
        createSlot({
          id: 's1',
          label: 'Gap1',
          start: wibToEpochMin(2027, 1, 12, 15, 0),
          end: wibToEpochMin(2027, 1, 12, 15, 15),
          status: 'active',
        }),
        createSlot({
          id: 's2',
          label: 'Gap2',
          start: wibToEpochMin(2027, 1, 12, 16, 50),
          end: wibToEpochMin(2027, 1, 12, 17, 20),
          status: 'active',
        }),
      ],
      sessions: [],
    });

    const summary = computeCapacitySummary(state, refNow, 0);
    assert.equal(summary.freeMinutesBeforeNearestDue, 25);
    assert.equal(summary.totalShortfall, 30);
    assert.equal(summary.validOptionsCount, 0);
  });
});
