#!/usr/bin/env node
/**
 * Phase 4: LLM-driven QA Summary review with structural refactor and approval gate.
 *
 * Pre-spawn: builds phase4_spawn_manifest.json with internal review subagent.
 * --post: validates verdict; on "return phase4" dispatches the qa-summary-refactor
 * subagent to fix the draft before the next review round — re-entering review only
 * once that pass left its completion marker AND actually changed the draft (see
 * refactorEditCheck); retries up to MAX_ROUNDS; advances to awaiting_approval on accept.
 * Awaiting approval: reads APPROVE / revision feedback and handles both.
 */

import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import {
  buildSubagentPrompt,
  buildManifest,
} from './build_summary_review_spawn_manifest.mjs';
import {
  buildSubagentPrompt as buildRefactorPrompt,
  buildManifest as buildRefactorManifest,
} from './build_summary_refactor_spawn_manifest.mjs';
import { parseVerdict, updateTaskForRerun } from './validate_summary_review.mjs';
import {
  buildSubagentPrompt as buildDraftPrompt,
  buildManifest as buildDraftManifest,
} from '../draft-generation/build_summary_draft_spawn_manifest.mjs';

const MAX_ROUNDS = 3;

// task.json field holding the SHA-256 of the draft as it stood when the
// qa-summary-refactor manifest was emitted. The refactor re-entry compares
// against it to tell a real fix from a pass that wrote its completion marker
// and changed nothing.
const DRAFT_DIGEST_KEY = 'phase4_refactor_draft_digest';

async function readJson(path, fallback = null) {
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function approvalInput() {
  const rawDecision = String(process.env.QA_SUMMARY_APPROVAL_DECISION || '').trim();
  const feedback = String(process.env.QA_SUMMARY_APPROVAL_FEEDBACK || '').trim();
  const normalizedDecision = rawDecision.toUpperCase();
  const defaultFeedback =
    ['REJECT', 'REVISE', 'CHANGES_REQUESTED', 'CHANGES REQUESTED'].includes(normalizedDecision)
      ? 'Reviewer requested revisions at the approval gate.'
      : rawDecision;
  return {
    decision: normalizedDecision,
    feedback: feedback || (rawDecision && normalizedDecision !== 'APPROVE' ? defaultFeedback : ''),
  };
}

function draftPathFor(featureKey, runDir) {
  return join(runDir, 'drafts', `${featureKey}_QA_SUMMARY_DRAFT.md`);
}

/**
 * SHA-256 of the draft on disk as `{ digest }`, or `{ error }` carrying the
 * failure's cause. Both callers BLOCK on failure and print the cause: a draft
 * that is unreadable (EACCES) or is a directory (EISDIR) is a different
 * operator problem from one that was never written (ENOENT), and reporting
 * every one of them as "missing" sends the operator looking in the wrong place.
 */
async function draftDigest(draftPath) {
  try {
    const content = await readFile(draftPath, 'utf8');
    return { digest: createHash('sha256').update(content, 'utf8').digest('hex') };
  } catch (err) {
    return { error: err?.code || err?.message || 'unknown error' };
  }
}

/**
 * Decide whether a completed qa-summary-refactor pass may re-enter review.
 *
 * A pass that reports completion over an untouched draft otherwise buys a full
 * review round that re-flags the identical findings, and three of those exhaust
 * MAX_ROUNDS with the draft never fixed. Whether the new content is *correct*
 * stays the reviewer's call on round N+1; this only catches the no-op.
 *
 * Returns `{}` to proceed, `{ warn }` to proceed unverified, `{ block }` to stop.
 */
async function refactorEditCheck({ featureKey, runDir, task, refactorSummaryPath }) {
  const draftPath = draftPathFor(featureKey, runDir);
  const baselineDigest = task[DRAFT_DIGEST_KEY];
  if (!baselineDigest) {
    return {
      warn:
        `No ${DRAFT_DIGEST_KEY} in task.json — cannot verify qa-summary-refactor changed ${draftPath}. ` +
        `(Refactor dispatched before this check existed.) Re-entering review unverified; the reviewer remains the backstop.`,
    };
  }
  const { digest: currentDigest, error } = await draftDigest(draftPath);
  if (!currentDigest) {
    return {
      block: `Cannot read ${draftPath} (${error}). qa-summary-refactor left ${refactorSummaryPath} but no readable draft to review.`,
    };
  }
  if (currentDigest !== baselineDigest) return {};
  return {
    block:
      `qa-summary-refactor wrote ${refactorSummaryPath} but ${draftPath} is byte-identical to the draft it was dispatched against — ` +
      `round ${task.phase4_round ?? 1}'s blocking findings were not applied. ` +
      `Re-run phase4.sh <feature-key> <run-dir> (no --post) to re-dispatch the refactor, then spawn it again. ` +
      `Re-entering review here would burn a MAX_ROUNDS slot re-flagging the same criteria.`,
  };
}

async function renderDraft(featureKey, runDir) {
  const draftPath = draftPathFor(featureKey, runDir);
  try {
    const content = await readFile(draftPath, 'utf8');
    console.log(content);
  } catch {
    /* ignore */
  }
}

async function markApproved(taskPath, runPath, task) {
  const ts = new Date().toISOString();
  task.overall_status = 'approved';
  task.current_phase = 'phase4';
  task.review_status = 'pass';
  task.updated_at = ts;
  await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

  const run = (await readJson(runPath, {})) ?? {};
  run.review_approved_at = ts;
  run.updated_at = ts;
  await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');
}

async function emitReviewSpawn({ featureKey, runDir, task, taskPath }) {
  const round = (task.phase4_round ?? 0) + 1;

  // Invalidate the prior round's verdict. Without this, a --post that lands
  // before the reviewer subagent writes a fresh delta (a retry, a crash, a
  // reviewer that never ran) falls through to the verdict-validation block
  // below and silently re-consumes the STALE verdict instead of BLOCKing on
  // the missing-delta check there — resurrecting an already-handled "return
  // phase4" and burning another round against unreviewed findings.
  await rm(join(runDir, 'context', 'phase4_review_delta.md'), { force: true });

  const { join: pathJoin, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const SKILL_ROOT = pathJoin(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  const rubricPaths = {
    formattingRef: pathJoin(SKILL_ROOT, 'references', 'summary-formatting.md'),
    reviewRubric: pathJoin(SKILL_ROOT, 'references', 'summary-review-rubric.md'),
  };
  const reviewNotesPath =
    round > 1 ? pathJoin(runDir, 'context', 'phase4_review_notes.md') : null;

  let approvalFeedbackPath = null;
  try {
    await readFile(join(runDir, 'context', 'approval_feedback.json'), 'utf8');
    approvalFeedbackPath = 'context/approval_feedback.json';
  } catch {
    /* no approval feedback */
  }

  const prompt = buildSubagentPrompt({
    runDir,
    featureKey,
    rubricPaths,
    reviewNotesPath,
    approvalFeedbackPath,
    round,
  });
  const manifest = buildManifest(prompt);

  const manifestPath = join(runDir, 'phase4_spawn_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`SPAWN_MANIFEST: ${manifestPath}`);
  return 0;
}

async function emitRefactorSpawn({ featureKey, runDir, task, taskPath }) {
  // task.phase4_round has already been advanced by the caller to the round
  // whose findings this refactor pass is fixing (round N's review produced
  // these findings; this dispatches the fix before round N+1 reviews it).
  const round = task.phase4_round ?? 1;
  const draftPath = draftPathFor(featureKey, runDir);
  const reviewNotesPath = join(runDir, 'context', 'phase4_review_notes.md');
  const refactorSummaryPath = join(runDir, 'context', 'phase4_refactor_summary.md');

  // Baseline the draft the editor is about to rewrite, BEFORE any state is
  // persisted, so a missing draft BLOCKs without burning the round. On the
  // step-1 resume path this re-baselines against whatever is on disk now:
  // if a prior pass already edited the draft, the next pass must change it
  // again rather than satisfy the check for free against a stale digest.
  const { digest: baselineDigest, error } = await draftDigest(draftPath);
  if (!baselineDigest) {
    console.error(
      `BLOCKED: Cannot read ${draftPath} (${error}). There is no draft for qa-summary-refactor to edit.`
    );
    return 2;
  }

  // Invalidate a stale marker from a prior round. Without this, a marker
  // left over from a PREVIOUS successful refactor could make a duplicated or
  // retried --post believe THIS round's (not-yet-run) subagent already
  // finished — see the refactor_requested re-entry check below.
  await rm(refactorSummaryPath, { force: true });

  const dispatchedTask = { ...task, [DRAFT_DIGEST_KEY]: baselineDigest };
  await writeFile(taskPath, `${JSON.stringify(dispatchedTask, null, 2)}\n`, 'utf8');

  const prompt = buildRefactorPrompt({ draftPath, reviewNotesPath, refactorSummaryPath, round });
  const manifest = buildRefactorManifest(prompt);

  const manifestPath = join(runDir, 'phase4_refactor_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`SPAWN_MANIFEST: ${manifestPath}`);
  return 0;
}

function feedbackLines(feedback) {
  return feedback
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith('- ') ? line : `- ${line}`));
}

async function queueRevisionFeedback({ featureKey, runDir, taskPath, runPath, task, feedback }) {
  const ts = new Date().toISOString();
  const feedbackPath = join(runDir, `${featureKey}_QA_SUMMARY_APPROVAL_FEEDBACK.md`);

  const approvalFeedback = {
    decision: 'REVISION_REQUESTED',
    feedback,
    recorded_at: ts,
  };
  await writeFile(
    join(runDir, 'context', 'approval_feedback.json'),
    `${JSON.stringify(approvalFeedback, null, 2)}\n`,
    'utf8'
  );
  await writeFile(
    feedbackPath,
    [
      `# QA Summary Approval Feedback — ${featureKey}`,
      '',
      '**Verdict:** FAIL',
      '',
      '## Required Fixes',
      ...feedbackLines(feedback),
      '',
    ].join('\n'),
    'utf8'
  );

  // Regenerate the draft via Phase 3 spawn with approval feedback context
  const { join: pathJoin, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const SKILL_ROOT = pathJoin(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

  const rubricPaths = {
    formattingRef: pathJoin(SKILL_ROOT, 'references', 'summary-formatting.md'),
    generationRubric: pathJoin(SKILL_ROOT, 'references', 'summary-generation-rubric.md'),
    reviewRubric: pathJoin(SKILL_ROOT, 'references', 'summary-review-rubric.md'),
  };
  const round = (task.phase3_round ?? 0) + 1;
  const reviewNotesPath =
    round > 1 ? pathJoin(runDir, 'context', 'phase3_review_notes.md') : null;

  // Embed approval feedback instruction in the prompt
  const basePrompt = buildDraftPrompt({
    runDir,
    featureKey,
    rubricPaths,
    reviewNotesPath,
    round,
  });
  const promptWithFeedback = `${basePrompt}
## Approval Feedback to Address

The user requested the following changes before approving the draft. Read \`${runDir}/context/approval_feedback.json\` and address every required fix listed.
`;
  const draftManifest = buildDraftManifest(promptWithFeedback);
  const draftManifestPath = pathJoin(runDir, 'phase4_draft_regen_manifest.json');
  await writeFile(draftManifestPath, `${JSON.stringify(draftManifest, null, 2)}\n`, 'utf8');

  task.overall_status = 'review_in_progress';
  task.current_phase = 'phase4';
  task.review_status = 'changes_requested';
  task.phase3_round = round;
  task.updated_at = ts;
  await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

  const run = (await readJson(runPath, {})) ?? {};
  run.approval_feedback_at = ts;
  run.subtask_timestamps = run.subtask_timestamps || {};
  run.subtask_timestamps.summary_approval_feedback = ts;
  run.updated_at = ts;
  await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');

  console.log(`SPAWN_MANIFEST: ${draftManifestPath}`);
  return 0;
}

export async function runPhase4(featureKey, runDir, mode = 'main') {
  const taskPath = join(runDir, 'task.json');
  const runPath = join(runDir, 'run.json');
  const task = await readJson(taskPath);
  if (!task) {
    console.error('BLOCKED: Missing task.json.');
    return 2;
  }

  // Awaiting approval: handle APPROVE or revision feedback.
  // Accepts both `--post` (documented in SKILL.md, and the convention every
  // other phase uses) and bare invocation. Gating this on `mode !== '--post'`
  // made the documented APPROVE command a silent no-op: it fell through to the
  // verdict re-read below, which found the still-accepted verdict and looped
  // back to "awaiting", reading as though approval had been rejected.
  if (task.overall_status === 'awaiting_approval') {
    const approval = approvalInput();
    if (approval.decision === 'APPROVE') {
      await markApproved(taskPath, runPath, task);
      console.log('PHASE4_APPROVED');
      return 0;
    }
    if (approval.feedback) {
      return queueRevisionFeedback({
        featureKey,
        runDir,
        taskPath,
        runPath,
        task,
        feedback: approval.feedback,
      });
    }
    await renderDraft(featureKey, runDir);
    console.error('Awaiting APPROVE or revision feedback');
    return 2;
  }

  // An approval decision supplied in a state that cannot consume it is an
  // operator error. Say so — silently ignoring it is what made the original
  // handshake bug cost an afternoon.
  //
  // Only lingering FEEDBACK is exempt, and only during the `changes_requested`
  // re-entry: that is the documented step right after supplying feedback, so
  // the variable is legitimately still in scope. A stray APPROVE is never
  // exempt -- approving while the draft is being regenerated is contradictory,
  // and letting it fall through to the re-spawn would discard it silently,
  // which is the very failure mode this guard exists to prevent.
  const strayApproval = approvalInput();
  const isFeedbackReentry =
    task.review_status === 'changes_requested' && strayApproval.decision !== 'APPROVE';
  if (!isFeedbackReentry && (strayApproval.decision || strayApproval.feedback)) {
    console.error(
      `BLOCKED: QA_SUMMARY_APPROVAL_DECISION/FEEDBACK was set, but the run is in ` +
        `overall_status "${task.overall_status ?? 'unset'}", not "awaiting_approval". ` +
        `The approval handshake is only available once phase 4 review has accepted the draft.`
    );
    return 2;
  }

  // Pre-spawn: emit review manifest
  if (mode !== '--post') {
    // A refactor spawn is still pending (e.g. the orchestrator crashed after
    // emitting it but before dispatching, and the run was resumed via this
    // documented step-1 entry point instead of --post). Re-emit the SAME
    // refactor manifest rather than silently dropping it and reviewing the
    // still-unfixed draft as though it were a fresh round.
    if (task.review_status === 'refactor_requested') {
      return emitRefactorSpawn({ featureKey, runDir, task, taskPath });
    }
    // Reset phase4_round when entering fresh (not a retry)
    if (!task.phase4_round) {
      task.phase4_round = 0;
      await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');
    }
    return emitReviewSpawn({ featureKey, runDir, task, taskPath });
  }

  // --post after draft-regen (approval feedback path): re-enter review
  if (task.review_status === 'changes_requested') {
    // Clear approval-feedback state and start Phase 4 review fresh
    task.review_status = null;
    task.phase4_round = 0;
    await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');
    return emitReviewSpawn({ featureKey, runDir, task, taskPath });
  }

  // --post after the qa-summary-refactor subagent completed: the draft has
  // just been rewritten to address the prior round's findings, so re-enter
  // review fresh. Without this branch, --post would fall through to the
  // verdict check below and re-read the still-unchanged phase4_review_delta.md
  // left on disk from the round that triggered the refactor — the exact
  // BCIN-8337 failure, where round 2 reviewed the identical unedited draft.
  //
  // The subagent's completion marker gates this: `refactor_requested` is set
  // the instant the manifest is emitted, before the subagent has run, so a
  // duplicated or retried --post landing in that window must NOT be read as
  // "the refactor finished" — it isn't, the draft is still unfixed, and
  // treating it as reviewable risks a non-deterministic verdict `accept`ing
  // content nobody actually corrected.
  if (task.review_status === 'refactor_requested') {
    const refactorSummaryPath = join(runDir, 'context', 'phase4_refactor_summary.md');
    try {
      await readFile(refactorSummaryPath, 'utf8');
    } catch {
      console.error(
        `BLOCKED: Missing ${refactorSummaryPath}. The qa-summary-refactor subagent hasn't completed yet — dispatch it before re-running --post.`
      );
      return 2;
    }

    // The marker only proves the pass RAN — this proves it also EDITED.
    const applied = await refactorEditCheck({ featureKey, runDir, task, refactorSummaryPath });
    if (applied.warn) console.error(`WARNING: ${applied.warn}`);
    if (applied.block) {
      console.error(`BLOCKED: ${applied.block}`);
      return 2;
    }

    const reviewingTask = { ...task, review_status: null, [DRAFT_DIGEST_KEY]: null };
    await writeFile(taskPath, `${JSON.stringify(reviewingTask, null, 2)}\n`, 'utf8');
    return emitReviewSpawn({ featureKey, runDir, task: reviewingTask, taskPath });
  }

  // --post: validate review verdict
  const deltaPath = join(runDir, 'context', 'phase4_review_delta.md');
  let deltaContent;
  try {
    deltaContent = await readFile(deltaPath, 'utf8');
  } catch {
    console.error('BLOCKED: Missing context/phase4_review_delta.md. Run review subagent first.');
    return 2;
  }

  const { verdict } = parseVerdict(deltaContent, 'phase4');

  if (!verdict) {
    console.error(
      'BLOCKED: Invalid verdict in phase4_review_delta.md — expected "- accept" or "- return phase4".'
    );
    return 2;
  }

  if (verdict === 'accept') {
    const ts = new Date().toISOString();
    task.overall_status = 'awaiting_approval';
    task.current_phase = 'phase4';
    task.review_status = 'pass';
    task.return_to_phase = null;
    task.updated_at = ts;
    await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

    const run = (await readJson(runPath, {})) ?? {};
    run.review_completed_at = ts;
    run.subtask_timestamps = run.subtask_timestamps || {};
    run.subtask_timestamps.summary_review = ts;
    run.updated_at = ts;
    await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');

    await renderDraft(featureKey, runDir);
    console.error('Awaiting APPROVE or revision feedback');
    return 2;
  }

  // verdict === 'return phase4'
  const currentRound = task.phase4_round ?? 0;
  if (currentRound >= MAX_ROUNDS) {
    console.error(
      `BLOCKED: Phase 4 failed to converge after ${MAX_ROUNDS} rounds — review context/phase4_review_delta.md for blocking criteria.`
    );
    return 2;
  }

  // The refactor subagent needs the reviewer's findings to act on. Check
  // before mutating any state so a missing file BLOCKs cleanly and a retry
  // (once the reviewer has actually written its notes) starts clean.
  const reviewNotesPath = join(runDir, 'context', 'phase4_review_notes.md');
  try {
    await readFile(reviewNotesPath, 'utf8');
  } catch {
    console.error(`BLOCKED: Missing ${reviewNotesPath}. Run review subagent first.`);
    return 2;
  }

  const newRound = currentRound + 1;
  const updatedTask = {
    ...updateTaskForRerun(task, 'phase4', newRound),
    review_status: 'refactor_requested',
  };

  // emitRefactorSpawn persists this — it is the step that knows the draft
  // baseline, and it must not leave the round advanced on disk if the draft
  // it is supposed to hand the editor turns out to be missing.
  return emitRefactorSpawn({ featureKey, runDir, task: updatedTask, taskPath });
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  const mode = process.argv[4] || 'main';
  if (!featureKey || !runDir) {
    console.error('Usage: phase4.mjs <feature-key> <run-dir> [--post]');
    process.exit(1);
  }
  const code = await runPhase4(featureKey, runDir, mode);
  process.exit(code);
}

if (process.argv[1]?.includes('phase4.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
