import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-reindex');

describe('bin/learnings-reindex', () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'reindex-cli-'));
    mkdirSync(join(root, 'patterns', 'cat-a'), { recursive: true });
    writeFileSync(
      join(root, 'patterns', 'cat-a', 'one.md'),
      '---\nid: cat-a/one\ncategory: cat-a\nlayer: planner-heuristic\nseverity: spec-fixable\nconfidence: 0.9\nhits: 0\nerror_signatures:\n  - sigX\nspec_globs: []\n---\n# body\n'
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('rebuilds index.json when invoked with --root', () => {
    const r = spawnSync('node', [CLI, '--root', root], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
    expect(r.status).toBe(0);
    const idx = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
    expect(idx.patterns).toHaveLength(1);
    expect(idx.patterns[0].id).toBe('cat-a/one');
  });
});
