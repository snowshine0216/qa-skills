import { describe, expect, it } from 'vitest';
import { startFixture } from '../../lib/model/walkFixture.mjs';

// Variables as parseStateLabel reads them: records are objects, sequences objects keyed 1..n, sets arrays.
const grid = { ext: { setting: 'grid', modal: false, gone: [] }, screen: 'closed', parent: { 1: 0, 2: 0 }, ro: ['A', 'M'] };
const report = { ...grid, ext: { ...grid.ext, setting: 'report' } };

describe('startFixture', () => {
  it('names the record fields where the start state differs from the other start states', () => {
    expect(startFixture(report, [grid])).toEqual([{ path: 'ext.setting', value: '"report"' }]);
    expect(startFixture(grid, [report])).toEqual([{ path: 'ext.setting', value: '"grid"' }]);
  });

  it('compares a sequence or a set as one value, not field by field', () => {
    const other = { ...grid, parent: { 1: 0, 2: 1 }, ro: ['A'] };
    expect(startFixture(grid, [other])).toEqual([
      { path: 'parent', value: '{"1":0,"2":0}' },
      { path: 'ro', value: '["A","M"]' },
    ]);
  });

  it('lists a value that differs from any of several other start states', () => {
    const third = { ...grid, screen: 'consume' };
    expect(startFixture(grid, [grid, third])).toEqual([{ path: 'screen', value: '"closed"' }]);
  });

  it('is empty for the only start state', () => {
    expect(startFixture(grid, [])).toEqual([]);
  });
});
