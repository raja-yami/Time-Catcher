import { describe, test, assert } from './test-harness.js';
import { cloneState, createModeState, createSession, createSlot, createTask } from '../js/state.js';
import { createDemoInitialState, DEMO_IDS } from '../js/demo.js';
import { DEMO_REFERENCE_NOW, formatDefaultSlotLabel, wibToEpochMin } from '../js/engine/time.js';
import { validateSchedule } from '../js/engine/validation.js';
import { cancelSlotInState, fillShortfalls } from '../js/engine/scheduling.js';
import { findRecoveryOptions } from '../js/engine/recovery.js';
import {
  addAvailability,
  addTask,
  cancelSlot,
  deleteSlot,
  deleteTask,
  editSlot,
  editTask,
  isUndoAvailable,
  reserveSingleSession,
  resetDemo,
  restoreSlot,
  switchMode,
} from '../js/engine/transactions.js';
import {
  hasPersonalData,
  loadPersonalState,
  loadThemePreference,
  PERSONAL_STORAGE_KEY,
  savePersonalState,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from '../js/storage.js';
import { formatSlotHeading, buildCancelFeedback } from '../js/ui/schedule.js';
import {
  explainTaskShortfall,
  formatSingleSessionMessage,
  MESSAGES,
} from '../js/ui/messages.en.js';
import { parseWibDateTime } from '../js/ui/forms.js';
import { makeDemoStore } from './fixtures.js';

describe('B07 · Exact §4.5 message selection and dynamic placeholders', () => {
  test('explains late free time, single session, all fit, and preserves user task names', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const lateStart = wibToEpochMin(2027, 1, 15, 10, 0);
    const state = createModeState('personal', {
      tasks: [
        createTask({
          id: 't-late',
          name: 'Capstone Proposal',
          due: wibToEpochMin(2027, 1, 14, 17, 0),
          remainingMinutes: 30,
          type: 'flexible',
          minimumSession: 15,
          priority: 'high',
          order: 1,
        }),
        createTask({
          id: 't-single',
          name: 'Oral Defense Drill',
          due: wibToEpochMin(2027, 1, 16, 17, 0),
          remainingMinutes: 45,
          type: 'single',
          priority: 'medium',
          order: 2,
        }),
      ],
      slots: [
        createSlot({ id: 'slot-late', label: 'L', start: lateStart, end: lateStart + 30, status: 'active' }),
      ],
      sessions: [],
    });

    assert.equal(
      explainTaskShortfall({
        task: state.tasks[0],
        state,
        referenceNow: refNow,
        shortfall: 30,
        taskOptions: [],
      }),
      MESSAGES.LATE_FREE_TIME
    );

    assert.equal(
      explainTaskShortfall({
        task: state.tasks[1],
        state,
        referenceNow: refNow,
        shortfall: 45,
        taskOptions: [],
      }),
      formatSingleSessionMessage(45)
    );

    assert.equal(
      explainTaskShortfall({
        task: state.tasks[0],
        state,
        referenceNow: refNow,
        shortfall: 0,
        taskOptions: [],
      }),
      MESSAGES.ALL_FIT
    );
  });
});

describe('C01–C06 · My schedule forms, validation, trims, single session, isolation', () => {
  test('C01–C02: preserves ID/order on rename, rejects invalid inputs, and skips zero-remaining tasks', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);

    const badName = addTask(store, { name: '   ', due: now + 120, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    assert.equal(badName.ok, false);

    const badNeg = addTask(store, { name: 'Neg', due: now + 120, remainingMinutes: -5, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    assert.equal(badNeg.ok, false);

    const badFrac = addTask(store, { name: 'Frac', due: now + 120, remainingMinutes: 15.5, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    assert.equal(badFrac.ok, false);

    const badMin = addTask(store, { name: 'Min0', due: now + 120, remainingMinutes: 30, type: 'flexible', minimumSession: 0, priority: 'high' }, now);
    assert.equal(badMin.ok, false);

    const badSlot = addAvailability(store, { label: 'Bad', start: now + 60, end: now + 60 }, now);
    assert.equal(badSlot.ok, false);
    assert.equal(badSlot.code, 'INVALID_TIME_RANGE');

    const added = addTask(store, { name: 'Reading Notes', due: now + 240, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium' }, now);
    assert.equal(added.ok, true);
    const idBefore = added.task.id;
    const orderBefore = added.task.order;

    const renamed = editTask(store, idBefore, { name: 'Reading Notes v2' }, now);
    assert.equal(renamed.ok, true);
    const afterTask = renamed.state.tasks.find((t) => t.id === idBefore);
    assert.equal(afterTask.name, 'Reading Notes v2');
    assert.equal(afterTask.order, orderBefore);

    const zeroTask = addTask(store, { name: 'Already Done', due: now + 240, remainingMinutes: 0, type: 'flexible', minimumSession: 15, priority: 'low' }, now);
    assert.equal(zeroTask.ok, true);
    addAvailability(store, { label: 'Free', start: now + 60, end: now + 120 }, now);
    assert.equal(store.modes.personal.state.sessions.filter((s) => s.taskId === zeroTask.task.id).length, 0);
  });

  test('C03: handles overlap, past slot rejection, and keeps active state unchanged on failure', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 10, 0);

    const first = addAvailability(store, { label: 'Morning', start: now + 60, end: now + 120 }, now);
    assert.equal(first.ok, true);
    const snap = cloneState(store.modes.personal.state);

    const overlap = addAvailability(store, { label: 'Clash', start: now + 90, end: now + 150 }, now);
    assert.equal(overlap.ok, false);
    assert.equal(overlap.code, 'RESTORE_OVERLAP');
    assert.deepEqual(store.modes.personal.state, snap);

    const past = addAvailability(store, { label: 'Past', start: now - 60, end: now }, now);
    assert.equal(past.ok, false);
    assert.equal(past.code, 'SLOT_ENDED');
    assert.deepEqual(store.modes.personal.state, snap);

    const cancelled = cancelSlot(store, first.slot.id, now);
    assert.equal(cancelled.ok, true);
    const restored = restoreSlot(store, first.slot.id, now);
    assert.equal(restored.ok, true);
  });

  test('C04: trims 15:00–15:45 to 15:25 (25m kept) and to 15:10 (dropped with full shortfall)', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const sStart = wibToEpochMin(2027, 1, 12, 15, 0);
    const sEnd = wibToEpochMin(2027, 1, 12, 15, 45);

    const addedTask = addTask(store, { name: 'Essay', due: wibToEpochMin(2027, 1, 12, 17, 0), remainingMinutes: 45, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    addAvailability(store, { label: 'Afternoon', start: sStart, end: sEnd }, now);

    const trim25 = editTask(store, addedTask.task.id, { due: wibToEpochMin(2027, 1, 12, 15, 25) }, now);
    assert.equal(trim25.ok, true);
    assert.equal(trim25.state.sessions.length, 1);
    assert.equal(trim25.state.sessions[0].end - trim25.state.sessions[0].start, 25);

    const freshStore = makeDemoStore();
    switchMode(freshStore, 'personal');
    const freshTask = addTask(freshStore, { name: 'Essay', due: wibToEpochMin(2027, 1, 12, 17, 0), remainingMinutes: 45, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    addAvailability(freshStore, { label: 'Afternoon', start: sStart, end: sEnd }, now);

    const trim10 = editTask(freshStore, freshTask.task.id, { due: wibToEpochMin(2027, 1, 12, 15, 10) }, now);
    assert.equal(trim10.ok, true);
    assert.equal(trim10.state.sessions.length, 0);
    assert.equal(validateSchedule(trim10.state, now).shortfalls[freshTask.task.id], 45);
  });

  test('C05: never splits 45m Single session across two 30m slots, reserves 45m slot, flags review on cancel', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);

    const taskRes = addTask(store, { name: 'Practice Exam', due: wibToEpochMin(2027, 1, 13, 18, 0), remainingMinutes: 45, type: 'single', priority: 'high' }, now);
    const s1 = addAvailability(store, { label: 'A', start: wibToEpochMin(2027, 1, 12, 10, 0), end: wibToEpochMin(2027, 1, 12, 10, 30) }, now);
    addAvailability(store, { label: 'B', start: wibToEpochMin(2027, 1, 12, 11, 0), end: wibToEpochMin(2027, 1, 12, 11, 30) }, now);
    assert.equal(store.modes.personal.state.sessions.length, 0);

    const tooShort = reserveSingleSession(store, taskRes.task.id, s1.slot.id, now);
    assert.equal(tooShort.ok, false);

    const fit = addAvailability(store, { label: 'C45', start: wibToEpochMin(2027, 1, 12, 14, 0), end: wibToEpochMin(2027, 1, 12, 14, 45) }, now);
    const locked = reserveSingleSession(store, taskRes.task.id, fit.slot.id, now);
    assert.equal(locked.ok, true);

    const cancelled = cancelSlot(store, fit.slot.id, now);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.state.slots.find((s) => s.id === fit.slot.id).reservationNeedsReview, true);
    assert.equal(cancelled.state.sessions.length, 0);
    assert.equal(formatSingleSessionMessage(45), 'Reserve one uninterrupted 45-minute slot.');
  });

  test('C06: personal schedule survives switching to demo, resetting demo, and returning', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = parseWibDateTime('2027-01-12', '09:00');
    const taskRes = addTask(store, { name: 'Thesis Draft', due: parseWibDateTime('2027-01-15', '17:00'), remainingMinutes: 60, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const snap = cloneState(store.modes.personal.state);

    switchMode(store, 'demo');
    cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    resetDemo(store);
    switchMode(store, 'personal');

    assert.equal(store.modes.personal.state.tasks.length, 1);
    assert.equal(store.modes.personal.state.tasks[0].id, taskRes.task.id);
    assert.deepEqual(store.modes.personal.state, snap);
  });
});

describe('D08–D09 · Blocked destination D and minimum-session / tie-breaker checks', () => {
  test('D08: removes C -> D when D is full, locked, or past Slides deadline separately', () => {
    const full = createDemoInitialState();
    cancelSlotInState(full, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    full.tasks.push(createTask({ id: 't-other', name: 'Other', due: wibToEpochMin(2027, 1, 15, 18, 0), remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high', order: 3 }));
    const slotD = full.slots.find((s) => s.id === DEMO_IDS.SLOT_D);
    full.sessions.push(createSession({ id: 'sess-d', taskId: 't-other', slotId: DEMO_IDS.SLOT_D, start: slotD.start, end: slotD.end, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled' }));
    assert.equal(findRecoveryOptions(full, DEMO_REFERENCE_NOW).length, 0);

    const locked = createDemoInitialState();
    cancelSlotInState(locked, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const lockedD = locked.slots.find((s) => s.id === DEMO_IDS.SLOT_D);
    lockedD.reservationId = 'res-d';
    assert.equal(findRecoveryOptions(locked, DEMO_REFERENCE_NOW).length, 0);

    const late = createDemoInitialState();
    cancelSlotInState(late, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    late.tasks.find((t) => t.id === DEMO_IDS.SLIDES_TASK).due = wibToEpochMin(2027, 1, 15, 14, 0);
    assert.equal(findRecoveryOptions(late, DEMO_REFERENCE_NOW).length, 0);
  });

  test('D09: rejects isolated 10m gap for min 15, accepts 15m ending at exact deadline, breaks ties by order', () => {
    const refNow = wibToEpochMin(2027, 1, 11, 8, 0);
    const start10 = wibToEpochMin(2027, 1, 12, 10, 0);
    const state10 = createModeState('personal', {
      tasks: [createTask({ id: 't1', name: 'First', due: start10 + 15, remainingMinutes: 15, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 })],
      slots: [createSlot({ id: 's10', label: 'S10', start: start10, end: start10 + 10, status: 'active' })],
      sessions: [],
    });
    fillShortfalls(state10, refNow);
    assert.equal(state10.sessions.length, 0);

    const state15 = createModeState('personal', {
      tasks: [
        createTask({ id: 't2', name: 'Second', due: start10 + 15, remainingMinutes: 15, type: 'flexible', minimumSession: 15, priority: 'high', order: 2 }),
        createTask({ id: 't1', name: 'First', due: start10 + 15, remainingMinutes: 15, type: 'flexible', minimumSession: 15, priority: 'high', order: 1 }),
      ],
      slots: [createSlot({ id: 's15', label: 'S15', start: start10, end: start10 + 15, status: 'active' })],
      sessions: [],
    });
    fillShortfalls(state15, refNow);
    assert.equal(state15.sessions.length, 1);
    assert.equal(state15.sessions[0].taskId, 't1');
    assert.equal(state15.sessions[0].end, start10 + 15);
  });
});

describe('Daily-use upgrades · Storage, slot/task CRUD, and smart labels', () => {
  test('persists personal state with schemaVersion 1 across rising revision numbers and handles corrupt or blocked storage', () => {
    const bucket = new Map();
    const memoryStorage = {
      getItem: (key) => (bucket.has(key) ? bucket.get(key) : null),
      setItem: (key, val) => bucket.set(key, val),
    };

    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 9, 0);
    addTask(store, { name: 'Lab Report', due: now + 300, remainingMinutes: 45, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    assert.ok(store.modes.personal.state.version > 1);

    const saved = savePersonalState(store.modes.personal.state, memoryStorage);
    assert.equal(saved.ok, true);
    const loaded = loadPersonalState(memoryStorage);
    assert.equal(loaded.ok, true);
    assert.equal(hasPersonalData(loaded.state), true);
    assert.equal(loaded.state.tasks[0].name, 'Lab Report');
    assert.equal(loaded.state.version, store.modes.personal.state.version);

    memoryStorage.setItem(PERSONAL_STORAGE_KEY, '{invalid-json');
    const corrupt = loadPersonalState(memoryStorage);
    assert.equal(corrupt.ok, false);
    assert.equal(corrupt.state, null);

    const throwingStorage = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('quota');
      },
    };
    assert.equal(loadPersonalState(throwingStorage).available, false);
    assert.equal(savePersonalState(store.modes.personal.state, throwingStorage).available, false);
    assert.equal(savePersonalState(store.modes.demo.state, memoryStorage).ok, false);
  });

  test('formats blank slot label as day period without duplicate Slot prefix', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 11, 8, 0);
    const eveningStart = wibToEpochMin(2027, 1, 13, 19, 0);
    const added = addAvailability(store, { label: '', start: eveningStart, end: eveningStart + 45 }, now);
    assert.equal(added.ok, true);
    assert.equal(added.slot.label, 'Wed evening');
    assert.equal(formatDefaultSlotLabel(wibToEpochMin(2027, 1, 14, 14, 0)), 'Thu afternoon');
    assert.equal(formatDefaultSlotLabel(wibToEpochMin(2027, 1, 15, 9, 0)), 'Fri morning');
    assert.equal(formatSlotHeading('A'), 'Slot A');
    assert.equal(formatSlotHeading('Wed evening'), 'Wed evening');
  });

  test('editSlot resolves Restore overlap cleanly; deleteSlot and deleteTask clean dependencies and clear Undo', () => {
    const store = makeDemoStore();
    cancelSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    const conflict = addAvailability(
      store,
      { label: 'Wed block', start: wibToEpochMin(2027, 1, 13, 19, 15), end: wibToEpochMin(2027, 1, 13, 19, 45) },
      DEMO_REFERENCE_NOW
    );
    assert.equal(conflict.ok, true);
    assert.equal(restoreSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW).code, 'RESTORE_OVERLAP');

    const moved = editSlot(
      store,
      DEMO_IDS.SLOT_A,
      {
        label: 'A',
        start: wibToEpochMin(2027, 1, 13, 18, 0),
        end: wibToEpochMin(2027, 1, 13, 18, 45),
      },
      DEMO_REFERENCE_NOW
    );
    assert.equal(moved.ok, true);
    const restored = restoreSlot(store, DEMO_IDS.SLOT_A, DEMO_REFERENCE_NOW);
    assert.equal(restored.ok, true);

    const personal = makeDemoStore();
    switchMode(personal, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const t = addTask(personal, { name: 'Quiz', due: now + 300, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const s = addAvailability(personal, { label: 'Study', start: now + 60, end: now + 90 }, now);
    assert.equal(personal.modes.personal.state.sessions.length, 1);

    const delTask = deleteTask(personal, t.task.id, now);
    assert.equal(delTask.ok, true);
    assert.equal(delTask.state.tasks.length, 0);
    assert.equal(delTask.state.sessions.length, 0);
    assert.equal(isUndoAvailable(personal), false);

    const delSlot = deleteSlot(personal, s.slot.id, now);
    assert.equal(delSlot.ok, true);
    assert.equal(delSlot.state.slots.length, 0);
  });

  test('persists theme preference across reloads with light fallback on invalid or blocked storage', () => {
    const bucket = new Map();
    const memoryStorage = {
      getItem: (key) => (bucket.has(key) ? bucket.get(key) : null),
      setItem: (key, val) => bucket.set(key, val),
    };

    assert.equal(loadThemePreference(memoryStorage), 'light');
    assert.equal(saveThemePreference('dark', memoryStorage).ok, true);
    assert.equal(loadThemePreference(memoryStorage), 'dark');
    assert.equal(saveThemePreference('light', memoryStorage).ok, true);
    assert.equal(loadThemePreference(memoryStorage), 'light');

    memoryStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    assert.equal(loadThemePreference(memoryStorage), 'light');

    const throwingStorage = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    assert.equal(loadThemePreference(throwingStorage), 'light');
    assert.equal(saveThemePreference('dark', throwingStorage).available, false);
    assert.equal(loadThemePreference(null), 'light');
    assert.equal(saveThemePreference('dark', null).ok, false);
  });
});

describe('Q3, Q5, Q6 · Storage corruption, conflict detection, strict dates, min-session guard, feedback', () => {
  test('Q3a: rejects corrupt/incomplete v1 payloads without modifying raw storage', () => {
    const validStore = makeDemoStore();
    switchMode(validStore, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 9, 0);
    addTask(validStore, { name: 'Report', due: now + 300, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const validState = validStore.modes.personal.state;

    const badPayloads = [
      '',
      '{not-json',
      JSON.stringify({ schemaVersion: 2, state: validState }),
      JSON.stringify({ schemaVersion: 1, state: { ...validState, nextId: undefined } }),
      JSON.stringify({ schemaVersion: 1, state: { ...validState, nextOrder: undefined } }),
      JSON.stringify({ schemaVersion: 1, state: { ...validState, tasks: [null] } }),
      JSON.stringify({ schemaVersion: 1, state: { ...validState, tasks: [validState.tasks[0], validState.tasks[0]] } }),
      JSON.stringify({
        schemaVersion: 1,
        state: {
          ...validState,
          sessions: [{ id: 'session-999', taskId: 'missing', slotId: 'missing', start: now, end: now + 15, allocationType: 'automatic', reservationId: null, allocationStatus: 'scheduled', fragments: [{ start: now, end: now + 15, origin: 'initial' }] }],
          nextId: 1000,
        },
      }),
    ];

    for (const raw of badPayloads) {
      let writeCount = 0;
      const mock = {
        data: raw,
        getItem: (k) => (k === PERSONAL_STORAGE_KEY ? mock.data : null),
        setItem: () => { writeCount += 1; },
      };
      const res = loadPersonalState(mock, now);
      assert.equal(res.ok, false);
      assert.equal(res.status, 'corrupt');
      assert.equal(writeCount, 0);
      assert.equal(mock.data, raw);
    }
  });

  test('Q3b: round-trips valid v1, creates two tasks with unique IDs and rising order, survives resetDemo', () => {
    const bucket = new Map();
    const storage = {
      getItem: (k) => (bucket.has(k) ? bucket.get(k) : null),
      setItem: (k, v) => bucket.set(k, v),
    };
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 9, 0);
    const t1 = addTask(store, { name: 'Alpha', due: now + 200, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const t2 = addTask(store, { name: 'Beta', due: now + 240, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'medium' }, now);
    assert.notEqual(t1.task.id, t2.task.id);
    assert.ok(t2.task.order > t1.task.order);

    const saved = savePersonalState(store.modes.personal.state, storage);
    assert.equal(saved.ok, true);
    const loaded = loadPersonalState(storage, now);
    assert.equal(loaded.ok, true);
    resetDemo(store);
    assert.deepEqual(store.modes.personal.state.tasks.map((t) => t.id), [t1.task.id, t2.task.id]);
  });

  test('Q3c: distinguishes SecurityError on read and QuotaExceededError on write', () => {
    const securityStorage = {
      getItem() {
        const err = new Error('denied');
        err.name = 'SecurityError';
        throw err;
      },
      setItem() {},
    };
    const secRes = loadPersonalState(securityStorage);
    assert.equal(secRes.ok, false);
    assert.equal(secRes.status, 'unavailable');
    assert.equal(secRes.available, false);

    const store = makeDemoStore();
    switchMode(store, 'personal');
    const quotaStorage = {
      getItem: () => null,
      setItem() {
        const err = new Error('quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    const qRes = savePersonalState(store.modes.personal.state, quotaStorage);
    assert.equal(qRes.ok, false);
    assert.equal(qRes.code, 'QUOTA_EXCEEDED');
    assert.equal(qRes.available, false);
  });

  test('Q3d: detects cross-tab write conflict and refuses to overwrite newer snapshot', () => {
    const bucket = new Map();
    const storage = {
      getItem: (k) => (bucket.has(k) ? bucket.get(k) : null),
      setItem: (k, v) => bucket.set(k, v),
    };
    const now = wibToEpochMin(2027, 1, 12, 9, 0);
    const tabA = makeDemoStore();
    switchMode(tabA, 'personal');
    addTask(tabA, { name: 'Initial', due: now + 300, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    const s0 = savePersonalState(tabA.modes.personal.state, storage);
    assert.equal(s0.ok, true);

    const tabB = makeDemoStore();
    switchMode(tabB, 'personal');
    tabB.modes.personal.state = cloneState(tabA.modes.personal.state);

    // Tab A updates and saves
    editTask(tabA, tabA.modes.personal.state.tasks[0].id, { name: 'From Tab A' }, now);
    const sA = savePersonalState(tabA.modes.personal.state, storage, { expectedRaw: s0.raw });
    assert.equal(sA.ok, true);

    // Tab B tries to save using stale s0.raw
    editTask(tabB, tabB.modes.personal.state.tasks[0].id, { name: 'From Tab B' }, now);
    const sB = savePersonalState(tabB.modes.personal.state, storage, { expectedRaw: s0.raw });
    assert.equal(sB.ok, false);
    assert.equal(sB.code, 'CONFLICT');

    const latest = loadPersonalState(storage, now);
    assert.equal(latest.state.tasks[0].name, 'From Tab A');
  });

  test('Q5a: blocks Flexible task when 0 < remaining < minimumSession and accepts when remaining === min or 0', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 9, 0);
    const task = addTask(
      store,
      { name: 'Notes', due: now + 300, remainingMinutes: 30, type: 'flexible', minimumSession: 20, priority: 'medium' },
      now
    );
    assert.equal(task.ok, true);
    const blocked = editTask(store, task.task.id, { remainingMinutes: 15 }, now);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'REMAINING_BELOW_MINIMUM');

    const ok15 = editTask(store, task.task.id, { remainingMinutes: 15, minimumSession: 15 }, now);
    assert.equal(ok15.ok, true);
    const done = editTask(store, task.task.id, { remainingMinutes: 0 }, now);
    assert.equal(done.ok, true);
  });

  test('Q5b: rejects rollover dates and 24:00 while accepting leap day 2028-02-29 17:00 WIB', () => {
    assert.equal(parseWibDateTime('2027-02-29', '10:00'), null);
    assert.equal(parseWibDateTime('2027-02-30', '10:00'), null);
    assert.equal(parseWibDateTime('2027-04-31', '10:00'), null);
    assert.equal(parseWibDateTime('2027-01-12', '24:00'), null);
    assert.equal(parseWibDateTime('2028-02-29', '17:00'), wibToEpochMin(2028, 2, 29, 17, 0));
  });

  test('Q6a UI: buildCancelFeedback lists every affected task when cancelling a shared slot', () => {
    const store = makeDemoStore();
    switchMode(store, 'personal');
    const now = wibToEpochMin(2027, 1, 12, 8, 0);
    const start = wibToEpochMin(2027, 1, 12, 10, 0);
    addTask(store, { name: 'Alpha Task', due: start + 120, remainingMinutes: 30, type: 'flexible', minimumSession: 15, priority: 'high' }, now);
    addTask(store, { name: 'Beta Task', due: start + 120, remainingMinutes: 15, type: 'flexible', minimumSession: 15, priority: 'medium' }, now);
    const slot = addAvailability(store, { label: 'Shared', start, end: start + 45 }, now);
    const cancelled = cancelSlot(store, slot.slot.id, now);
    const fb = buildCancelFeedback(cancelled.state, slot.slot.id);
    assert.equal(fb.tone, 'risk');
    assert.equal(fb.items.length, 2);
    assert.includes(fb.items[0], 'Alpha Task');
    assert.includes(fb.items[1], 'Beta Task');
    assert.includes(fb.note, 'Restore');
  });
});
