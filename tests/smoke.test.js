import { describe, test, assert } from './test-harness.js';

describe('A01 · Project bootstrap', () => {
  test('static module runner executes assertions', () => {
    const sample = { app: 'Time Catcher', mode: 'static', requiresApiKey: false };
    assert.equal(sample.app, 'Time Catcher');
    assert.equal(sample.requiresApiKey, false);
  });
});
