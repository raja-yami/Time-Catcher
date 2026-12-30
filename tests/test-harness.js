const suites = [];
let currentSuite = null;

export function describe(name, fn) {
  const suite = { name, tests: [] };
  suites.push(suite);
  const previous = currentSuite;
  currentSuite = suite;
  try {
    fn();
  } finally {
    currentSuite = previous;
  }
}

export function test(name, fn) {
  if (!currentSuite) {
    const defaultSuite = { name: 'Default', tests: [] };
    suites.push(defaultSuite);
    defaultSuite.tests.push({ name, fn });
    return;
  }
  currentSuite.tests.push({ name, fn });
}

export function getSuites() {
  return suites;
}

export function resetSuites() {
  suites.length = 0;
  currentSuite = null;
}

function deepEqualValues(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualValues(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqualValues(a[key], b[key])) return false;
  }
  return true;
}

function formatValue(value) {
  try {
    return JSON.stringify(value);
  } catch (err) {
    return String(err && err.message ? err.message : value);
  }
}

export const assert = {
  ok(value, message = 'Expected truthy value') {
    if (!value) {
      throw new Error(`${message}. Received: ${formatValue(value)}`);
    }
  },
  equal(actual, expected, message = 'Values are not strictly equal') {
    if (!Object.is(actual, expected)) {
      throw new Error(
        `${message}. Expected: ${formatValue(expected)}, Received: ${formatValue(actual)}`
      );
    }
  },
  notEqual(actual, expected, message = 'Values should differ') {
    if (Object.is(actual, expected)) {
      throw new Error(`${message}. Both equal: ${formatValue(actual)}`);
    }
  },
  deepEqual(actual, expected, message = 'Objects are not deeply equal') {
    if (!deepEqualValues(actual, expected)) {
      throw new Error(
        `${message}. Expected: ${formatValue(expected)}, Received: ${formatValue(actual)}`
      );
    }
  },
  notDeepEqual(actual, expected, message = 'Objects should not be deeply equal') {
    if (deepEqualValues(actual, expected)) {
      throw new Error(`${message}. Both equal: ${formatValue(actual)}`);
    }
  },
  includes(haystack, needle, message = 'Expected value to include item') {
    if (typeof haystack === 'string') {
      if (!haystack.includes(needle)) {
        throw new Error(`${message}. "${needle}" not found in "${haystack}"`);
      }
      return;
    }
    if (Array.isArray(haystack)) {
      if (!haystack.includes(needle)) {
        throw new Error(
          `${message}. ${formatValue(needle)} not found in ${formatValue(haystack)}`
        );
      }
      return;
    }
    throw new Error(`${message}. Unsupported container: ${typeof haystack}`);
  },
  throws(fn, matcher, message = 'Expected function to throw') {
    let threw = false;
    let error = null;
    try {
      fn();
    } catch (err) {
      threw = true;
      error = err;
    }
    if (!threw) {
      throw new Error(message);
    }
    if (matcher instanceof RegExp && !matcher.test(String(error?.message ?? error))) {
      throw new Error(
        `${message}. Error "${error?.message ?? error}" did not match ${matcher}`
      );
    }
    if (typeof matcher === 'string' && !String(error?.message ?? error).includes(matcher)) {
      throw new Error(
        `${message}. Error "${error?.message ?? error}" did not include "${matcher}"`
      );
    }
  },
};

export async function runSuitesInBrowser(outputEl) {
  let passed = 0;
  let failed = 0;
  const lines = [];

  for (const suite of suites) {
    lines.push(`SUITE: ${suite.name}`);
    for (const item of suite.tests) {
      try {
        await item.fn();
        passed += 1;
        lines.push(`  PASS: ${item.name}`);
      } catch (err) {
        failed += 1;
        lines.push(`  FAIL: ${item.name} -> ${err?.message ?? err}`);
      }
    }
  }

  lines.unshift(`Summary: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  if (outputEl) {
    outputEl.textContent = lines.join('\n');
    outputEl.dataset.status = failed === 0 ? 'pass' : 'fail';
  }
  return { passed, failed, total: passed + failed, lines };
}
