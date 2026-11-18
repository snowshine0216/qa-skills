import { describe, expect, it } from 'vitest';
import { isRebuildMode, parseRebuildArgs } from '../../lib/freeze/rebuildArgs.mjs';

const valid = ['feature', '--rebuilt-from', 'first.md', '--frozen-at', '2026-11-13T08:39:36.227Z',
  '--provenance', '{"session":"83338639","line":199}'];
const withFlag = (flag, value) => valid.map((arg, i) => (valid[i - 1] === flag ? value : arg));

describe('isRebuildMode', () => {
  it('is true only when --rebuilt-from is present', () => {
    expect(isRebuildMode(valid)).toBe(true);
    expect(isRebuildMode(['feature', 'test-plan.md'])).toBe(false);
  });
});

describe('parseRebuildArgs', () => {
  it('returns the feature folder, source file, freeze time and provenance', () => {
    expect(parseRebuildArgs(valid)).toEqual({
      featureDir: 'feature', rebuiltFrom: 'first.md', frozenAt: '2026-11-13T08:39:36.227Z',
      provenance: { session: '83338639', line: 199 },
    });
  });

  it('accepts the flags in any order', () => {
    const reordered = ['feature', ...valid.slice(5), ...valid.slice(1, 5)];
    expect(parseRebuildArgs(reordered).rebuiltFrom).toBe('first.md');
  });

  it('accepts a UTC time without milliseconds', () => {
    expect(parseRebuildArgs(withFlag('--frozen-at', '2026-11-13T08:39:36Z')).frozenAt).toBe('2026-11-13T08:39:36Z');
  });

  it.each(['2026-11-13', '2026-11-13T08:39:36+08:00', '2026-11-13T08:39:36.227', '2026-13-01T00:00:00Z',
    '2026-02-30T00:00:00Z', 'yesterday'])('rejects --frozen-at %s', bad => {
    expect(() => parseRebuildArgs(withFlag('--frozen-at', bad))).toThrow(/--frozen-at/);
  });

  it.each(['not json', '[1,2]', 'null', '"text"', '{}', '{"nested":{"a":1}}', '{"flag":true}',
    '{"list":[1]}', '{"kind":"other"}', '{"rebuiltAt":"x"}', '{"n":1e999}'])('rejects --provenance %s', bad => {
    expect(() => parseRebuildArgs(withFlag('--provenance', bad))).toThrow(/--provenance/);
  });

  it('rejects a missing flag, an unknown flag, a repeated flag and a stray argument', () => {
    expect(() => parseRebuildArgs(valid.slice(0, 5))).toThrow(/--provenance/);
    expect(() => parseRebuildArgs([...valid, '--force', 'x'])).toThrow(/unknown argument: --force/);
    expect(() => parseRebuildArgs([...valid, '--frozen-at', '2026-11-13T08:39:36Z'])).toThrow(/more than once/);
    expect(() => parseRebuildArgs([...valid, 'extra'])).toThrow(/unknown argument: extra/);
    expect(() => parseRebuildArgs(valid.slice(1))).toThrow(/feature-dir/);
  });
});
