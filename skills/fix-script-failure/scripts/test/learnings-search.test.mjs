import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-search');

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'search-cli-'));
  writeFileSync(join(root, 'config.json'), JSON.stringify({
    retrieval: { top_k: 5, min_score: 0.2, spec_glob_bonus: 0.15 },
    dedup: { pattern_match_threshold: 0.6, compaction_merge_threshold: 0.8 },
  }));
  mkdirSync(join(root, 'patterns', 'non-determinism'), { recursive: true });
  writeFileSync(join(root, 'patterns', 'non-determinism', 'value-swap.md'),
    `---
id: non-determinism/value-swap-flip
category: non-determinism
layer: planner-heuristic
severity: spec-fixable
confidence: 0.9
hits: 0
error_signatures:
  - getGridCellTextByPos
  - "Expected '$"
spec_globs:
  - "**/reportEditor/**"
verify_signal: NONDETERMINISTIC_VALUE_FLIP
---
# body
`);
  mkdirSync(join(root, 'patterns', 'dnd'), { recursive: true });
  writeFileSync(join(root, 'patterns', 'dnd', 'mtoob.md'),
    `---
id: dnd/move-target-out-of-bounds
category: dnd
layer: verify-signal
severity: structural
confidence: 0.85
hits: 0
error_signatures:
  - move target out of bounds
spec_globs: []
verify_signal: INFRA_DND_BROKEN
---
# body
`);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function runSearch(args) {
  const r = spawnSync('node', [CLI, '--root', root, ...args], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`exit ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

describe('bin/learnings-search', () => {
  it('--mode=plan returns matching patterns sorted desc', () => {
    const out = runSearch([
      '--mode=plan',
      '--error-msg', "getGridCellTextByPos failed Expected '$5'",
      '--spec-file', 'specs/regression/reportEditor/sort.spec.js',
    ]);
    expect(Array.isArray(out)).toBe(true);
    expect(out[0].id).toBe('non-determinism/value-swap-flip');
  });

  it('--mode=plan returns [] when no pattern scores above min_score', () => {
    const out = runSearch([
      '--mode=plan',
      '--error-msg', 'totally unrelated',
      '--spec-file', '',
    ]);
    expect(out).toEqual([]);
  });

  it('--mode=verify returns the best match verify_signal', () => {
    const out = runSearch([
      '--mode=verify',
      '--error-msg', 'WebDriver actions move target out of bounds',
      '--spec-file', '',
    ]);
    expect(out).toEqual({ verify_signal: 'INFRA_DND_BROKEN' });
  });

  it('--mode=verify returns null verify_signal when nothing matches', () => {
    const out = runSearch([
      '--mode=verify',
      '--error-msg', 'no clue what this is',
      '--spec-file', '',
    ]);
    expect(out).toEqual({ verify_signal: null });
  });

  it('--mode=short-circuit is true when best match has severity=structural', () => {
    const out = runSearch([
      '--mode=short-circuit',
      '--error-msg', 'WebDriver actions move target out of bounds',
      '--spec-file', '',
    ]);
    expect(out).toEqual({ should_short_circuit: true });
  });

  it('--mode=short-circuit is false when best match is spec-fixable', () => {
    const out = runSearch([
      '--mode=short-circuit',
      '--error-msg', "getGridCellTextByPos failed Expected '$5'",
      '--spec-file', '',
    ]);
    expect(out).toEqual({ should_short_circuit: false });
  });

  it('--mode=short-circuit is false when no pattern matches', () => {
    const out = runSearch([
      '--mode=short-circuit',
      '--error-msg', 'unrelated',
      '--spec-file', '',
    ]);
    expect(out).toEqual({ should_short_circuit: false });
  });

  it('skips a corrupt blank-signature pattern instead of crashing the whole scan', () => {
    // A pattern that violates the corpus invariant (blank-only signatures).
    mkdirSync(join(root, 'patterns', 'unsorted'), { recursive: true });
    writeFileSync(join(root, 'patterns', 'unsorted', 'corrupt.md'),
      `---
id: unsorted/corrupt
category: unsorted
layer: planner-heuristic
severity: structural
confidence: 0.5
hits: 0
error_signatures:
  - ""
spec_globs: []
---
# body
`);

    const r = spawnSync('node', [CLI, '--root', root,
      '--mode=plan',
      '--error-msg', "getGridCellTextByPos failed Expected '$5'",
      '--spec-file', 'specs/regression/reportEditor/sort.spec.js',
    ], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });

    // The one bad pattern must not blind the retriever to the good ones.
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out[0].id).toBe('non-determinism/value-swap-flip');
    expect(out.map((p) => p.id)).not.toContain('unsorted/corrupt');
    // ...and the skip is surfaced on stderr, not swallowed.
    expect(r.stderr).toContain('unsorted/corrupt');
  });
});
