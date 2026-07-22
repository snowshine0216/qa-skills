import { describe, it, expect } from 'vitest';
import { escapeTablePipes, getColumnCount } from '../../lib/draft-generation/escapeTablePipes.mjs';

describe('getColumnCount', () => {
  it('counts 2-column separator', () => {
    expect(getColumnCount('| --- | --- |')).toBe(2);
  });

  it('counts 3-column separator with alignment', () => {
    expect(getColumnCount('| :--- | :---: | ---: |')).toBe(3);
  });
});

describe('escapeTablePipes', () => {
  it('escapes extra | inside data cells without touching column delimiters', () => {
    const input = '| Status | Notes |\n| --- | --- |\n| Open | A | B |';
    const result = escapeTablePipes(input);
    const lines = result.split('\n');
    // Header must be unchanged
    expect(lines[0]).toBe('| Status | Notes |');
    // Separator must be unchanged
    expect(lines[1]).toBe('| --- | --- |');
    // Data row: extra pipe escaped
    expect(lines[2]).toContain('A \\| B');
    // Data row must still have exactly 2 column delimiters (leading + trailing)
    const unescapedPipes = (lines[2].match(/(?<!\\)\|/g) || []).length;
    expect(unescapedPipes).toBe(3); // leading | + 1 column delimiter + trailing |
  });

  it('leaves already-escaped \\| alone', () => {
    const input = '| Col1 | Col2 |\n| --- | --- |\n| A \\| B | C |';
    const result = escapeTablePipes(input);
    const lines = result.split('\n');
    expect(lines[2]).toContain('A \\| B');
    expect(lines[2]).not.toContain('A \\\\| B');
  });

  it('does not modify a clean table (no extra pipes anywhere)', () => {
    const clean = '| H1 | H2 |\n| --- | --- |\n| v1 | v2 |';
    expect(escapeTablePipes(clean)).toBe(clean);
  });

  it('does not modify separator rows', () => {
    const sep = '| --- | --- |';
    const result = escapeTablePipes(sep);
    expect(result).toBe(sep);
  });

  it('does not touch non-table text', () => {
    const input = 'This is a sentence with | in it but not a table.';
    const result = escapeTablePipes(input);
    expect(result).toBe(input);
  });

  it('does not modify content inside fenced code blocks', () => {
    const input = '```\n| col1 | col2 |\n| a | b | c |\n```';
    const result = escapeTablePipes(input);
    expect(result).toContain('| a | b | c |');
  });

  it('is idempotent on a second pass (clean table stays clean)', () => {
    const clean = '| H1 | H2 |\n| --- | --- |\n| v1 | v2 |';
    expect(escapeTablePipes(clean)).toBe(clean);

    const dirty = '| Status | Notes |\n| --- | --- |\n| Open | A | B |';
    const once = escapeTablePipes(dirty);
    const twice = escapeTablePipes(once);
    expect(once).toBe(twice);
  });

  it('preserves non-table lines between table rows', () => {
    const input = '| H1 | H2 |\n| --- | --- |\n| v1 | v2 |\n\nSome text\n\n| H1 | H2 |\n| --- | --- |\n| v3 | v4 |';
    const result = escapeTablePipes(input);
    expect(result).toContain('Some text');
    // Clean rows must be unchanged in both tables
    expect(result).toContain('| v1 | v2 |');
    expect(result).toContain('| v3 | v4 |');
  });

  it('escapes multiple extra pipes in one cell', () => {
    const input = '| Name | Range |\n| --- | --- |\n| v | 1 | 2 | 3 |';
    const result = escapeTablePipes(input);
    const dataRow = result.split('\n')[2];
    // Should be: | v | 1 \| 2 \| 3 |
    expect(dataRow).toBe('| v | 1 \\| 2 \\| 3 |');
  });
});
