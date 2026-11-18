import { describe, expect, it } from 'vitest';
import { REDACTED, hasSecret, secretPaths, toPublic } from '../redact.mjs';

const sample = () => ({
  account: {
    user: { value: 'report-user', source: 'console:L10' },
    password: { value: 'dummy-pass', source: 'console:L10', secret: true },
  },
  attempts: [{ n: 1, token: { unresolved: 'need token', secret: true } }],
  count: 3,
  note: null,
});

describe('toPublic', () => {
  it('replaces every secret object with { redacted: true }', () => {
    expect(toPublic(sample())).toEqual({
      account: { user: { value: 'report-user', source: 'console:L10' }, password: { redacted: true } },
      attempts: [{ n: 1, token: { redacted: true } }],
      count: 3,
      note: null,
    });
  });

  it('does not mutate its input', () => {
    const input = sample();
    const before = structuredClone(input);
    toPublic(input);
    expect(input).toEqual(before);
  });

  it('returns a deep-frozen copy', () => {
    const out = toPublic(sample());
    expect(Object.isFrozen(out)).toBe(true);
    expect(Object.isFrozen(out.account.user)).toBe(true);
    expect(Object.isFrozen(out.attempts)).toBe(true);
    expect(REDACTED).toEqual({ redacted: true });
  });

  it('treats only secret === true as secret', () => {
    const input = { a: { value: 1, source: 'spectre', secret: 'yes' }, b: { secret: false } };
    expect(toPublic(input)).toEqual(input);
  });

  it('redacts a secret root', () => {
    expect(toPublic({ value: 'x', source: 'spectre', secret: true })).toEqual({ redacted: true });
  });
});

describe('secretPaths / hasSecret', () => {
  it('names every secret path', () => {
    expect(secretPaths(sample())).toEqual(['account.password', 'attempts[0].token']);
    expect(hasSecret(sample())).toBe(true);
    expect(hasSecret(toPublic(sample()))).toBe(false);
  });
});

// Property test: seeded random nested objects, secrets planted at any depth.
const rng = (seed) => {
  const state = { s: seed >>> 0 };
  return () => {
    state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
    return state.s / 2 ** 32;
  };
};

const genValue = (rand, depth) => {
  const r = rand();
  if (depth <= 0 || r < 0.3) return [1, 'text', null, true][Math.floor(rand() * 4)];
  if (r < 0.45) return Array.from({ length: 1 + Math.floor(rand() * 3) }, () => genValue(rand, depth - 1));
  if (r < 0.6) return { value: 'pw', source: 'console:L1', secret: true, nested: genValue(rand, depth - 1) };
  return Object.fromEntries(
    Array.from({ length: 1 + Math.floor(rand() * 4) }, (_, i) => [`k${i}`, genValue(rand, depth - 1)]),
  );
};

describe('toPublic property', () => {
  it('leaves no secret at any depth and never mutates, over 300 random trees', () => {
    const rand = rng(20261118);
    const trees = Array.from({ length: 300 }, () => ({ root: genValue(rand, 6) }));
    const planted = trees.filter((t) => hasSecret(t)).length;
    expect(planted).toBeGreaterThan(50);
    trees.forEach((tree) => {
      const before = JSON.stringify(tree);
      const out = toPublic(tree);
      expect(secretPaths(out)).toEqual([]);
      expect(JSON.stringify(tree)).toBe(before);
      expect(JSON.stringify(out).includes('"secret":true')).toBe(false);
    });
  });
});
