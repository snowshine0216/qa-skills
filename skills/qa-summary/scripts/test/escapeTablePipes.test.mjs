import { describe, it, expect } from 'vitest';
import { escapeTablePipes } from '../lib/escapeTablePipes.mjs';

describe('escapeTablePipes', () => {
  it('escapes raw | inside table cells', () => {
    const input = '| Status | Notes |\n| --- | --- |\n| Open | A | B |';
    const result = escapeTablePipes(input);
    const lines = result.split('\n');
    // Data row should have escaped inner pipe
    expect(lines[2]).toContain('A \\| B');
  });

  it('leaves already-escaped \\| alone', () => {
    const input = '| Col1 | Col2 |\n| --- | --- |\n| A \\| B | C |';
    const result = escapeTablePipes(input);
    const lines = result.split('\n');
    expect(lines[2]).toContain('A \\| B');
    expect(lines[2]).not.toContain('A \\\\| B');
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
    // Code block lines should be unchanged
    expect(result).toContain('| a | b | c |');
  });

  it('is idempotent on a second pass', () => {
    const input = '| Status | Notes |\n| --- | --- |\n| Open | A | B |';
    const once = escapeTablePipes(input);
    const twice = escapeTablePipes(once);
    expect(once).toBe(twice);
  });

  it('preserves non-table lines between table rows', () => {
    const input = '| H1 | H2 |\n| --- | --- |\n| v1 | v2 |\n\nSome text\n\n| H1 | H2 |\n| --- | --- |\n| v3 | v4 |';
    const result = escapeTablePipes(input);
    expect(result).toContain('Some text');
  });
});
