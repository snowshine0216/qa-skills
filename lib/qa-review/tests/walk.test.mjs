import { describe, expect, it } from 'vitest';
import { guidErrors, placeholderErrors, stringLeaves } from '../walk.mjs';

describe('stringLeaves', () => {
  it('lists every string with its path', () => {
    expect(stringLeaves({ a: 'x', b: [{ c: 'y' }, 3], d: null })).toEqual([
      { path: 'a', value: 'x' },
      { path: 'b[0].c', value: 'y' },
    ]);
  });
});

describe('placeholderErrors', () => {
  it.each(['<job>', 'Open <url> now', 'need <reportConstants-guid>', '<A1>'])('flags %j', (s) => {
    expect(placeholderErrors({ s })).toHaveLength(1);
  });

  it.each(['a < b > c', 'x <= 3', '<1>', 'UNRESOLVED — need object.guid', 'tests#job'])('ignores %j', (s) => {
    expect(placeholderErrors({ s })).toEqual([]);
  });
});

describe('guidErrors', () => {
  it('checks every guid key at any depth, resolved values only', () => {
    const value = {
      project: { guid: { value: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', source: 'spectre' } },
      deep: [{ guid: 'nope' }],
      object: { guid: { unresolved: 'need GUID' } },
    };
    expect(guidErrors(value)).toEqual(['deep[0].guid: GUID must be 32 hex characters, got "nope"']);
  });

  it('never coerces: a null or numeric value is invalid', () => {
    expect(guidErrors({ guid: { value: null, source: 'spectre' } })).toHaveLength(1);
    expect(guidErrors({ guid: { value: 12, source: 'spectre' } })).toHaveLength(1);
  });
});
