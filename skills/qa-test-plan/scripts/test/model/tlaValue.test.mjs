import { describe, expect, it } from 'vitest';
import { parseTlaValue } from '../../lib/model/tlaValue.mjs';

describe('parseTlaValue', () => {
  it('reads scalars', () => {
    expect(parseTlaValue('TRUE')).toBe(true);
    expect(parseTlaValue('FALSE')).toBe(false);
    expect(parseTlaValue('-3')).toBe(-3);
    expect(parseTlaValue('"q\\"t"')).toBe('q"t');
    expect(parseTlaValue('none')).toBe('none');
  });

  it('projects records to objects and tuples to objects keyed 1..n, as statechart views see them', () => {
    expect(parseTlaValue('[a |-> 1, b |-> <<"x", 2>>]')).toEqual({ a: 1, b: { 1: 'x', 2: 2 } });
    expect(parseTlaValue('<<>>')).toEqual({});
  });

  it('projects sets and intervals to arrays and pair functions to objects', () => {
    expect(parseTlaValue('{1, 2}')).toEqual([1, 2]);
    expect(parseTlaValue('{}')).toEqual([]);
    expect(parseTlaValue('2..4')).toEqual([2, 3, 4]);
    expect(parseTlaValue('("orig" :> 1 @@ "copy" :> 0)')).toEqual({ orig: 1, copy: 0 });
  });

  it('reads nested values across line breaks', () => {
    expect(parseTlaValue('[ ext |->\n  [modal |-> FALSE, de |-> <<"none", "inherit">>] ]'))
      .toEqual({ ext: { modal: false, de: { 1: 'none', 2: 'inherit' } } });
  });

  it('rejects text it cannot read', () => {
    expect(() => parseTlaValue('[a |-> ]')).toThrow(/cannot read TLA\+ value/);
    expect(() => parseTlaValue('1 2')).toThrow(/cannot read TLA\+ value/);
  });
});
