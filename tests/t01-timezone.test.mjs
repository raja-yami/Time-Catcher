import { describe, test, assert } from './test-harness.js';
import { execFileSync } from 'node:child_process';

const CHECK_SCRIPT = `
  import { createAppStore, createModeState } from './js/state.js';
  import { createDemoInitialState, DEMO_IDS } from './js/demo.js';
  import { DEMO_REFERENCE_NOW, formatDemoClockBanner, isoToEpochMin, wibToEpochMin } from './js/engine/time.js';
  import { validateSchedule } from './js/engine/validation.js';
  import { parseWibDateTime } from './js/ui/forms.js';
  const { addAvailability, addTask, applyOption, cancelSlot, resetDemo, switchMode } = await import('./js/engine/transactions.js');

  const jan30 = isoToEpochMin('2027-01-30T12:00:00Z');
  const store = createAppStore({
    demoState: createDemoInitialState(1),
    personalState: createModeState('personal', { version: 1 }),
    activeMode: 'demo',
  });

  const banner = formatDemoClockBanner(DEMO_REFERENCE_NOW);
  const s0 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW).shortfalls[DEMO_IDS.REPORT_TASK];
  const cancelRes = cancelSlot(store, DEMO_IDS.SLOT_A, jan30);
  const s1 = validateSchedule(store.modes.demo.state, DEMO_REFERENCE_NOW).shortfalls[DEMO_IDS.REPORT_TASK];
  const applyRes = applyOption(store, cancelRes.options[0], jan30);
  const s2 = applyRes.shortfalls[DEMO_IDS.REPORT_TASK];

  switchMode(store, 'personal');
  const pastSlot = addAvailability(store, {
    label: 'Past Jan 13',
    start: wibToEpochMin(2027, 1, 13, 19, 0),
    end: wibToEpochMin(2027, 1, 13, 19, 45),
  }, jan30);

  const personalTask = addTask(store, {
    name: 'Feb Exam',
    due: wibToEpochMin(2027, 2, 5, 17, 0),
    remainingMinutes: 60,
    type: 'flexible',
    minimumSession: 15,
    priority: 'high',
  }, jan30);

  resetDemo(store);
  const personalCountAfterReset = store.modes.personal.state.tasks.length;
  const leap2028 = parseWibDateTime('2028-02-29', '17:00');
  const expectedLeap2028 = wibToEpochMin(2028, 2, 29, 17, 0);
  const invalid2027 = parseWibDateTime('2027-02-29', '17:00');
  process.stdout.write(JSON.stringify({
    banner,
    sequence: [s0, s1, s2],
    pastSlotOk: pastSlot.ok,
    pastSlotCode: pastSlot.code,
    personalTaskOk: personalTask.ok,
    personalCountAfterReset,
    leapMatches: leap2028 === expectedLeap2028,
    invalidRejected: invalid2027 === null,
  }));
`;

describe('T01 · Simulated demo clock across UTC and WIB timezones', () => {
  test('produces identical 08:00 WIB banner and 0 -> 30 -> 0 sequence on Jan 30, 2027 in UTC and Asia/Jakarta', () => {
    for (const tz of ['UTC', 'Asia/Jakarta']) {
      const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', CHECK_SCRIPT], {
        cwd: process.cwd(),
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
      });
      const result = JSON.parse(stdout.trim());
      assert.equal(result.banner, 'Demo · Mon, Jan 11, 2027 · 08:00 WIB', `TZ=${tz}`);
      assert.deepEqual(result.sequence, [0, 30, 0], `TZ=${tz}`);
      assert.equal(result.pastSlotOk, false, `TZ=${tz}`);
      assert.equal(result.pastSlotCode, 'SLOT_ENDED', `TZ=${tz}`);
      assert.equal(result.personalTaskOk, true, `TZ=${tz}`);
      assert.equal(result.personalCountAfterReset, 1, `TZ=${tz}`);
      assert.equal(result.leapMatches, true, `TZ=${tz}`);
      assert.equal(result.invalidRejected, true, `TZ=${tz}`);
    }
  });
});
