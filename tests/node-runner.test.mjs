import { describe as nodeDescribe, test as nodeTest } from 'node:test';
import { getSuites } from './test-harness.js';

import './smoke.test.js';
import './scheduling.test.js';
import './recovery.test.js';
import './transactions.test.js';
import './t01-timezone.test.mjs';
import './acceptance.test.js';
import './ui-rules.test.js';

for (const suite of getSuites()) {
  nodeDescribe(suite.name, () => {
    for (const item of suite.tests) {
      nodeTest(item.name, async () => {
        await item.fn();
      });
    }
  });
}
