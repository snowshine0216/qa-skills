import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync, utimesSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildIndex, writeIndex, readIndexLazy } from '../index.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'index-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function writePattern(rel, data) {
  const file = join(root, 'patterns', rel);
  mkdirSync(join(file, '..'), { recursive: true });
  const fm = Object.entries(data).map(([k, v]) => {
    if (Array.isArray(v)) return v.length === 0 ? `${k}: []` : `${k}:\n${v.map((x) => `  - ${x}`).join('\n')}`;
    return `${k}: ${v}`;
  }).join('\n');
  writeFileSync(file, `---\n${fm}\n---\n# body\n`);
  return file;
}

describe('buildIndex', () => {
  it('finds all patterns and produces summary metadata', () => {
    writePattern('cat-a/one.md', {
      id: 'cat-a/one', category: 'cat-a', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 2, error_signatures: ['sigA'], spec_globs: [],
    });
    writePattern('cat-b/two.md', {
      id: 'cat-b/two', category: 'cat-b', layer: 'verify-signal', severity: 'structural',
      confidence: 0.7, hits: 0, error_signatures: ['sigB1', 'sigB2'], spec_globs: ['**/x/**'],
      verify_signal: 'INFRA_DND_BROKEN',
    });

    const idx = buildIndex(root);
    expect(idx.patterns).toHaveLength(2);
    const byId = Object.fromEntries(idx.patterns.map((p) => [p.id, p]));
    expect(byId['cat-a/one'].category).toBe('cat-a');
    expect(byId['cat-b/two'].verify_signal).toBe('INFRA_DND_BROKEN');
    expect(idx.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('writeIndex', () => {
  it('writes JSON to <root>/index.json', () => {
    writeIndex(root, { patterns: [], generated_at: '2026-05-07T00:00:00Z' });
    const file = join(root, 'index.json');
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8')).patterns).toEqual([]);
  });
});

describe('readIndexLazy', () => {
  it('builds and writes index on first call', () => {
    writePattern('cat-a/one.md', {
      id: 'cat-a/one', category: 'cat-a', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['sig'], spec_globs: [],
    });
    const idx = readIndexLazy(root);
    expect(idx.patterns).toHaveLength(1);
    expect(existsSync(join(root, 'index.json'))).toBe(true);
  });

  it('rebuilds when a pattern file is newer than index.json', () => {
    writePattern('cat-a/one.md', {
      id: 'cat-a/one', category: 'cat-a', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['sig'], spec_globs: [],
    });
    readIndexLazy(root); // builds initially

    // Make the index older than the pattern by 10 seconds
    const indexFile = join(root, 'index.json');
    const past = new Date(Date.now() - 10000);
    utimesSync(indexFile, past, past);

    // Add a new pattern (newer mtime)
    writePattern('cat-b/two.md', {
      id: 'cat-b/two', category: 'cat-b', layer: 'verify-signal', severity: 'spec-fixable',
      confidence: 0.5, hits: 0, error_signatures: ['sig2'], spec_globs: [],
    });

    const idx = readIndexLazy(root);
    expect(idx.patterns.map((p) => p.id).sort()).toEqual(['cat-a/one', 'cat-b/two']);
  });

  it('returns empty patterns when no patterns/ directory exists', () => {
    const idx = readIndexLazy(root);
    expect(idx.patterns).toEqual([]);
  });
});
