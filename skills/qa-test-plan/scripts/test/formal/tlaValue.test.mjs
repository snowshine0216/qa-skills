// tlaValue: observed values to TLA+ text, and TLC-printed values back to plain data.
import { describe, expect, it } from 'vitest';
import { parseTlaValue, renderRecord, renderValue } from '../../lib/formal/tlaValue.mjs';

describe('renderValue', () => {
  it('writes strings with escapes, booleans and string lists as sorted sets', () => {
    expect(renderValue('author')).toBe('"author"');
    expect(renderValue('say "hi" \\ now')).toBe('"say \\"hi\\" \\\\ now"');
    expect(renderValue(true)).toBe('TRUE');
    expect(renderValue(false)).toBe('FALSE');
    expect(renderValue(['M', 'A', 'M'])).toBe('{"A", "M"}');
    expect(renderValue([])).toBe('{}');
  });
});

describe('renderRecord', () => {
  it('writes a record in field order', () => {
    expect(renderRecord({ screen: 'author', grid: ['A'] })).toBe('[screen |-> "author", grid |-> {"A"}]');
  });

  it('writes an empty observation as a function on the empty set, whose DOMAIN is empty', () => {
    expect(renderRecord({})).toBe('[f \\in {} |-> TRUE]');
  });
});

describe('parseTlaValue', () => {
  it('reads the record TLC prints for an observation, across lines', () => {
    const text = '[ screen |-> "closed",\n  retrieval |-> "paused",\n  grid |-> {"A", "M"},\n  ro |-> {},\n  undo |-> FALSE ]';
    expect(parseTlaValue(text)).toEqual({ screen: 'closed', retrieval: 'paused', grid: ['A', 'M'], ro: [], undo: false });
  });

  it('reads numbers, sequences, escaped strings and nested records', () => {
    expect(parseTlaValue('<<1, "a\\"b">>')).toEqual([1, 'a"b']);
    expect(parseTlaValue('[a |-> [b |-> TRUE], c |-> <<>>]')).toEqual({ a: { b: true }, c: [] });
    expect(parseTlaValue('-3')).toBe(-3);
  });

  it('throws on text it cannot read', () => {
    expect(() => parseTlaValue('[a |-> ]')).toThrow(/cannot read/);
    expect(() => parseTlaValue('"open')).toThrow(/cannot read/);
    expect(() => parseTlaValue('TRUE junk')).toThrow(/cannot read/);
  });
});
