import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const { runPhase4 } = await import('../../lib/review/phase4.mjs');

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PHASE4 = join(SKILL_ROOT, 'scripts', 'lib', 'review', 'phase4.mjs');

const DRAFT_BASENAME = 'FEAT-1_QA_SUMMARY_DRAFT.md';
const ORIGINAL_DRAFT = '## 📊 QA Summary\n\n### 9. Regression Testing\n- 11 scenarios\n';
const REFACTORED_DRAFT = '## 📊 QA Summary\n\n### 9. Regression Testing\n- 12 scenarios\n';

function sha256(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Simulate the qa-summary-refactor subagent: rewrite the draft, then leave the
 * completion marker. `draft: null` simulates the no-op pass — marker written
 * over a draft it never touched.
 */
async function simulateRefactorSubagent(runDir, { draft = REFACTORED_DRAFT } = {}) {
  if (draft !== null) {
    await writeFile(join(runDir, 'drafts', DRAFT_BASENAME), draft, 'utf8');
  }
  await writeFile(
    join(runDir, 'context', 'phase4_refactor_summary.md'),
    '## Refactor Summary\n- Fixed Section 9 count\n',
    'utf8'
  );
}

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    restore() {
      console.log = origLog;
      console.error = origError;
    },
    logs,
    errors,
  };
}

async function makeReturnPhase4Run({
  phase4Round = 0,
  reviewStatus,
  withReviewNotes = true,
  withDraft = true,
  refactorDraftDigest,
} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase4-refactor-'));
  const runDir = join(root, 'run');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  const task = {
    overall_status: 'review_in_progress',
    current_phase: 'phase4',
    phase4_round: phase4Round,
  };
  if (reviewStatus) task.review_status = reviewStatus;
  if (refactorDraftDigest) task.phase4_refactor_draft_digest = refactorDraftDigest;
  await writeFile(join(runDir, 'task.json'), JSON.stringify(task, null, 2), 'utf8');
  await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
  await writeFile(
    join(runDir, 'context', 'phase4_review_delta.md'),
    ['# Phase 4 Review', '', '## Verdict', '', '- return phase4', ''].join('\n'),
    'utf8'
  );
  if (withReviewNotes) {
    await writeFile(
      join(runDir, 'context', 'phase4_review_notes.md'),
      [
        '# QA Summary Self-Review',
        '',
        '## Blocking Findings',
        '',
        '- C10: Section 9 sub-bullet says "11 scenarios" but Section 6 totals 29 (should sum to 12). Fix the count.',
        '',
      ].join('\n'),
      'utf8'
    );
  }
  if (withDraft) {
    await writeFile(join(runDir, 'drafts', DRAFT_BASENAME), ORIGINAL_DRAFT, 'utf8');
  }
  return { root, runDir };
}

let cleanupRoots = [];

afterEach(async () => {
  await Promise.all(cleanupRoots.map((root) => rm(root, { recursive: true, force: true })));
  cleanupRoots = [];
});

describe('phase 4 return-phase4 -> refactor -> re-review loop', () => {
  it('a "return phase4" verdict dispatches the refactor subagent, not another identical review', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(0);

      const manifestPath = join(runDir, 'phase4_refactor_manifest.json');
      expect(cap.logs.join('\n')).toContain(`SPAWN_MANIFEST: ${manifestPath}`);

      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-summary-refactor');
      expect(manifest.requests[0].dispatch.args.task).toContain('Blocking Findings');
      expect(manifest.requests[0].dispatch.args.task).toContain(
        join(runDir, 'drafts', 'FEAT-1_QA_SUMMARY_DRAFT.md')
      );

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_round).toBe(1);
      expect(task.review_status).toBe('refactor_requested');
    } finally {
      cap.restore();
    }
  });

  it('does NOT emit the plain review manifest on the return-phase4 verdict', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
      const reviewManifestPath = join(runDir, 'phase4_spawn_manifest.json');
      await expect(readFile(reviewManifestPath, 'utf8')).rejects.toThrow();
    } finally {
      cap.restore();
    }
  });

  it('re-entering after the refactor step emits a fresh review manifest, ignoring the stale return-phase4 delta on disk', async () => {
    // This is the exact regression from the BCIN-8337 run: the delta file still
    // holds the PRIOR round's "return phase4" verdict on disk (nothing rewrote
    // it), and the draft is whatever the refactor subagent produced. Round 2
    // must review fresh, not re-validate the stale verdict and loop forever.
    const { root, runDir } = await makeReturnPhase4Run({
      phase4Round: 1,
      reviewStatus: 'refactor_requested',
      refactorDraftDigest: sha256(ORIGINAL_DRAFT),
    });
    cleanupRoots.push(root);
    // The qa-summary-refactor subagent already completed: draft edited, marker left.
    await simulateRefactorSubagent(runDir);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(0);

      const reviewManifestPath = join(runDir, 'phase4_spawn_manifest.json');
      expect(cap.logs.join('\n')).toContain(`SPAWN_MANIFEST: ${reviewManifestPath}`);

      const manifest = JSON.parse(await readFile(reviewManifestPath, 'utf8'));
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer');
      // The new review round prompt must be for round 2 (fresh), not a repeat of round 1.
      expect(manifest.requests[0].dispatch.args.task).toContain('Round 2');

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.review_status).not.toBe('refactor_requested');
      // Round counter is untouched by re-entry — it was already advanced when
      // the refactor step was dispatched.
      expect(task.phase4_round).toBe(1);
    } finally {
      cap.restore();
    }
  });

  it('does not emit a refactor manifest on the refactor_requested re-entry', async () => {
    const { root, runDir } = await makeReturnPhase4Run({
      phase4Round: 1,
      reviewStatus: 'refactor_requested',
    });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
      const refactorManifestPath = join(runDir, 'phase4_refactor_manifest.json');
      await expect(readFile(refactorManifestPath, 'utf8')).rejects.toThrow();
    } finally {
      cap.restore();
    }
  });

  it('still BLOCKs after MAX_ROUNDS (3) without ever converging', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 3 });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toContain('BLOCKED');
      expect(cap.errors.join('\n')).toContain('3 rounds');

      // No refactor spawn should be attempted once the ceiling is hit.
      const refactorManifestPath = join(runDir, 'phase4_refactor_manifest.json');
      await expect(readFile(refactorManifestPath, 'utf8')).rejects.toThrow();
    } finally {
      cap.restore();
    }
  });

  it('a full round trip (review round 1 -> refactor -> review round 2) never re-emits round 1 content twice', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);
    const cap1 = captureConsole();
    let firstManifest;
    try {
      await runPhase4('FEAT-1', runDir, '--post');
      firstManifest = JSON.parse(
        await readFile(join(runDir, 'phase4_refactor_manifest.json'), 'utf8')
      );
    } finally {
      cap1.restore();
    }

    // Simulate the qa-summary-refactor subagent completing (draft edited + marker).
    await simulateRefactorSubagent(runDir);

    const cap2 = captureConsole();
    let secondManifest;
    try {
      await runPhase4('FEAT-1', runDir, '--post');
      secondManifest = JSON.parse(
        await readFile(join(runDir, 'phase4_spawn_manifest.json'), 'utf8')
      );
    } finally {
      cap2.restore();
    }

    expect(firstManifest.requests[0].dispatch.agentName).toBe('qa-summary-refactor');
    expect(secondManifest.requests[0].dispatch.agentName).toBe('qa-reviewer');
    expect(secondManifest.requests[0].dispatch.args.task).toContain('Round 2');
  });

  it('a duplicated --post with no fresh delta on disk BLOCKs instead of resurrecting the stale verdict', async () => {
    // Pre-landing review repro: post#1 (return phase4) -> post#2 (refactor
    // re-entry, emits a fresh review round) -> the reviewer subagent never
    // actually runs (crash, retry, whatever) -> post#3 arrives with the SAME
    // stale phase4_review_delta.md still on disk from round 1. Without
    // invalidating it, post#3 silently re-derives "return phase4" from a
    // verdict the round-2 reviewer never wrote and dispatches a second
    // refactor against unreviewed findings, burning a MAX_ROUNDS slot.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post'); // post#1: dispatches refactor
    } finally {
      cap1.restore();
    }

    // Simulate the qa-summary-refactor subagent completing (draft edited + marker).
    await simulateRefactorSubagent(runDir);

    const cap2 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post'); // post#2: refactor re-entry, fresh review round
    } finally {
      cap2.restore();
    }

    const taskAfterReentry = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
    expect(taskAfterReentry.phase4_round).toBe(1);

    const cap3 = captureConsole();
    try {
      // post#3: no new delta was ever written by a reviewer subagent.
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap3.errors.join('\n')).toContain('Missing');
      expect(cap3.errors.join('\n')).toContain('phase4_review_delta.md');

      // Must NOT have silently re-derived "return phase4" and burned another round.
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_round).toBe(1);
      expect(task.review_status).not.toBe('refactor_requested');
    } finally {
      cap3.restore();
    }
  });

  it('BLOCKs the refactor dispatch when phase4_review_notes.md is missing, without mutating round state', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0, withReviewNotes: false });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toContain('phase4_review_notes.md');

      const refactorManifestPath = join(runDir, 'phase4_refactor_manifest.json');
      await expect(readFile(refactorManifestPath, 'utf8')).rejects.toThrow();

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_round).toBe(0);
      expect(task.review_status).not.toBe('refactor_requested');
    } finally {
      cap.restore();
    }
  });

  it('a fresh (non --post) invocation while a refactor is pending re-emits the refactor manifest, not a review', async () => {
    // Simulates: post#1 emitted the refactor manifest, the orchestrator
    // crashed before dispatching it, and the run was resumed via the
    // documented step-1 entry point (`phase4.sh <key> <dir>`, no --post)
    // instead of --post. The pending refactor must not be silently dropped.
    const { root, runDir } = await makeReturnPhase4Run({
      phase4Round: 1,
      reviewStatus: 'refactor_requested',
    });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, 'main');
      expect(code).toBe(0);

      const refactorManifestPath = join(runDir, 'phase4_refactor_manifest.json');
      expect(cap.logs.join('\n')).toContain(`SPAWN_MANIFEST: ${refactorManifestPath}`);
      const manifest = JSON.parse(await readFile(refactorManifestPath, 'utf8'));
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-summary-refactor');

      const reviewManifestPath = join(runDir, 'phase4_spawn_manifest.json');
      await expect(readFile(reviewManifestPath, 'utf8')).rejects.toThrow();

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.review_status).toBe('refactor_requested');
      expect(task.phase4_round).toBe(1);
    } finally {
      cap.restore();
    }
  });

  it('a duplicated --post BEFORE the refactor subagent actually runs BLOCKs instead of reviewing the unfixed draft', async () => {
    // Adversarial-review finding: review_status='refactor_requested' meant
    // both "manifest just emitted" and "subagent finished" — indistinguishable.
    // A retried/duplicated --post landing between those two moments treated
    // the still-unedited draft as freshly reviewable, and a non-deterministic
    // LLM verdict on that phantom round could `accept` a draft that was never
    // fixed, reaching the human approval gate. The refactor subagent must
    // leave a completion marker (phase4_refactor_summary.md) that this
    // re-entry checks for, mirroring how the reviewer's own delta file gates
    // the review-verdict path.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post'); // post#1: dispatches refactor
    } finally {
      cap1.restore();
    }

    // The qa-summary-refactor subagent has NOT run yet — no completion marker exists.
    const summaryPath = join(runDir, 'context', 'phase4_refactor_summary.md');
    await expect(readFile(summaryPath, 'utf8')).rejects.toThrow();

    const cap2 = captureConsole();
    try {
      // post#2: duplicated/retried --post arrives before the subagent finishes.
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap2.errors.join('\n')).toContain('phase4_refactor_summary.md');

      // Must NOT have advanced to reviewing the still-unedited draft.
      const reviewManifestPath = join(runDir, 'phase4_spawn_manifest.json');
      await expect(readFile(reviewManifestPath, 'utf8')).rejects.toThrow();

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.review_status).toBe('refactor_requested');
    } finally {
      cap2.restore();
    }
  });

  it('re-enters review once the refactor subagent writes its completion marker and edits the draft', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post'); // post#1: dispatches refactor
    } finally {
      cap1.restore();
    }

    // Simulate the qa-summary-refactor subagent completing (draft edited + marker).
    await simulateRefactorSubagent(runDir);

    const cap2 = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(0);
      const reviewManifestPath = join(runDir, 'phase4_spawn_manifest.json');
      expect(cap2.logs.join('\n')).toContain(`SPAWN_MANIFEST: ${reviewManifestPath}`);

      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.review_status).not.toBe('refactor_requested');
    } finally {
      cap2.restore();
    }
  });
});

describe('phase 4 refactor pass must actually change the draft', () => {
  it('records a baseline digest of the draft when the refactor manifest is emitted', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_refactor_draft_digest).toBe(sha256(ORIGINAL_DRAFT));
    } finally {
      cap.restore();
    }
  });

  it('BLOCKs the re-entry when the marker exists but the draft is byte-identical', async () => {
    // The deferred residual from PR #463: the completion marker only proves the
    // subagent RAN. A pass that writes the marker and leaves the draft untouched
    // used to buy a full review round, which re-flagged the identical findings
    // — three of those exhaust MAX_ROUNDS with the draft never fixed.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post'); // post#1: dispatches refactor
    } finally {
      cap1.restore();
    }

    // The subagent wrote its marker but never edited the draft.
    await simulateRefactorSubagent(runDir, { draft: null });

    const cap2 = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap2.errors.join('\n')).toContain('BLOCKED');
      expect(cap2.errors.join('\n')).toContain(DRAFT_BASENAME);

      // No review round burned: no review manifest, round counter untouched,
      // and the run stays parked in refactor_requested so a re-dispatch resumes.
      await expect(readFile(join(runDir, 'phase4_spawn_manifest.json'), 'utf8')).rejects.toThrow();
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_round).toBe(1);
      expect(task.review_status).toBe('refactor_requested');
      expect(task.phase4_refactor_draft_digest).toBe(sha256(ORIGINAL_DRAFT));
    } finally {
      cap2.restore();
    }
  });

  it('stays BLOCKed on a retried --post, then advances once a re-dispatched pass edits the draft', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
    } finally {
      cap1.restore();
    }
    await simulateRefactorSubagent(runDir, { draft: null }); // no-op pass

    const cap2 = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, '--post')).toBe(2);
      // Retrying --post must be deterministic, not eventually let the no-op through.
      expect(await runPhase4('FEAT-1', runDir, '--post')).toBe(2);
    } finally {
      cap2.restore();
    }

    // Documented remedy: re-run step 1 (no --post) to re-dispatch the refactor.
    const cap3 = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, 'main')).toBe(0);
      expect(cap3.logs.join('\n')).toContain('phase4_refactor_manifest.json');
    } finally {
      cap3.restore();
    }
    // The re-dispatch must clear the stale marker, so the run cannot skip ahead.
    await expect(
      readFile(join(runDir, 'context', 'phase4_refactor_summary.md'), 'utf8')
    ).rejects.toThrow();

    await simulateRefactorSubagent(runDir); // this time the pass actually edits

    const cap4 = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, '--post')).toBe(0);
      expect(cap4.logs.join('\n')).toContain('phase4_spawn_manifest.json');
    } finally {
      cap4.restore();
    }
  });

  it('clears the baseline digest once a verified refactor re-enters review', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
    } finally {
      cap1.restore();
    }
    await simulateRefactorSubagent(runDir);

    const cap2 = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, '--post')).toBe(0);
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_refactor_draft_digest).toBeFalsy();
    } finally {
      cap2.restore();
    }
  });

  it('re-baselines against the current draft when the step-1 resume re-emits the refactor manifest', async () => {
    // A resume after the subagent already edited the draft must baseline the
    // EDITED content — otherwise the next pass would satisfy the check for free
    // against the digest of a draft nobody is looking at any more.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
    } finally {
      cap1.restore();
    }
    await simulateRefactorSubagent(runDir);

    const cap2 = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, 'main')).toBe(0);
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_refactor_draft_digest).toBe(sha256(REFACTORED_DRAFT));
      expect(task.review_status).toBe('refactor_requested');
    } finally {
      cap2.restore();
    }
  });

  it('warns but proceeds when the run carries no baseline digest (dispatched before this guard existed)', async () => {
    const { root, runDir } = await makeReturnPhase4Run({
      phase4Round: 1,
      reviewStatus: 'refactor_requested',
    });
    cleanupRoots.push(root);
    await simulateRefactorSubagent(runDir, { draft: null });

    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(0);
      expect(cap.errors.join('\n')).toContain('phase4_refactor_draft_digest');
      expect(cap.logs.join('\n')).toContain('phase4_spawn_manifest.json');
    } finally {
      cap.restore();
    }
  });

  it('BLOCKs the refactor dispatch when the draft file is missing, without mutating round state', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0, withDraft: false });
    cleanupRoots.push(root);
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toContain(DRAFT_BASENAME);

      await expect(
        readFile(join(runDir, 'phase4_refactor_manifest.json'), 'utf8')
      ).rejects.toThrow();
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase4_round).toBe(0);
      expect(task.review_status).not.toBe('refactor_requested');
    } finally {
      cap.restore();
    }
  });

  it('exits 2 through the real CLI entry point on a no-op refactor', async () => {
    // The in-process tests call runPhase4 directly; this proves the guard also
    // reaches the operator through phase4.mjs's main guard and process exit code.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const dispatch = spawnSync(process.execPath, [PHASE4, 'FEAT-1', runDir, '--post'], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    });
    expect(dispatch.status).toBe(0);
    expect(dispatch.stdout).toContain('phase4_refactor_manifest.json');

    await simulateRefactorSubagent(runDir, { draft: null }); // marker only, no edit

    const reentry = spawnSync(process.execPath, [PHASE4, 'FEAT-1', runDir, '--post'], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    });
    expect(reentry.status).toBe(2);
    expect(`${reentry.stdout}${reentry.stderr}`).toContain('byte-identical');
  }, 45000);

  it('names the real cause when the draft path is unreadable rather than merely absent', async () => {
    // ENOENT (never written) and EISDIR (something else occupies the path) are
    // different operator problems; reporting both as "missing" sends them
    // looking in the wrong place.
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0, withDraft: false });
    cleanupRoots.push(root);
    await mkdir(join(runDir, 'drafts', DRAFT_BASENAME), { recursive: true });

    const cap = captureConsole();
    try {
      expect(await runPhase4('FEAT-1', runDir, '--post')).toBe(2);
      expect(cap.errors.join('\n')).toContain('EISDIR');
    } finally {
      cap.restore();
    }
  });

  it('BLOCKs when the refactor pass left its marker but deleted the draft', async () => {
    const { root, runDir } = await makeReturnPhase4Run({ phase4Round: 0 });
    cleanupRoots.push(root);

    const cap1 = captureConsole();
    try {
      await runPhase4('FEAT-1', runDir, '--post');
    } finally {
      cap1.restore();
    }
    await simulateRefactorSubagent(runDir, { draft: null });
    await rm(join(runDir, 'drafts', DRAFT_BASENAME), { force: true });

    const cap2 = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap2.errors.join('\n')).toContain(DRAFT_BASENAME);
      await expect(readFile(join(runDir, 'phase4_spawn_manifest.json'), 'utf8')).rejects.toThrow();
    } finally {
      cap2.restore();
    }
  });
});
