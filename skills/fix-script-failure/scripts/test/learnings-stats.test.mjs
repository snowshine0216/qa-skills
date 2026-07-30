import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-stats');

let root;

function pat(rel, fm) {
  const f = join(root, 'patterns', rel);
  mkdirSync(join(f, '..'), { recursive: true });
  const lines = ['---'];
  for (const [k, v] of Object.entries(fm)) {
    if (Array.isArray(v)) lines.push(v.length === 0 ? `${k}: []` : `${k}:\n${v.map((x) => `  - ${x}`).join('\n')}`);
    else lines.push(`${k}: ${v}`);
  }
  lines.push('---', '# body', '');
  writeFileSync(f, lines.join('\n'));
}

function caseFile(id, fm) {
  const f = join(root, 'cases', id + '.md');
  const lines = ['---'];
  for (const [k, v] of Object.entries(fm)) lines.push(`${k}: ${v}`);
  lines.push('---', '# body', '');
  writeFileSync(f, lines.join('\n'));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stats-cli-'));
  mkdirSync(join(root, 'patterns'), { recursive: true });
  mkdirSync(join(root, 'cases'), { recursive: true });
  writeFileSync(join(root, 'config.json'), JSON.stringify({
    retrieval: { top_k: 5, min_score: 0.2, spec_glob_bonus: 0.15 },
    dedup: { pattern_match_threshold: 0.6, compaction_merge_threshold: 0.8 },
  }));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('bin/learnings-stats --json', () => {
  it('reports total patterns and cases', () => {
    pat('a/x.md', {
      id: 'a/x', category: 'a', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['s'], spec_globs: [],
      created_at: '2026-05-01', updated_at: '2026-05-01',
    });
    caseFile('2026-05-07__T1__PASS__aaaaaaa', {
      id: '2026-05-07__T1__PASS__aaaaaaa', tc_id: 'T1', spec_file: '', status: 'PASS',
      iterations: 0, matched_pattern: 'a/x', verify_signal: '', commit_sha: 'aaaaaaa',
    });

    const r = spawnSync('node', [CLI, '--root', root, '--json'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.total_patterns).toBe(1);
    expect(out.total_cases).toBe(1);
  });

  it('computes hit-rate-vs-success', () => {
    pat('a/x.md', {
      id: 'a/x', category: 'a', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['s'], spec_globs: [],
      created_at: '2026-05-01', updated_at: '2026-05-01',
    });
    caseFile('c1', { id: 'c1', tc_id: 'T1', spec_file: '', status: 'PASS', iterations: 1, matched_pattern: 'a/x', verify_signal: '', commit_sha: 'aaaaaaa' });
    caseFile('c2', { id: 'c2', tc_id: 'T2', spec_file: '', status: 'PASS', iterations: 1, matched_pattern: 'a/x', verify_signal: '', commit_sha: 'bbbbbbb' });
    caseFile('c3', { id: 'c3', tc_id: 'T3', spec_file: '', status: 'FAIL', iterations: 3, matched_pattern: '', verify_signal: '', commit_sha: 'ccccccc' });

    const r = spawnSync('node', [CLI, '--root', root, '--json'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
    const out = JSON.parse(r.stdout);
    expect(out.hit_rate_with_match.pass_rate).toBeCloseTo(1.0);
    expect(out.hit_rate_without_match.pass_rate).toBeCloseTo(0.0);
  });
});
