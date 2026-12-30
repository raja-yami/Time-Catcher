import { createAppStore, createModeState } from '../js/state.js';
import { createDemoInitialState } from '../js/demo.js';
import { DEMO_REFERENCE_NOW } from '../js/engine/time.js';
import { cancelSlot } from '../js/engine/transactions.js';

export function makeDemoStore() {
  return createAppStore({
    demoState: createDemoInitialState(1),
    personalState: createModeState('personal', { version: 1 }),
    activeMode: 'demo',
  });
}

export function makeCancelledDemoStore() {
  const store = makeDemoStore();
  const result = cancelSlot(store, 'slot-a', DEMO_REFERENCE_NOW);
  return { store, cancelResult: result };
}
