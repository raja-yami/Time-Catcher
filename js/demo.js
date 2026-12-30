import {
  createTask,
  createSlot,
  createSession,
  createModeState,
} from './state.js';
import { wibToEpochMin } from './engine/time.js';

export const DEMO_IDS = Object.freeze({
  REPORT_TASK: 'task-report',
  SLIDES_TASK: 'task-slides',
  SLOT_A: 'slot-a',
  SLOT_B: 'slot-b',
  SLOT_C: 'slot-c',
  SLOT_D: 'slot-d',
  SESSION_REPORT_A: 'session-report-a',
  SESSION_REPORT_B: 'session-report-b',
  SESSION_SLIDES_C: 'session-slides-c',
});

export function createDemoInitialState(version = 1) {
  const reportDue = wibToEpochMin(2027, 1, 14, 17, 0);
  const slidesDue = wibToEpochMin(2027, 1, 15, 17, 0);

  const slotAStart = wibToEpochMin(2027, 1, 13, 19, 0);
  const slotAEnd = wibToEpochMin(2027, 1, 13, 19, 45);
  const slotBStart = wibToEpochMin(2027, 1, 14, 15, 0);
  const slotBEnd = wibToEpochMin(2027, 1, 14, 15, 30);
  const slotCStart = wibToEpochMin(2027, 1, 14, 16, 0);
  const slotCEnd = wibToEpochMin(2027, 1, 14, 16, 30);
  const slotDStart = wibToEpochMin(2027, 1, 15, 14, 0);
  const slotDEnd = wibToEpochMin(2027, 1, 15, 14, 30);

  const tasks = [
    createTask({
      id: DEMO_IDS.REPORT_TASK,
      name: 'Report',
      due: reportDue,
      remainingMinutes: 60,
      type: 'flexible',
      minimumSession: 15,
      priority: 'high',
      order: 1,
    }),
    createTask({
      id: DEMO_IDS.SLIDES_TASK,
      name: 'Slides',
      due: slidesDue,
      remainingMinutes: 30,
      type: 'flexible',
      minimumSession: 15,
      priority: 'medium',
      order: 2,
    }),
  ];

  const slots = [
    createSlot({
      id: DEMO_IDS.SLOT_A,
      label: 'A',
      start: slotAStart,
      end: slotAEnd,
      status: 'active',
    }),
    createSlot({
      id: DEMO_IDS.SLOT_B,
      label: 'B',
      start: slotBStart,
      end: slotBEnd,
      status: 'active',
    }),
    createSlot({
      id: DEMO_IDS.SLOT_C,
      label: 'C',
      start: slotCStart,
      end: slotCEnd,
      status: 'active',
    }),
    createSlot({
      id: DEMO_IDS.SLOT_D,
      label: 'D',
      start: slotDStart,
      end: slotDEnd,
      status: 'active',
    }),
  ];

  const sessions = [
    createSession({
      id: DEMO_IDS.SESSION_REPORT_A,
      taskId: DEMO_IDS.REPORT_TASK,
      slotId: DEMO_IDS.SLOT_A,
      start: slotAStart,
      end: slotAEnd,
      allocationType: 'automatic',
      reservationId: null,
      allocationStatus: 'scheduled',
      fragments: [{ start: slotAStart, end: slotAEnd, origin: 'initial' }],
    }),
    createSession({
      id: DEMO_IDS.SESSION_REPORT_B,
      taskId: DEMO_IDS.REPORT_TASK,
      slotId: DEMO_IDS.SLOT_B,
      start: slotBStart,
      end: slotBStart + 15,
      allocationType: 'automatic',
      reservationId: null,
      allocationStatus: 'scheduled',
      fragments: [{ start: slotBStart, end: slotBStart + 15, origin: 'initial' }],
    }),
    createSession({
      id: DEMO_IDS.SESSION_SLIDES_C,
      taskId: DEMO_IDS.SLIDES_TASK,
      slotId: DEMO_IDS.SLOT_C,
      start: slotCStart,
      end: slotCEnd,
      allocationType: 'automatic',
      reservationId: null,
      allocationStatus: 'scheduled',
      fragments: [{ start: slotCStart, end: slotCEnd, origin: 'initial' }],
    }),
  ];

  return createModeState('demo', {
    version,
    nextOrder: 3,
    nextId: 100,
    tasks,
    slots,
    sessions,
    lastDiff: null,
  });
}
