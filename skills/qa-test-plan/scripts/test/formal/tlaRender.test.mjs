// tlaRender: observed values to TLA+ text.
import { describe, expect, it } from 'vitest';
import { renderRecord, renderValue } from '../../lib/formal/tlaRender.mjs';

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
