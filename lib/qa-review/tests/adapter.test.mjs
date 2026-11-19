import { describe, expect, it } from 'vitest';
import { assertAdapter } from '../adapter.mjs';

const fixtureAdapter = Object.freeze({
  id: 'wdio-jenkins',
  snapshot: async () => [],
  gather: async () => [],
  extract: () => [],
  rulePack: 'rules/wdio-jenkins.json',
  judgeContext: () => [],
});

const without = (key) => Object.fromEntries(Object.entries(fixtureAdapter).filter(([k]) => k !== key));

describe('assertAdapter', () => {
  it('accepts the fixture adapter with a frozen result', () => {
    const res = assertAdapter(fixtureAdapter);
    expect(res).toEqual({ ok: true, errors: [] });
    expect(Object.isFrozen(res)).toBe(true);
  });

  it.each([
    ['id', 'id: must match ^[a-z0-9-]+$'],
    ['snapshot', 'snapshot: must be a function'],
    ['gather', 'gather: must be a function'],
    ['extract', 'extract: must be a function'],
    ['judgeContext', 'judgeContext: must be a function'],
    ['rulePack', 'rulePack: must be a non-empty string'],
  ])('rejects a missing %s', (key, error) => {
    expect(assertAdapter(without(key))).toEqual({ ok: false, errors: [error] });
  });

  it.each(['WDIO', 'wdio_jenkins', 'wdio jenkins', ''])('rejects id %j', (id) => {
    expect(assertAdapter({ ...fixtureAdapter, id }).errors).toEqual(['id: must match ^[a-z0-9-]+$']);
  });

  it('rejects a non-function member and a non-object adapter without throwing', () => {
    expect(assertAdapter({ ...fixtureAdapter, extract: 'extract.mjs' }).errors).toEqual(['extract: must be a function']);
    expect(assertAdapter(null)).toEqual({ ok: false, errors: ['adapter: must be an object'] });
  });
});
