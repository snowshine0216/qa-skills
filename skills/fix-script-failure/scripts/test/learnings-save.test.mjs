import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-save');

let root;

function seedConfig() {
  writeFileSync(join(root, 'config.json'), JSON.stringify({
    retrieval: { top_k: 5, min_score: 0.2, spec_glob_bonus: 0.15 },
    dedup: { pattern_match_threshold: 0.6, compaction_merge_threshold: 0.8 },
  }));
}

function seedPattern(id, fm) {
  const file = join(root, 'patterns', id + '.md');
  mkdirSync(join(file, '..'), { recursive: true });
  const lines = ['---'];
  for (const [k, v] of Object.entries(fm)) {
    if (Array.isArray(v)) {
      lines.push(v.length === 0 ? `${k}: []` : `${k}:\n${v.map((x) => `  - ${x}`).join('\n')}`);
    } else {
      lines.push(`${k}: ${v}`);
    }
  }
  lines.push('---', '# body', '');
  writeFileSync(file, lines.join('\n'));
}

function runSave(payload) {
  const r = spawnSync('node', [CLI, '--root', root], { timeout: NODE_TIMEOUT_MS, input: JSON.stringify(payload), encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`exit ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'save-cli-'));
  mkdirSync(join(root, 'patterns'), { recursive: true });
  mkdirSync(join(root, 'cases'), { recursive: true });
  seedConfig();
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('bin/learnings-save', () => {
  it('pass-iter-gt-0 with matched pattern: writes case + bumps hits', () => {
    seedPattern('non-determinism/value-swap-flip', {
      id: 'non-determinism/value-swap-flip', category: 'non-determinism',
      layer: 'planner-heuristic', severity: 'spec-fixable', confidence: 0.9, hits: 0,
      error_signatures: ['getGridCellTextByPos'], spec_globs: [],
    });

    const out = runSave({
      trigger: 'pass-iter-gt-0',
      tcId: 'TC86187',
      specFile: 'reportEditor/foo.spec.js',
      iterations: 2,
      commitSha: 'e06b39ec',
      errorMsg: 'getGridCellTextByPos failed',
      diffSummary: 'sort step',
      plannerErrorType: 'assertion_value_mismatch',
    });

    expect(out.case_written).toMatch(/\d{4}-\d{2}-\d{2}__TC86187__PASS__e06b39e\.md$/);
    expect(out.pattern_action).toBe('hits++');
    expect(out.matched_pattern).toBe('non-determinism/value-swap-flip');

    const patternRaw = readFileSync(join(root, 'patterns', 'non-determinism', 'value-swap-flip.md'), 'utf8');
    expect(patternRaw).toMatch(/hits: 1/);
  });

  it('pass-iter-gt-0 with no matched pattern: writes case + auto-drafts pattern', () => {
    const out = runSave({
      trigger: 'pass-iter-gt-0',
      tcId: 'TC99999', specFile: 'foo.spec.js', iterations: 1,
      commitSha: 'abcdef0', errorMsg: 'totally novel error', diffSummary: 'd',
      plannerErrorType: 'novel_signature_xyz',
    });
    expect(out.pattern_action).toBe('auto-drafted');
    const drafts = readdirSync(join(root, 'patterns', 'unsorted'));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatch(/\.md$/);
  });

  it('pass-iter-gt-0 with no signature (empty errorMsg + plannerErrorType): writes case only, never drafts a blank pattern', () => {
    const out = runSave({
      trigger: 'pass-iter-gt-0',
      tcId: 'TCblank', specFile: 'z.spec.js', iterations: 1, commitSha: '1234567',
      errorMsg: '', diffSummary: '', plannerErrorType: '',
    });
    expect(out.pattern_action).toBe('skipped-no-signature');
    // A blank-signature pattern would match every future error — must not be created.
    expect(existsSync(join(root, 'patterns', 'unsorted'))).toBe(false);
    expect(existsSync(join(root, 'cases', out.case_written.split('/').pop()))).toBe(true);
  });

  it('pass-iter-0-trivial: writes case + bumps hits, never auto-drafts', () => {
    seedPattern('foo/bar', {
      id: 'foo/bar', category: 'foo', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 5, error_signatures: ['matching-sig'], spec_globs: [],
    });

    runSave({
      trigger: 'pass-iter-0-trivial',
      tcId: 'TC1', specFile: 'a.spec.js', iterations: 0, commitSha: 'aaaaaaa',
      errorMsg: 'matching-sig appeared', diffSummary: 'd', plannerErrorType: 't',
    });

    const raw = readFileSync(join(root, 'patterns', 'foo', 'bar.md'), 'utf8');
    expect(raw).toMatch(/hits: 6/);

    expect(existsSync(join(root, 'patterns', 'unsorted'))).toBe(false);
  });

  it('pass-iter-0-trivial with no match: writes case only, no pattern created', () => {
    const out = runSave({
      trigger: 'pass-iter-0-trivial',
      tcId: 'TC2', specFile: 'b.spec.js', iterations: 0, commitSha: 'bbbbbbb',
      errorMsg: 'unmatched', diffSummary: 'd', plannerErrorType: 't',
    });
    expect(out.pattern_action).toBe('none');
    expect(existsSync(join(root, 'patterns', 'unsorted'))).toBe(false);
    expect(existsSync(join(root, 'cases', out.case_written.split('/').pop()))).toBe(true);
  });

  it('fail-manual-review: writes FAIL case + flags pattern severity=structural', () => {
    seedPattern('foo/bar', {
      id: 'foo/bar', category: 'foo', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['matching-sig'], spec_globs: [],
    });

    runSave({
      trigger: 'fail-manual-review',
      tcId: 'TC3', specFile: 'c.spec.js', iterations: 3, commitSha: 'ccccccc',
      errorMsg: 'matching-sig something', diffSummary: 'd', plannerErrorType: 't',
    });

    const raw = readFileSync(join(root, 'patterns', 'foo', 'bar.md'), 'utf8');
    expect(raw).toMatch(/severity: structural/);
  });

  it('pass-iter-gt-0 with retrieval miss but signature-level dup: hits++ on dup, no draft', () => {
    seedPattern('foo/dup-host', {
      id: 'foo/dup-host', category: 'foo', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0,
      error_signatures: ['NOVEL_ERROR_TYPE_X'],
      spec_globs: [],
    });

    const out = runSave({
      trigger: 'pass-iter-gt-0',
      tcId: 'TC42', specFile: 'x.spec.js', iterations: 1, commitSha: 'fffffff',
      errorMsg: 'unrelated body of the failure', diffSummary: 'd',
      plannerErrorType: 'NOVEL_ERROR_TYPE_X',
    });

    expect(out.pattern_action).toBe('hits++');
    expect(out.matched_pattern).toBe('foo/dup-host');

    expect(existsSync(join(root, 'patterns', 'unsorted'))).toBe(false);
    const raw = readFileSync(join(root, 'patterns', 'foo', 'dup-host.md'), 'utf8');
    expect(raw).toMatch(/hits: 1/);
  });

  it('does not crash when the corpus contains a corrupt blank-signature pattern', () => {
    seedPattern('foo/good', {
      id: 'foo/good', category: 'foo', layer: 'planner-heuristic', severity: 'spec-fixable',
      confidence: 0.9, hits: 0, error_signatures: ['matching-sig'], spec_globs: [],
    });
    // Invariant-violating pattern that makes scorePattern throw.
    seedPattern('unsorted/corrupt', {
      id: 'unsorted/corrupt', category: 'unsorted', layer: 'planner-heuristic', severity: 'structural',
      confidence: 0.5, hits: 0, error_signatures: [''], spec_globs: [],
    });

    const r = spawnSync('node', [CLI, '--root', root], {
      timeout: NODE_TIMEOUT_MS,
      input: JSON.stringify({
        trigger: 'pass-iter-gt-0', tcId: 'TCres', specFile: 'a.spec.js', iterations: 1,
        commitSha: 'abcabca', errorMsg: 'matching-sig appeared', diffSummary: 'd', plannerErrorType: 't',
      }),
      encoding: 'utf8',
    });

    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.matched_pattern).toBe('foo/good');
    expect(out.pattern_action).toBe('hits++');
    expect(r.stderr).toContain('unsorted/corrupt');
  });

  it('verify-upgrade-hit: bumps hits on pattern with matching verify_signal, writes no case', () => {
    seedPattern('dnd/m', {
      id: 'dnd/m', category: 'dnd', layer: 'verify-signal', severity: 'structural',
      confidence: 0.85, hits: 1, error_signatures: ['x'], spec_globs: [],
      verify_signal: 'INFRA_DND_BROKEN',
    });

    runSave({
      trigger: 'verify-upgrade-hit',
      verifySignal: 'INFRA_DND_BROKEN',
      tcId: 'TC4', specFile: '', iterations: 0, commitSha: '0000000', errorMsg: '', diffSummary: '', plannerErrorType: '',
    });

    const raw = readFileSync(join(root, 'patterns', 'dnd', 'm.md'), 'utf8');
    expect(raw).toMatch(/hits: 2/);
    expect(readdirSync(join(root, 'cases'))).toHaveLength(0);
  });
});
