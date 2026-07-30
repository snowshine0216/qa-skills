import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-compact');

let root;

function pat(rel, sigs) {
  const f = join(root, 'patterns', rel);
  mkdirSync(join(f, '..'), { recursive: true });
  const id = rel.replace(/\.md$/, '');
  writeFileSync(f, `---
id: ${id}
category: c
layer: planner-heuristic
severity: spec-fixable
confidence: 0.5
hits: 0
error_signatures:
${sigs.map((s) => `  - ${s}`).join('\n')}
spec_globs: []
---
# body
`);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'compact-cli-'));
  mkdirSync(join(root, 'patterns'), { recursive: true });
  writeFileSync(join(root, 'config.json'), JSON.stringify({
    retrieval: { top_k: 5, min_score: 0.2, spec_glob_bonus: 0.15 },
    dedup: { pattern_match_threshold: 0.6, compaction_merge_threshold: 0.8 },
  }));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('bin/learnings-compact', () => {
  it('reports a pair when overlap ≥ 0.8', () => {
    pat('a/one.md', ['s1', 's2', 's3', 's4']);
    pat('a/two.md', ['s1', 's2', 's3']); // 3/4 = 0.75 vs 3/3 = 1.0 → max 1.0 ≥ 0.8

    const r = spawnSync('node', [CLI, '--root', root, '--json'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.suggestions).toHaveLength(1);
  });

  it('reports nothing when overlap < 0.8', () => {
    pat('a/one.md', ['s1', 's2', 's3']);
    pat('a/two.md', ['s4', 's5']);

    const r = spawnSync('node', [CLI, '--root', root, '--json'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
    const out = JSON.parse(r.stdout);
    expect(out.suggestions).toEqual([]);
  });
});
