import assert from 'node:assert/strict';
import test from 'node:test';
import { createActivation, evaluateActivation, readActivation, saveActivation } from '../src/shared/activation.ts';

const now = 100_000;
const active = { enabled: true, expiresAt: null };

for (const enabled of [true, false]) {
  test(`enabled=${enabled} persists indefinitely`, () => {
    const record = createActivation(enabled, null, now);
    assert.deepEqual(evaluateActivation(record, now + 86400000), { enabled, expiresAt: null });
  });

  test(`enabled=${enabled} flips once at the absolute deadline`, () => {
    const record = createActivation(enabled, 5, now);
    const deadline = now + 300_000;
    assert.deepEqual(evaluateActivation(record, deadline - 1), { enabled, expiresAt: deadline });
    for (const time of [deadline, deadline + 86400000]) {
      assert.deepEqual(evaluateActivation(record, time), { enabled: !enabled, expiresAt: null });
    }
  });
}

test('legacy suspensions retain their original deadline', () => {
  const legacy = { suspendedAt: now - 500, suspendedUntil: now + 500 };
  assert.deepEqual(evaluateActivation(legacy, now), { enabled: false, expiresAt: now + 500 });
  assert.deepEqual(evaluateActivation(legacy, now + 500), active);
});

test('missing or corrupt storage defaults to enabled', () => {
  for (const record of [undefined, null, {}, { enabled: false, expiresAt: 'bad' },
    { suspendedAt: now, suspendedUntil: now - 1 }, { suspendedAt: now + 6000, suspendedUntil: now + 7000 }]) {
    assert.deepEqual(evaluateActivation(record, now), active);
  }
});

test('invalid commands are rejected', () => {
  assert.equal(createActivation('false', null), null);
  for (const minutes of [0, -1, 1.5, Infinity, '5', undefined]) {
    assert.equal(createActivation(false, minutes), null);
  }
});

test('global enforcement works with local storage alone and preserves individual settings', async (t) => {
  const original = globalThis.chrome;
  t.after(() => {
    if (original === undefined) delete globalThis.chrome;
    else globalThis.chrome = original;
  });
  const stored = {};
  globalThis.chrome = {
    storage: {
      local: {
        get: async (key) => ({ [key]: stored[key] }),
        set: async (values) => Object.assign(stored, values),
      },
    },
  };

  assert.deepEqual(await readActivation(), active);
  await saveActivation(false, null);
  assert.deepEqual(await readActivation(), { enabled: false, expiresAt: null });
  await assert.rejects(saveActivation(true, -1), /Invalid activation/);
  assert.equal((await readActivation()).enabled, false);
  await saveActivation(true, null);
  assert.deepEqual(await readActivation(), active);
  assert.deepEqual(stored, { suspension: active });
});
