import { describe, it, expect } from 'vitest';
import { parseFrontmatter, serializeFrontmatter } from '../yaml-frontmatter.mjs';

const sample = `---
id: non-determinism/value-swap-flip
category: non-determinism
hits: 3
confidence: 0.9
error_signatures:
  - "getGridCellTextByPos"
  - "Expected '$"
spec_globs: []
linked_cases:
  - 2026-05-07__TC86187
---

# Symptom
Body content here.
`;

describe('parseFrontmatter', () => {
  it('parses scalar string fields', () => {
    const { data } = parseFrontmatter(sample);
    expect(data.id).toBe('non-determinism/value-swap-flip');
    expect(data.category).toBe('non-determinism');
  });

  it('parses scalar number fields as numbers', () => {
    const { data } = parseFrontmatter(sample);
    expect(data.hits).toBe(3);
    expect(data.confidence).toBe(0.9);
  });

  it('parses block lists', () => {
    const { data } = parseFrontmatter(sample);
    expect(data.error_signatures).toEqual(["getGridCellTextByPos", "Expected '$"]);
    expect(data.linked_cases).toEqual(['2026-05-07__TC86187']);
  });

  it('parses inline empty list', () => {
    const { data } = parseFrontmatter(sample);
    expect(data.spec_globs).toEqual([]);
  });

  it('returns the body unchanged after the closing ---', () => {
    const { body } = parseFrontmatter(sample);
    expect(body.trimStart().startsWith('# Symptom')).toBe(true);
  });

  it('throws if no frontmatter delimiter is present', () => {
    expect(() => parseFrontmatter('# just a heading')).toThrow();
  });

  it('round-trips: serialize(parse(s)) preserves data', () => {
    const { data, body } = parseFrontmatter(sample);
    const round = serializeFrontmatter(data, body);
    const reparsed = parseFrontmatter(round);
    expect(reparsed.data).toEqual(data);
  });
});
