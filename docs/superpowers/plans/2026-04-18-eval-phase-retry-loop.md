# Eval Harness Per-Phase Retry Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wrap `runPhaseAsync` in a bounded round-retry loop for phase4a–phase6 in the qa-plan-orchestrator eval harness, with validator-derived feedback injection between rounds and a deterministic failure report when `MAX_PHASE_ROUNDS` is exhausted — so a stochastic agent miss no longer blocks the entire benchmark.

**Architecture:** Four new pure ESM modules in `benchmarks/qa-plan-v2/lib/` (roundLoop, enhancementHints, feedbackFile, failureReport). Additive refactor of `postValidatePhase*` in `runPhase.mjs` to emit a structured JSON post-validation record. `promptBuilders.loadRoundFeedback` prepends a bounded feedback block to the task description when round > 1. `run-eval.mjs` branches on `RETRY_PHASES` to call `runPhaseWithRetries` (injection-based hook for feedback write + round bump). `aggregate.mjs` + `dashboard.mjs` expose `round1_pass_rate` and rescue/exhausted counts.

**Tech Stack:** Node 22+ ESM, vitest, native `fetch`, no new runtime deps.

**Reference spec:** [docs/superpowers/specs/2026-04-18-eval-phase-retry-loop-design.md](docs/superpowers/specs/2026-04-18-eval-phase-retry-loop-design.md)

**Repo root:** `/Users/xuyin/Documents/Repository/qa-skills` (worktree path: `.claude/worktrees/affectionate-almeida-4e9ed9`). All `cd` commands use the worktree path.

**Branch:** `claude/affectionate-almeida-4e9ed9` (already checked out).

**Running tests:** `source "$HOME/.nvm/nvm.sh" && nvm use 22 && npx vitest run <path>`. The repo uses `npm test` → `vitest run`. Each task shows the targeted test command.

---

## File Structure

### New files
| Path | Purpose |
| --- | --- |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs` | Pure mapping: validator name → `{why_summary, enhancement_suggestion}` |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs` | Write/read/delete `<runDir>/context/<phase>_round_feedback.md` |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs` | Pure `renderFailureReport(...)` producing the markdown report body |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs` | Pure `runPhaseWithRetries({runPhaseOnce, postFailureHook, ...})` |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs` | Coverage test for hint table |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs` | I/O tests with tmp dir |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs` | Markdown snapshot tests |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs` | Unit tests with injected fake `runPhaseOnce` |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs` | End-to-end test with fake phase subprocess |

### Modified files
| Path | Change |
| --- | --- |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | New `writePostValidationRecord` helper; refactor `postValidatePhase4a/4b/5a/5b/6` to accumulate validators |
| `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` | New `loadRoundFeedback`; prepend feedback block when `<phase>_round > 0` and file exists |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs` | `RETRY_PHASES` set; `getMaxRounds`; `handleRoundFailure`; branch on `RETRY_PHASES` to call `runPhaseWithRetries`; merge `rounds[]` into `eval/<phase>.json`; new stderr summary |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs` | `round1_pass_rate`, `retry_rescue_count`, `exhausted_count` headlines |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs` | Heatmap amber color for rescue; tooltip shows `round/max`; link to failure report |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md` | Document `MAX_PHASE_ROUNDS`, `RETRY_PHASES`, failure report location |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs` | Extend with round headline assertions |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs` | Extend with amber-color + link assertions |
| `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs` | Feedback-prepend branch coverage |

---

## Task 1: Enhancement hints table

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs`

**Context:** The spec (§7) keys hints on the snake_case `label` argument passed to `assertValidation` in `runPhase.mjs` for phase4a–phase6 post-validators. The full list (35 labels) is already enumerated in the spec; Task 1 populates the table and proves every label has a non-fallback entry.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { ENHANCEMENT_HINTS, getHint, toSnakeCase } from '../enhancementHints.mjs'

// Labels are the exact strings passed to assertValidation(result, label) in
// skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs for phase4a-phase6.
// Keep this list in sync with postValidatePhase4a/4b/5a/5b/6.
const POST_VALIDATOR_LABELS = [
  // phase4a
  'phase4a round progression', 'phase4a subcategory draft',
  'phase4a draft', 'phase4a journey synthesis table',
  // phase4b
  'phase4b round progression', 'phase4b coverage preservation',
  'phase4b journey synthesis preservation', 'phase4b category layering',
  'phase4b canonical layer completeness', 'phase4b hierarchy',
  'phase4b executable steps', 'phase4b e2e minimum',
  // phase5a
  'phase5a context coverage audit', 'phase5a coverage preservation audit',
  'phase5a section review checklist', 'phase5a artifact inventory coverage',
  'phase5a journey synthesis preservation', 'phase5a review delta',
  'phase5a executable steps', 'phase5a round progression',
  'phase5a acceptance gate',
  // phase5b
  'phase5b round progression', 'phase5b executable steps',
  'phase5b reviewed coverage preservation',
  'phase5b journey synthesis preservation', 'phase5b checkpoint audit',
  'phase5b checkpoint delta',
  // phase6
  'phase6 round progression', 'phase6 reviewed coverage preservation',
  'phase6 journey synthesis preservation', 'phase6 final layering',
  'phase6 executable steps', 'phase6 hierarchy', 'phase6 e2e minimum',
  'phase6 quality delta',
]

describe('enhancementHints', () => {
  it('toSnakeCase normalizes labels to snake_case identifiers', () => {
    expect(toSnakeCase('phase4a journey synthesis table')).toBe('phase4a_journey_synthesis_table')
    expect(toSnakeCase('Phase6  Quality   Delta')).toBe('phase6_quality_delta')
  })

  it('every post-validator label has a dedicated hint entry', () => {
    const missing = []
    for (const label of POST_VALIDATOR_LABELS) {
      const key = toSnakeCase(label)
      if (!Object.prototype.hasOwnProperty.call(ENHANCEMENT_HINTS, key)) {
        missing.push(key)
      }
    }
    expect(missing).toEqual([])
  })

  it('each hint entry has both why_summary and enhancement_suggestion', () => {
    for (const [name, hint] of Object.entries(ENHANCEMENT_HINTS)) {
      expect(hint.why_summary, `${name}.why_summary`).toBeTypeOf('string')
      expect(hint.why_summary.length, `${name}.why_summary non-empty`).toBeGreaterThan(10)
      expect(hint.enhancement_suggestion, `${name}.enhancement_suggestion`).toBeTypeOf('string')
      expect(hint.enhancement_suggestion.length, `${name}.enhancement_suggestion non-empty`).toBeGreaterThan(10)
    }
  })

  it('getHint returns fallback for unknown names', () => {
    const hint = getHint('made_up_validator_name')
    expect(hint.why_summary).toMatch(/made_up_validator_name/)
    expect(hint.enhancement_suggestion).toMatch(/no targeted enhancement hint/i)
  })

  it('getHint returns the table entry for known names', () => {
    const hint = getHint('phase4a_journey_synthesis_table')
    expect(hint.why_summary).toMatch(/journey/i)
    expect(hint.enhancement_suggestion).toMatch(/prompt/i)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/affectionate-almeida-4e9ed9
source "$HOME/.nvm/nvm.sh" && nvm use 22
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs
```

Expected: FAIL with `Cannot find module '../enhancementHints.mjs'`.

- [ ] **Step 3: Create the module**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs`:

```javascript
/**
 * enhancementHints.mjs — deterministic mapping from post-validator identifiers
 * to human-readable "why failed" + "how to enhance" guidance. Keys are the
 * snake_case form of the `label` argument passed to assertValidation() in
 * skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs for phase4a-phase6.
 *
 * Keep this table aligned with postValidatePhase4a/4b/5a/5b/6. The companion
 * test (enhancementHints.test.mjs) enumerates the labels and will fail loudly
 * if one is missing — that's the guardrail, not a convention.
 */

export function toSnakeCase(label) {
  return String(label).trim().toLowerCase().replace(/\s+/g, '_')
}

export const ENHANCEMENT_HINTS = {
  // ---- phase4a ----
  phase4a_round_progression: {
    why_summary: 'phase4a draft was written to an unexpected round slot (e.g. reused r1 on retry).',
    enhancement_suggestion: 'Verify task.phase4a_round is advanced before re-spawn; ensure the agent writes to the exact output_file path from the manifest.',
  },
  phase4a_subcategory_draft: {
    why_summary: 'Subcategory draft structure failed validation (missing top layer, malformed bullets, or out-of-scope placement).',
    enhancement_suggestion: 'Quote the phase4a-contract scaffold verbatim in the prompt and restate the subcategory bullet vs scenario bullet distinction.',
  },
  phase4a_draft: {
    why_summary: 'Executable-steps check failed — likely banned generic phrase or non-atomic leaf step.',
    enhancement_suggestion: 'Enumerate GENERIC_EXPECTED_RESULT_PHRASES inline in the phase4a prompt and require observable expected-result wording.',
  },
  phase4a_journey_synthesis_table: {
    why_summary: 'Agent skipped the `## Journey Synthesis Table` heading required for user_facing features.',
    enhancement_suggestion: 'Move the journey-table requirement into the phase4a final checklist (not just tail prose) and show a minimal table template.',
  },

  // ---- phase4b ----
  phase4b_round_progression: {
    why_summary: 'phase4b draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase4b_round is advanced before re-spawn and that the prompt references the new output_file path.',
  },
  phase4b_coverage_preservation: {
    why_summary: 'phase4b draft dropped or renamed scenarios that were present in the phase4a input draft.',
    enhancement_suggestion: 'Add an explicit "DO NOT DROP SCENARIOS" rule and include the full phase4a draft in the prompt for reference.',
  },
  phase4b_journey_synthesis_preservation: {
    why_summary: 'phase4b reshaped or removed the journey synthesis table that was present in the phase4a input.',
    enhancement_suggestion: 'Require the journey synthesis table to be copied through phase4b verbatim; only top-layer grouping is editable.',
  },
  phase4b_category_layering: {
    why_summary: 'Top-category grouping produced by phase4b does not follow the canonical layer rules.',
    enhancement_suggestion: 'Quote the canonical top-layer list in the prompt and require each scenario to live under exactly one canonical category.',
  },
  phase4b_canonical_layer_completeness: {
    why_summary: 'phase4b omitted a canonical category that the feature classification requires.',
    enhancement_suggestion: 'Enumerate the required canonical categories for this feature classification in the prompt and require placeholder empty categories when content is absent.',
  },
  phase4b_hierarchy: {
    why_summary: 'XMindMark hierarchy in phase4b draft has malformed indentation or nesting.',
    enhancement_suggestion: 'Show the indent rubric (top layer `-`, subcategory `    -`, scenario `        *`) inline in the prompt with a worked example.',
  },
  phase4b_executable_steps: {
    why_summary: 'Executable-steps check failed in phase4b (banned phrase or non-atomic leaf).',
    enhancement_suggestion: 'Carry forward the phase4a banned-phrase self-audit into phase4b and re-check every leaf step after top-layer grouping.',
  },
  phase4b_e2e_minimum: {
    why_summary: 'phase4b draft falls below the minimum end-to-end scenario count for this feature classification.',
    enhancement_suggestion: 'State the minimum scenarios-per-canonical-layer rule explicitly in the prompt; reference coverage_ledger.',
  },

  // ---- phase5a ----
  phase5a_context_coverage_audit: {
    why_summary: 'phase5a review_notes does not audit every required context artifact (supporting issues or deep-research topics).',
    enhancement_suggestion: 'Require review_notes to contain a `## Supporting Context Audit` section with one bullet per supporting issue and deep-research topic.',
  },
  phase5a_coverage_preservation_audit: {
    why_summary: 'phase5a review_notes does not enumerate coverage preservation from input to output draft.',
    enhancement_suggestion: 'Require a `## Coverage Preservation Audit` table listing each scenario dropped/added/renamed with justification.',
  },
  phase5a_section_review_checklist: {
    why_summary: 'phase5a review_notes is missing one or more rubric sections.',
    enhancement_suggestion: 'Paste the review-rubric-phase5a.md headings into the prompt and require a matching section for each.',
  },
  phase5a_artifact_inventory_coverage: {
    why_summary: 'phase5a review_notes did not inventory every context artifact present in runDir/context.',
    enhancement_suggestion: 'Pre-populate the artifact inventory list in the prompt from runDir/context/artifact_lookup_<featureId>.md.',
  },
  phase5a_journey_synthesis_preservation: {
    why_summary: 'phase5a output draft reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase5a and state this explicitly in the prompt.',
  },
  phase5a_review_delta: {
    why_summary: 'phase5a review_delta is missing the required disposition line (accept or return phase5a).',
    enhancement_suggestion: 'Require `review_delta.md` to end with `## Final Disposition` followed by `- accept` or `- return phase5a`.',
  },
  phase5a_executable_steps: {
    why_summary: 'Executable-steps check failed in phase5a output draft.',
    enhancement_suggestion: 'Require phase5a to re-run the leaf-step audit after every refactor and include the banlist inline.',
  },
  phase5a_round_progression: {
    why_summary: 'phase5a output draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase5a_round is advanced before re-spawn; ensure prompt includes the correct output_file.',
  },
  phase5a_acceptance_gate: {
    why_summary: 'phase5a issued an accept verdict while blocking request requirements or pack rows remain unresolved.',
    enhancement_suggestion: 'Inline the unresolved-blocking-requirements list in the prompt; forbid accept while any remain.',
  },

  // ---- phase5b ----
  phase5b_round_progression: {
    why_summary: 'phase5b draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase5b_round is advanced before re-spawn; ensure prompt references the correct output path.',
  },
  phase5b_executable_steps: {
    why_summary: 'Executable-steps check failed in phase5b output draft.',
    enhancement_suggestion: 'Carry the banned-phrase self-audit forward to phase5b; re-run after checkpoint refactor.',
  },
  phase5b_reviewed_coverage_preservation: {
    why_summary: 'phase5b dropped or renamed scenarios versus the phase5a input draft.',
    enhancement_suggestion: 'Require an explicit coverage-diff section in checkpoint_audit; forbid scenario drops without justification.',
  },
  phase5b_journey_synthesis_preservation: {
    why_summary: 'phase5b reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase5b; state this in the prompt.',
  },
  phase5b_checkpoint_audit: {
    why_summary: 'phase5b checkpoint_audit.md is missing required sections or analog-row coverage.',
    enhancement_suggestion: 'Paste the review-rubric-phase5b.md checkpoints into the prompt and require a matching section per checkpoint.',
  },
  phase5b_checkpoint_delta: {
    why_summary: 'phase5b checkpoint_delta is missing the disposition line (accept | return phase5a | return phase5b).',
    enhancement_suggestion: 'Require checkpoint_delta.md to end with `## Final Disposition` and one of the three allowed verdicts.',
  },

  // ---- phase6 ----
  phase6_round_progression: {
    why_summary: 'phase6 draft was written to an unexpected round slot.',
    enhancement_suggestion: 'Verify task.phase6_round is advanced before re-spawn; ensure prompt references the correct output path.',
  },
  phase6_reviewed_coverage_preservation: {
    why_summary: 'phase6 dropped or renamed scenarios versus the phase5b input draft.',
    enhancement_suggestion: 'Forbid scenario changes in phase6 except for final polish; state "no coverage changes" explicitly in the prompt.',
  },
  phase6_journey_synthesis_preservation: {
    why_summary: 'phase6 reshaped the journey synthesis table.',
    enhancement_suggestion: 'Treat the journey synthesis table as immutable during phase6; state this in the prompt.',
  },
  phase6_final_layering: {
    why_summary: 'Final layering check failed — canonical top layers are missing scenarios or coverage_ledger rows are unreferenced.',
    enhancement_suggestion: 'Show the coverage_ledger rows in the prompt and require each row to map to at least one scenario in the final draft.',
  },
  phase6_executable_steps: {
    why_summary: 'Executable-steps check failed in phase6 final draft.',
    enhancement_suggestion: 'Require phase6 final-polish pass to re-run the banned-phrase and atomic-step audits before returning.',
  },
  phase6_hierarchy: {
    why_summary: 'XMindMark hierarchy in phase6 final draft has malformed indentation or nesting.',
    enhancement_suggestion: 'Show the indent rubric inline and require XMindMark-validator-clean output as part of the final checklist.',
  },
  phase6_e2e_minimum: {
    why_summary: 'phase6 final draft falls below the minimum end-to-end scenario count.',
    enhancement_suggestion: 'State the per-canonical-layer minimum explicitly; require journey synthesis table presence for user_facing.',
  },
  phase6_quality_delta: {
    why_summary: 'quality_delta.md is missing required sections (deep-research coverage, pack-backed preservation, or before/after).',
    enhancement_suggestion: 'Paste the quality_delta template into the prompt with a worked example showing each required section.',
  },
}

export function getHint(validatorName) {
  const hit = ENHANCEMENT_HINTS[validatorName]
  if (hit) return hit
  return {
    why_summary: `Validator "${validatorName}" failed. See post-validation record for specific excerpts.`,
    enhancement_suggestion: 'No targeted enhancement hint — inspect the draft and validator output manually, then add an entry to enhancementHints.mjs.',
  }
}
```

- [ ] **Step 4: Run the test and confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs
```

Expected: PASS, 5/5 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/enhancementHints.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/enhancementHints.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): enhancement-hints table for phase4a-6 validators (#113)

Pure mapping from snake_case post-validator identifier to
{why_summary, enhancement_suggestion}. Coverage test enumerates every
label passed to assertValidation() in runPhase.mjs for phase4a-phase6
and asserts each has a non-fallback entry.
EOF
)"
```

---

## Task 2: Post-validation record helper in runPhase.mjs

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` (extend)

**Context:** `assertValidation` at [runPhase.mjs:688](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:688) throws on first failure, which loses downstream validator signal. We add a `runValidations(phaseId, runDir, checks)` helper that (a) runs every validator, (b) writes `<runDir>/eval/<phase>_post_validation.json`, (c) throws the first failure (preserving existing exit-code + error-message contract). Each `postValidatePhase4a/4b/5a/5b/6` is refactored to use this helper.

- [ ] **Step 1: Write the failing test**

Add to `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` (create file if missing; if it exists, append a new `describe` block):

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runValidations, __testing } from '../lib/runPhase.mjs'

describe('runValidations', () => {
  it('writes post_validation.json with every validator result and throws first failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a round progression', result: { ok: true, failures: [], warnings: [] } },
        { label: 'phase4a subcategory draft', result: { ok: false, failures: ['missing top layer'], warnings: [] } },
        { label: 'phase4a draft', result: { ok: false, failures: ['banned phrase'], warnings: [] } },
      ]
      await expect(runValidations('phase4a', runDir, checks))
        .rejects.toThrow(/phase4a subcategory draft validation failed: missing top layer/)

      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(false)
      expect(record.validators).toEqual([
        { name: 'phase4a_round_progression', ok: true, failures: [] },
        { name: 'phase4a_subcategory_draft', ok: false, failures: ['missing top layer'] },
        { name: 'phase4a_draft', ok: false, failures: ['banned phrase'] },
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes ok=true record and does not throw when all checks pass', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a subcategory draft', result: { ok: true, failures: [], warnings: [] } },
      ]
      await runValidations('phase4a', runDir, checks)
      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(true)
      expect(record.validators[0].ok).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/affectionate-almeida-4e9ed9
source "$HOME/.nvm/nvm.sh" && nvm use 22
npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```

Expected: FAIL with `runValidations is not a function` (or similar import error).

- [ ] **Step 3: Add `runValidations` helper and `writePostValidationRecord`**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, add near the existing `assertValidation` function (around line 688):

```javascript
async function writePostValidationRecord(runDir, phaseId, validators) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(
    join(evalDir, `${phaseId}_post_validation.json`),
    JSON.stringify({ ok: validators.every((v) => v.ok), validators }, null, 2) + '\n',
    'utf8',
  )
}

function labelToSnake(label) {
  return String(label).trim().toLowerCase().replace(/\s+/g, '_')
}

// Accumulating validator runner. Mirrors assertValidation semantics (prints
// warnings, throws first failure) but also writes a structured post-validation
// record under <runDir>/eval/<phaseId>_post_validation.json so the eval harness
// can seed round feedback.
//
// `checks` is an array of { label, result, advisoryContext? } — the caller
// computes `result` (so validator argument order stays under its control) and
// passes it through pre-computed.
export async function runValidations(phaseId, runDir, checks) {
  const validators = checks.map(({ label, result }) => ({
    name: labelToSnake(label),
    ok: Boolean(result.ok),
    failures: Array.isArray(result.failures) ? result.failures : [],
  }))
  // Surface any warnings identically to assertValidation
  for (const { label, result, advisoryContext } of checks) {
    for (const warning of result.warnings || []) {
      console.log(`${label} advisory: ${warning}`)
      if (advisoryContext) {
        appendAdvisory(advisoryContext.run, advisoryContext.phaseId, label, warning)
      }
    }
  }
  await writePostValidationRecord(runDir, phaseId, validators)
  const firstFailure = checks.find(({ result }) => !result.ok)
  if (firstFailure) {
    throw new Error(`${firstFailure.label} validation failed: ${firstFailure.result.failures.join('; ')}`)
  }
}
```

Also add `runValidations` to the exports (near `export async function runPhaseCli` at line 81 — look for any other `export`s and co-locate).

- [ ] **Step 4: Run the test to confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```

Expected: PASS for the two new `runValidations` tests. (Existing tests in the file — if any — should also still pass.)

- [ ] **Step 5: Refactor `postValidatePhase4a`**

Replace the body of `postValidatePhase4a` at [runPhase.mjs:510](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:510):

```javascript
async function postValidatePhase4a(featureId, runDir, state) {
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const content = await readRequiredText(draftPath)
  await runValidations('phase4a', runDir, [
    { label: 'phase4a round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4a', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4a subcategory draft', result: validatePhase4aSubcategoryDraft(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4a draft', result: validateExecutableSteps(content) },
    { label: 'phase4a journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) },
  ])
  state.task.current_phase = 'phase_4a_subcategory_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4a')
  state.run.draft_generated_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_4A_COMPLETE')
}
```

- [ ] **Step 6: Refactor `postValidatePhase4b`**

Replace the body of `postValidatePhase4b` at [runPhase.mjs:528](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:528):

```javascript
async function postValidatePhase4b(runDir, state) {
  const featureId = state.task.feature_id
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase4b')
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4b')
  const [beforeContent, content] = await Promise.all([
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  await runValidations('phase4b', runDir, [
    { label: 'phase4b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4b coverage preservation', result: validateDraftCoveragePreservation(beforeContent, content, { allowTopLayerChange: true }) },
    { label: 'phase4b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, content) },
    { label: 'phase4b category layering', result: validatePhase4bCategoryLayering(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4b canonical layer completeness', result: validateCanonicalLayerCompleteness(content, buildCanonicalCompletenessContext(state.task)) },
    { label: 'phase4b hierarchy', result: validateXMindMarkHierarchy(content) },
    { label: 'phase4b executable steps', result: validateExecutableSteps(content) },
    { label: 'phase4b e2e minimum', result: validateE2EMinimum(content, { featureClassification: resolveFeatureClassification(state.task) }) },
  ])
  state.task.current_phase = 'phase_4b_top_category_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4b')
  state.run.draft_generated_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_4B_COMPLETE')
}
```

- [ ] **Step 7: Refactor `postValidatePhase5a`**

Replace the body of `postValidatePhase5a` at [runPhase.mjs:551](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:551):

```javascript
async function postValidatePhase5a(featureId, runDir, state) {
  const reviewNotesPath = join(runDir, 'context', `review_notes_${featureId}.md`)
  const reviewDeltaPath = join(runDir, 'context', `review_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a')
  const afterPath = await resolveDraftPath(state.task, runDir, 'phase5a')

  const reviewNotesContent = await readRequiredText(reviewNotesPath)
  const reviewDeltaContent = await readRequiredText(reviewDeltaPath)
  const beforeContent = await readRequiredText(beforePath)
  const afterContent = await readRequiredText(afterPath)
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    throw new Error('phase5a requires the latest draft to differ from the input draft when verdict is not accept')
  }

  const auditReqs = await listContextAuditRequirements(runDir, featureId)
  const roundProgression = validateRoundProgression({ task: state.task, phaseId: 'phase5a', producedDraftPath: afterPath, expectedDraftPath: '' })
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)

  await runValidations('phase5a', runDir, [
    { label: 'phase5a context coverage audit', result: validateContextCoverageAudit(reviewNotesContent, auditReqs, {
      requireSupportingAuditSection: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requireDeepResearchAuditSection: Array.isArray(state.task.deep_research_topics) && state.task.deep_research_topics.length > 0,
    }) },
    { label: 'phase5a coverage preservation audit', result: validateCoveragePreservationAudit(reviewNotesContent, beforeContent, afterContent) },
    { label: 'phase5a section review checklist', result: validateSectionReviewChecklist(reviewNotesContent) },
    { label: 'phase5a artifact inventory coverage', result: validateArtifactInventoryCoverage(reviewNotesContent) },
    { label: 'phase5a journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent) },
    { label: 'phase5a review delta', result: validateReviewDelta(reviewDeltaContent) },
    { label: 'phase5a executable steps', result: validateExecutableSteps(afterContent) },
    { label: 'phase5a round progression', result: roundProgression },
    { label: 'phase5a acceptance gate', result: validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundProgression.failures, {
      unsatisfiedBlockingRequirements: collectUnsatisfiedBlockingRequirements(requestFulfillment),
      unresolvedPackRows: collectUnresolvedPackRows(coverageLedger?.candidates || []),
    }) },
  ])

  state.task.current_phase = 'phase_5a_review_refactor'
  state.task.return_to_phase = extractReturnToPhase(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition'])
  updateLatestDraftMetadata(state.task, afterPath, 'phase5a')
  state.run.review_completed_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5A_COMPLETE')
}
```

- [ ] **Step 8: Refactor `postValidatePhase5b`**

Replace the body of `postValidatePhase5b` at [runPhase.mjs:610](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:610):

```javascript
async function postValidatePhase5b(featureId, runDir, state) {
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase5b')
  const checkpointAuditPath = join(runDir, 'context', `checkpoint_audit_${featureId}.md`)
  const checkpointDeltaPath = join(runDir, 'context', `checkpoint_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5b')
  const [checkpointAuditContent, checkpointDeltaContent, beforeContent, afterContent] = await Promise.all([
    readRequiredText(checkpointAuditPath),
    readRequiredText(checkpointDeltaPath),
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(checkpointDeltaContent)) {
    throw new Error('phase5b requires the latest draft to differ from the input draft when verdict is not accept')
  }

  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  await runValidations('phase5b', runDir, [
    { label: 'phase5b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase5b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase5b executable steps', result: validateExecutableSteps(afterContent) },
    { label: 'phase5b reviewed coverage preservation', result: validateDraftCoveragePreservation(beforeContent, afterContent) },
    { label: 'phase5b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent) },
    { label: 'phase5b checkpoint audit', result: validateCheckpointAudit(checkpointAuditContent, {
      requiredAnalogRowIds: collectRequiredAnalogRowIds(coverageLedger?.candidates || []),
      unresolvedBlockingAnalogRowIds: collectUnresolvedBlockingAnalogRowIds(coverageLedger?.candidates || []),
    }) },
    { label: 'phase5b checkpoint delta', result: validateCheckpointDelta(checkpointDeltaContent) },
  ])

  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const unsatisfiedBlockingRequirements = collectUnsatisfiedBlockingRequirements(requestFulfillment)
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`phase5b cannot recommend shipment while blocking request requirements remain unsatisfied: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }

  state.task.current_phase = 'phase_5b_checkpoint_refactor'
  state.task.return_to_phase = extractReturnToPhase(checkpointDeltaContent, ['## Final Disposition'])
  updateLatestDraftMetadata(state.task, draftPath, 'phase5b')
  state.run.review_completed_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5B_COMPLETE')
}
```

- [ ] **Step 9: Refactor `postValidatePhase6`**

Replace the body of `postValidatePhase6` at [runPhase.mjs:651](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:651):

```javascript
async function postValidatePhase6(runDir, state) {
  const featureId = state.task.feature_id
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase6')
  const qualityDeltaPath = join(runDir, 'context', `quality_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase6')
  const beforeContent = await readRequiredText(beforePath)
  const draftContent = await readRequiredText(draftPath)
  const qualityDeltaContent = await readRequiredText(qualityDeltaPath)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)

  const advisoryCtx6 = { run: state.run, phaseId: 'phase6' }
  await runValidations('phase6', runDir, [
    { label: 'phase6 round progression', advisoryContext: advisoryCtx6, result: validateRoundProgression({ task: state.task, phaseId: 'phase6', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase6 reviewed coverage preservation', advisoryContext: advisoryCtx6, result: validateDraftCoveragePreservation(beforeContent, draftContent) },
    { label: 'phase6 journey synthesis preservation', advisoryContext: advisoryCtx6, result: validateJourneySynthesisTablePreservation(beforeContent, draftContent) },
    { label: 'phase6 final layering', advisoryContext: advisoryCtx6, result: validateFinalLayering(draftContent, { minScenariosPerCanonical: 2, coverageLedger }) },
    { label: 'phase6 executable steps', advisoryContext: advisoryCtx6, result: validateExecutableSteps(draftContent) },
    { label: 'phase6 hierarchy', advisoryContext: advisoryCtx6, result: validateXMindMarkHierarchy(draftContent) },
    { label: 'phase6 e2e minimum', advisoryContext: advisoryCtx6, result: validateE2EMinimum(draftContent, {
      featureClassification: resolveFeatureClassification(state.task),
      requireJourneySynthesisTable: resolveFeatureClassification(state.task) === 'user_facing',
    }) },
    { label: 'phase6 quality delta', advisoryContext: advisoryCtx6, result: validateQualityDelta(qualityDeltaContent, {
      deep_research_topics: Array.isArray(state.task.deep_research_topics) ? state.task.deep_research_topics : [],
      hasSupportingContext: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requirePackBackedPreservation: Array.isArray(coverageLedger?.candidates) && coverageLedger.candidates.length > 0,
      beforeContent,
      afterContent: draftContent,
    }) },
  ])

  state.task.current_phase = 'phase_6_quality_refactor'
  state.task.return_to_phase = extractReturnToPhase(qualityDeltaContent, ['## Verdict'])
  updateLatestDraftMetadata(state.task, draftPath, 'phase6')
  state.run.refactor_completed_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_6_COMPLETE')
}
```

- [ ] **Step 10: Run the full qa-plan-orchestrator test suite**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/
```

Expected: PASS. Pre-existing tests should continue to pass (the refactor is behavior-preserving for production callers — same first-failure exit, same error text).

- [ ] **Step 11: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
git commit -m "$(cat <<'EOF'
refactor(runPhase): accumulate validator failures + write post-validation record (#113)

Adds runValidations() helper that runs every check, writes
<runDir>/eval/<phase>_post_validation.json, then throws the first
failure (preserving existing assertValidation semantics). Refactors
postValidatePhase4a/4b/5a/5b/6 to use it. The structured record lets
the eval-harness retry loop seed feedback files with every missed
validator, not just the first.
EOF
)"
```

---

## Task 3: Feedback file module

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs`

**Context:** Writes `<runDir>/context/<phaseId>_round_feedback.md` with bounded validator summaries (spec §6). Provides `readFeedbackFile` for the prompt builder consumer and `deleteFeedbackFile` for cleanup on round success.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFeedbackFile, readFeedbackFile, deleteFeedbackFile, FEEDBACK_LINE_LIMIT } from '../feedbackFile.mjs'

function tmpRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'feedback-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  return dir
}

describe('feedbackFile', () => {
  it('writes YAML frontmatter + one section per failing validator, skipping passing ones', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [
          { name: 'phase4a_round_progression', ok: true, failures: [] },
          { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['user_facing draft missing a journey synthesis table'] },
          { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - The editor remains usable'] },
        ],
      })
      const content = readFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'), 'utf8')
      expect(content).toMatch(/^---\n/)
      expect(content).toMatch(/phase: phase4a\n/)
      expect(content).toMatch(/round_failed: 1\n/)
      expect(content).toMatch(/next_round: 2\n/)
      expect(content).toMatch(/- phase4a_journey_synthesis_table\n/)
      expect(content).toMatch(/- phase4a_draft\n/)
      expect(content).not.toMatch(/- phase4a_round_progression\n/) // skip passing
      expect(content).toMatch(/## phase4a_journey_synthesis_table\n/)
      expect(content).toMatch(/## phase4a_draft\n/)
      expect(content).toMatch(/Enhancement hint: .+journey-table/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('overwrites an existing feedback file', async () => {
    const runDir = tmpRunDir()
    try {
      const path = join(runDir, 'context', 'phase4a_round_feedback.md')
      writeFileSync(path, 'STALE CONTENT FROM PREVIOUS ROUND', 'utf8')
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 2,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }],
      })
      const content = readFileSync(path, 'utf8')
      expect(content).not.toMatch(/STALE CONTENT/)
      expect(content).toMatch(/round_failed: 2/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('truncates to FEEDBACK_LINE_LIMIT lines and appends a truncated marker', async () => {
    const runDir = tmpRunDir()
    try {
      const validators = Array.from({ length: 40 }, (_, i) => ({
        name: `phase4a_dummy_validator_${i}`,
        ok: false,
        failures: [`failure message ${i} `.repeat(20)],
      }))
      await writeFeedbackFile({ runDir, phaseId: 'phase4a', round: 1, validators })
      const content = readFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'), 'utf8')
      const lines = content.split('\n')
      expect(lines.length).toBeLessThanOrEqual(FEEDBACK_LINE_LIMIT + 2) // + trailing marker/newline
      expect(content).toMatch(/# truncated/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('readFeedbackFile returns null when the file is absent', async () => {
    const runDir = tmpRunDir()
    try {
      const out = await readFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(out).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('readFeedbackFile returns the file contents when present', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }],
      })
      const out = await readFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(out).toMatch(/phase4a_draft/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('deleteFeedbackFile removes the file and tolerates missing file', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }],
      })
      const path = join(runDir, 'context', 'phase4a_round_feedback.md')
      expect(existsSync(path)).toBe(true)
      await deleteFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(existsSync(path)).toBe(false)
      await deleteFeedbackFile({ runDir, phaseId: 'phase4a' }) // second delete should not throw
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs
```

Expected: FAIL with `Cannot find module '../feedbackFile.mjs'`.

- [ ] **Step 3: Create the module**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs`:

```javascript
/**
 * feedbackFile.mjs — round-to-round feedback artifact writer/reader.
 *
 * Writes <runDir>/context/<phaseId>_round_feedback.md listing the validators
 * that failed the previous round. promptBuilders.loadRoundFeedback reads it
 * when the next round starts and prepends a "FIX THESE FIRST" block to the
 * phase task description.
 *
 * Lifecycle: overwritten each failed round; deleted on success so stale
 * feedback never leaks into a later retry.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getHint } from './enhancementHints.mjs'

export const FEEDBACK_LINE_LIMIT = 120
const EXCERPT_MAX_CHARS = 80

function feedbackPath(runDir, phaseId) {
  return join(runDir, 'context', `${phaseId}_round_feedback.md`)
}

function extractExcerpt(failures) {
  const first = Array.isArray(failures) && failures.length > 0 ? String(failures[0]) : ''
  const match = first.match(/excerpt:\s*["']?([^"']+)["']?/i)
  const raw = match ? match[1] : first
  return raw.length > EXCERPT_MAX_CHARS ? raw.slice(0, EXCERPT_MAX_CHARS) + '…' : raw
}

function renderValidatorBlock(v) {
  const hint = getHint(v.name)
  const excerpt = extractExcerpt(v.failures)
  const excerptLine = excerpt ? `Offending excerpt: \`${excerpt.replace(/`/g, "'")}\`` : ''
  return [
    `## ${v.name}`,
    (v.failures || [])[0] || hint.why_summary,
    excerptLine,
    `Enhancement hint: ${hint.enhancement_suggestion}`,
  ].filter((line) => line.length > 0).join('\n')
}

function truncateLines(text, limit) {
  const lines = text.split('\n')
  if (lines.length <= limit) return text
  return lines.slice(0, limit).join('\n') + '\n\n# truncated'
}

export async function writeFeedbackFile({ runDir, phaseId, round, validators }) {
  const failed = (validators || []).filter((v) => !v.ok)
  const frontmatter = [
    '---',
    `phase: ${phaseId}`,
    `round_failed: ${round}`,
    `next_round: ${round + 1}`,
    'validators_failed:',
    ...failed.map((v) => `  - ${v.name}`),
    `generated_at: ${new Date().toISOString()}`,
    '---',
    '',
  ].join('\n')
  const header = `# ${phaseId} — Round ${round} feedback\n\nThe previous round failed these checks. Fix them in the next round:\n`
  const body = failed.map(renderValidatorBlock).join('\n\n')
  const full = `${frontmatter}\n${header}\n${body}\n`
  const bounded = truncateLines(full, FEEDBACK_LINE_LIMIT)
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(feedbackPath(runDir, phaseId), bounded, 'utf8')
}

export async function readFeedbackFile({ runDir, phaseId }) {
  try {
    return await readFile(feedbackPath(runDir, phaseId), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

export async function deleteFeedbackFile({ runDir, phaseId }) {
  await rm(feedbackPath(runDir, phaseId), { force: true })
}
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs
```

Expected: PASS, 6/6 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/feedbackFile.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/feedbackFile.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): round-to-round feedback file writer (#113)

Writes <runDir>/context/<phaseId>_round_feedback.md with YAML frontmatter
listing failed validator names plus one markdown section per failure
(enhancement hint + 80-char offending excerpt). Bounded to 120 lines;
overwritten each failed round and deleted on success.
EOF
)"
```

---

## Task 4: Failure report module

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs`

**Context:** Pure function rendering the markdown failure report (spec §8). No I/O — caller writes the return value.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { renderFailureReport } from '../failureReport.mjs'

describe('renderFailureReport', () => {
  const baseInput = {
    phaseId: 'phase4a',
    featureId: 'BCIN-7289',
    maxRounds: 3,
    rounds: [
      { round: 1, ok: false, validators: [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['user_facing draft missing a journey synthesis table'] },
        { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - The editor remains usable'] },
      ] },
      { round: 2, ok: false, validators: [
        { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - Ensure it works end-to-end'] },
      ] },
      { round: 3, ok: false, validators: [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['still missing table'] },
      ] },
    ],
  }

  it('renders why-failed sections for every round', () => {
    const md = renderFailureReport(baseInput)
    expect(md).toMatch(/# Phase4a failure report — `BCIN-7289`/)
    expect(md).toMatch(/All 3 rounds failed/)
    expect(md).toMatch(/### Round 1/)
    expect(md).toMatch(/### Round 2/)
    expect(md).toMatch(/### Round 3/)
    expect(md).toMatch(/phase4a_journey_synthesis_table.*missing a journey synthesis table/s)
    expect(md).toMatch(/- Ensure it works end-to-end/)
  })

  it('dedupes enhancement suggestions across rounds in the how-to-enhance section', () => {
    const md = renderFailureReport(baseInput)
    const suggestions = md.split('## How to enhance')[1].split('## Artifacts')[0]
    const journeyCount = (suggestions.match(/phase4a_journey_synthesis_table/g) || []).length
    const draftCount = (suggestions.match(/phase4a_draft/g) || []).length
    expect(journeyCount).toBe(1)
    expect(draftCount).toBe(1)
  })

  it('lists every round draft in the artifacts section', () => {
    const md = renderFailureReport(baseInput)
    const artifacts = md.split('## Artifacts')[1]
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r1\.md/)
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r2\.md/)
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r3\.md/)
    expect(artifacts).toMatch(/context\/phase4a_round_feedback\.md/)
    expect(artifacts).toMatch(/eval\/phase4a\.json/)
  })

  it('handles a single failing round when maxRounds=1', () => {
    const md = renderFailureReport({
      ...baseInput,
      maxRounds: 1,
      rounds: [baseInput.rounds[0]],
    })
    expect(md).toMatch(/All 1 round/)
    expect(md).toMatch(/### Round 1/)
    expect(md).not.toMatch(/### Round 2/)
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs
```

Expected: FAIL with `Cannot find module '../failureReport.mjs'`.

- [ ] **Step 3: Create the module**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs`:

```javascript
/**
 * failureReport.mjs — pure markdown rendering for exhausted-retry failures.
 *
 * Input: { phaseId, featureId, maxRounds, rounds: [{round, ok, validators}] }
 * Output: markdown string with three sections — Why failed (per-round),
 *         How to enhance (deduped suggestions), Artifacts (paths for audit).
 */
import { getHint } from './enhancementHints.mjs'

function renderRound({ round, validators }) {
  const failed = (validators || []).filter((v) => !v.ok)
  if (failed.length === 0) return `### Round ${round}\n- (no failures recorded)\n`
  const bullets = failed.map((v) => {
    const first = (v.failures || [])[0] || getHint(v.name).why_summary
    return `- ${v.name}: ${first}`
  }).join('\n')
  return `### Round ${round}\n${bullets}\n`
}

function collectSuggestions(rounds) {
  const seen = new Set()
  const ordered = []
  for (const r of rounds) {
    for (const v of r.validators || []) {
      if (v.ok || seen.has(v.name)) continue
      seen.add(v.name)
      ordered.push({ name: v.name, hint: getHint(v.name) })
    }
  }
  return ordered
}

export function renderFailureReport({ phaseId, featureId, maxRounds, rounds }) {
  const roundSection = rounds.map(renderRound).join('\n')
  const suggestions = collectSuggestions(rounds)
  const howBullets = suggestions.map(({ name, hint }) =>
    `- (from \`${name}\`) ${hint.enhancement_suggestion}`
  ).join('\n')
  const draftLines = rounds.map((r) => `- drafts/qa_plan_${phaseId}_r${r.round}.md`).join('\n')
  const phaseTitle = phaseId.charAt(0).toUpperCase() + phaseId.slice(1)
  const roundWord = maxRounds === 1 ? 'round' : 'rounds'
  return [
    `# ${phaseTitle} failure report — \`${featureId}\``,
    '',
    `All ${maxRounds} ${roundWord} failed post-validation. Benchmark marked red for this phase.`,
    '',
    '## Why failed',
    roundSection,
    '## How to enhance',
    howBullets || '- (no suggestions — inspect drafts manually)',
    '',
    '## Artifacts',
    draftLines,
    `- context/${phaseId}_round_feedback.md (from final round)`,
    `- eval/${phaseId}.json (rounds[] for programmatic inspection)`,
    '',
  ].join('\n')
}
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs
```

Expected: PASS, 4/4 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/failureReport.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/failureReport.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): deterministic failure-report renderer (#113)

Pure function renderFailureReport({phaseId, featureId, maxRounds, rounds})
produces markdown with: per-round Why-failed, deduped How-to-enhance
suggestions from enhancementHints, and Artifacts paths. No I/O — the
eval harness writes the return value to eval/failure_report_<phase>.md.
EOF
)"
```

---

## Task 5: Round-loop orchestrator

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs`

**Context:** Pure (no I/O) injection-based loop. The harness supplies `runPhaseOnce` (actually calls the subprocess) and `postFailureHook` (writes feedback + bumps task round). Spec §4.1.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs`:

```javascript
import { describe, it, expect, vi } from 'vitest'
import { runPhaseWithRetries } from '../roundLoop.mjs'

function makeRunPhaseOnce(outcomes) {
  let i = 0
  return vi.fn(async () => {
    const outcome = outcomes[Math.min(i, outcomes.length - 1)]
    i += 1
    return outcome
  })
}

describe('runPhaseWithRetries', () => {
  it('stops after round 1 when first attempt passes', async () => {
    const runPhaseOnce = makeRunPhaseOnce([{ ok: true, validators: [{ name: 'x', ok: true, failures: [] }], duration_ms: 100 }])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(1)
    expect(result.rescue).toBe(false)
    expect(result.exhausted).toBe(false)
    expect(result.rounds).toHaveLength(1)
    expect(runPhaseOnce).toHaveBeenCalledTimes(1)
    expect(postFailureHook).not.toHaveBeenCalled()
  })

  it('rescues on round 2 after round 1 fails', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }], duration_ms: 100 }
    const pass = { ok: true, validators: [{ name: 'phase4a_draft', ok: true, failures: [] }], duration_ms: 120 }
    const runPhaseOnce = makeRunPhaseOnce([fail, pass])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(2)
    expect(result.rescue).toBe(true)
    expect(result.rounds).toHaveLength(2)
    expect(runPhaseOnce).toHaveBeenCalledTimes(2)
    expect(postFailureHook).toHaveBeenCalledTimes(1)
    expect(postFailureHook).toHaveBeenCalledWith(expect.objectContaining({
      round: 1, phaseId: 'phase4a', validators: fail.validators,
    }))
  })

  it('exhausts when all rounds fail', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }], duration_ms: 100 }
    const runPhaseOnce = makeRunPhaseOnce([fail, fail, fail])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(false)
    expect(result.finalRound).toBe(3)
    expect(result.rescue).toBe(false)
    expect(result.exhausted).toBe(true)
    expect(result.rounds).toHaveLength(3)
    expect(runPhaseOnce).toHaveBeenCalledTimes(3)
    expect(postFailureHook).toHaveBeenCalledTimes(2) // between rounds 1-2 and 2-3; NOT after round 3
  })

  it('behaves as one-shot when maxRounds=1', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }], duration_ms: 100 }
    const runPhaseOnce = makeRunPhaseOnce([fail])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 1, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(false)
    expect(result.finalRound).toBe(1)
    expect(result.exhausted).toBe(true)
    expect(postFailureHook).not.toHaveBeenCalled()
    expect(runPhaseOnce).toHaveBeenCalledTimes(1)
  })

  it('stops early if runPhaseOnce throws', async () => {
    const runPhaseOnce = vi.fn().mockRejectedValueOnce(new Error('subprocess crashed'))
    const postFailureHook = vi.fn()
    await expect(runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })).rejects.toThrow(/subprocess crashed/)
    expect(postFailureHook).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs
```

Expected: FAIL with `Cannot find module '../roundLoop.mjs'`.

- [ ] **Step 3: Create the module**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs`:

```javascript
/**
 * roundLoop.mjs — pure round-retry orchestrator for eval phases.
 *
 * The harness injects runPhaseOnce (spawns the real subprocess + collects
 * structured validator results) and postFailureHook (writes feedback file,
 * bumps task.<phaseId>_round in task.json) so this module stays free of
 * I/O and is trivially testable with fakes.
 */

export async function runPhaseWithRetries({
  phaseId, featureId, runDir, fixtureDir,
  maxRounds, runPhaseOnce, postFailureHook,
}) {
  const rounds = []
  for (let round = 1; round <= maxRounds; round += 1) {
    const outcome = await runPhaseOnce({ phaseId, featureId, runDir, fixtureDir, round })
    rounds.push({
      round,
      ok: Boolean(outcome.ok),
      duration_ms: outcome.duration_ms ?? null,
      validators: outcome.validators || [],
      feedback_written: false,
      error: outcome.ok ? null : (outcome.error ?? null),
    })
    if (outcome.ok) break
    if (round < maxRounds) {
      await postFailureHook({
        phaseId, featureId, runDir, fixtureDir,
        round, validators: outcome.validators || [],
      })
      rounds[rounds.length - 1].feedback_written = true
    }
  }
  const last = rounds[rounds.length - 1]
  const ok = Boolean(last?.ok)
  const finalRound = last?.round ?? 0
  return {
    ok,
    finalRound,
    rescue: ok && finalRound > 1,
    exhausted: !ok && finalRound === maxRounds,
    rounds,
  }
}
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs
```

Expected: PASS, 5/5 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/roundLoop.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): pure round-retry orchestrator runPhaseWithRetries (#113)

Accepts runPhaseOnce + postFailureHook injection, loops up to
maxRounds, returns {ok, finalRound, rescue, exhausted, rounds[]}.
Calls postFailureHook between rounds only (not after the final
attempt). Keeps the module free of I/O so the round logic is
testable with simple fakes.
EOF
)"
```

---

## Task 6: Prompt-builder feedback injection

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs` (extend)

**Context:** Spec §6 — when `task.<phaseId>_round > 0` (i.e. we're on round 2+) and the feedback file exists, prepend a "PRIOR ROUND FEEDBACK — FIX THESE FIRST" block to the task description returned by `buildPhaseTaskText` / `buildSinglePhaseAgent` / `buildSinglePhaseReviewAgent`.

Note: `task.phase4a_round` reflects the *last completed* round. When the harness bumps it before the round-2 spawn (Task 7), the task sees `phase4a_round >= 1`, which is the cue to include feedback.

- [ ] **Step 1: Locate the prompt assembly point**

```bash
grep -n "buildPhaseTaskText\|buildSinglePhaseAgent\|buildSinglePhaseReviewAgent" skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs
```

Expected: shows line numbers for the three functions. `buildSinglePhaseAgent` (~line 606) and `buildSinglePhaseReviewAgent` (~line 620) both call `buildPhaseTaskText` to produce the description; that's the single seam.

- [ ] **Step 2: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSinglePhaseAgent } from '../lib/promptBuilders.mjs'

function tmpRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'prompt-feedback-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'context', 'artifact_lookup_FEAT1.md'), '# lookup\n', 'utf8')
  return dir
}

describe('buildSinglePhaseAgent round-feedback injection', () => {
  it('prepends PRIOR ROUND FEEDBACK block when round > 0 and feedback file exists', async () => {
    const runDir = tmpRunDir()
    try {
      const feedbackPath = join(runDir, 'context', 'phase4a_round_feedback.md')
      writeFileSync(feedbackPath, '---\nphase: phase4a\nround_failed: 1\n---\n\nMISSING JOURNEY TABLE', 'utf8')
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/MISSING JOURNEY TABLE/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when round is 0 (first attempt)', async () => {
    const runDir = tmpRunDir()
    try {
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing' } // no phase4a_round
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when the feedback file is absent', async () => {
    const runDir = tmpRunDir()
    try {
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
```

Expected: FAIL — the test expecting `PRIOR ROUND FEEDBACK` will fail because nothing prepends it yet.

- [ ] **Step 4: Add `loadRoundFeedback` helper and wire it into `buildPhaseTaskText`**

In `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`, add a new helper near the top of the file (after existing imports):

```javascript
import { readFile } from 'node:fs/promises'

// Best-effort read of <runDir>/context/<phaseId>_round_feedback.md. Returns
// null when the file is absent (first round or any non-retry phase).
async function loadRoundFeedback(runDir, phaseId) {
  try {
    return await readFile(join(runDir, 'context', `${phaseId}_round_feedback.md`), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}
```

If `readFile` and `join` are already imported at the top of the file, skip the import additions (verify with the existing import block).

Locate `buildPhaseTaskText` (starts ~line 302). At the end of the function — just before the `return` — add the feedback prepend. If the function currently returns a string directly, wrap it:

```javascript
// Before (approximate — align with actual return):
//   return description

// After:
const currentRound = Number(task?.[`${phaseId}_round`] || 0)
if (currentRound > 0) {
  const feedback = await loadRoundFeedback(runDir, phaseId)
  if (feedback) {
    return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${description}`
  }
}
return description
```

Then update `buildPhaseTaskText`'s signature to `async` (and update its callers in `buildSinglePhaseAgent` / `buildSinglePhaseReviewAgent` to `await` it). Example call-site update:

```javascript
// In buildSinglePhaseAgent:
const description = await buildPhaseTaskText(phaseId, featureId, runDir, task)
```

If `buildPhaseTaskText` is not currently async, do the async conversion and update both call sites.

- [ ] **Step 5: Run the test to confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
```

Expected: PASS — the three new tests plus all pre-existing prompt-builder tests.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs \
        skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
git commit -m "$(cat <<'EOF'
feat(qa-plan-orchestrator): prepend round-feedback to task description (#113)

When task.<phaseId>_round > 0 and <runDir>/context/<phaseId>_round_feedback.md
exists, buildPhaseTaskText now prepends a PRIOR ROUND FEEDBACK block so the
agent sees the specific validators that failed the prior attempt before it
starts the retry. No change on first attempt (round=0) or when the feedback
file is missing.
EOF
)"
```

---

## Task 7: Wire run-eval.mjs to the round loop

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`

**Context:** Tie everything together. `RETRY_PHASES` constant. `getMaxRounds` env parser. `runPhaseOnceForHarness` (wraps `runPhaseAsync` + loads the post-validation record). `handleRoundFailure` hook (writes feedback + bumps task round). Branch on `RETRY_PHASES` in `runCase`. Merge `rounds[]` into `eval/<phase>.json`. Write failure report on exhaustion. New per-phase stderr summary.

- [ ] **Step 1: Locate the integration point**

```bash
grep -n "runPhaseAsync\|for (const phaseId of effectivePhases" skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs
```

Expected: `runPhaseAsync` defined around line 186; the caller in `runCase` around line 267.

- [ ] **Step 2: Add imports + helpers at the top of `run-eval.mjs`**

Near the existing imports (after line 25, `import { hasEvaluator } ...`), add:

```javascript
import { runPhaseWithRetries } from './lib/roundLoop.mjs'
import { writeFeedbackFile, deleteFeedbackFile } from './lib/feedbackFile.mjs'
import { renderFailureReport } from './lib/failureReport.mjs'

const RETRY_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

function getMaxRounds() {
  const envRaw = process.env.MAX_PHASE_ROUNDS
  if (envRaw === undefined || envRaw === '') return 3
  const raw = Number(envRaw)
  if (!Number.isFinite(raw)) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS="${envRaw}" is not a number, using default 3\n`)
    return 3
  }
  const n = Math.floor(raw)
  if (n < 1) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS=${n} clamped to 1\n`)
    return 1
  }
  if (n > 5) {
    process.stderr.write(`[eval] MAX_PHASE_ROUNDS=${n} clamped to 5\n`)
    return 5
  }
  return n
}

// I/O: load the per-round post-validation record written by runPhase.runValidations.
async function loadPostValidationRecord(runDir, phaseId) {
  const path = join(runDir, 'eval', `${phaseId}_post_validation.json`)
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

// I/O: load, mutate, and save task.json to advance <phaseId>_round between rounds.
async function bumpTaskPhaseRound(runDir, phaseId) {
  const taskPath = join(runDir, 'task.json')
  const task = JSON.parse(await readFile(taskPath, 'utf8'))
  const key = `${phaseId}_round`
  task[key] = Number(task[key] || 0) + 1
  await writeFile(taskPath, JSON.stringify(task, null, 2) + '\n', 'utf8')
}
```

Also add `writeFile` to the existing `node:fs/promises` import line if it's not there already.

- [ ] **Step 3: Add `runPhaseOnceForHarness` and `handleRoundFailure` helpers**

Below the existing `runPhaseAsync` function (~line 214), add:

```javascript
// Wraps runPhaseAsync to also pull the structured validators from the
// post-validation record. The round loop needs validators to seed feedback.
async function runPhaseOnceForHarness({ phaseId, featureId, runDir, fixtureDir }) {
  const t0 = Date.now()
  const raw = await runPhaseAsync(phaseId, featureId, runDir, fixtureDir)
  const duration_ms = Date.now() - t0
  const record = await loadPostValidationRecord(runDir, phaseId)
  const validators = record?.validators ?? []
  return {
    ok: raw.ok,
    error: raw.error || null,
    duration_ms,
    validators,
  }
}

async function handleRoundFailure({ phaseId, runDir, round, validators }) {
  await writeFeedbackFile({ runDir, phaseId, round, validators })
  await bumpTaskPhaseRound(runDir, phaseId)
}
```

- [ ] **Step 4: Branch on `RETRY_PHASES` inside `runCase`**

Replace the `for (const phaseId of effectivePhases)` block starting at line 265:

```javascript
  for (const phaseId of effectivePhases) {
    const t0 = Date.now()
    let loopResult = null
    let phaseResult

    if (RETRY_PHASES.has(phaseId)) {
      loopResult = await runPhaseWithRetries({
        phaseId, featureId, runDir, fixtureDir,
        maxRounds: getMaxRounds(),
        runPhaseOnce: runPhaseOnceForHarness,
        postFailureHook: handleRoundFailure,
      })
      phaseResult = {
        ok: loopResult.ok,
        status: loopResult.ok ? 0 : 1,
        stdout: '',
        stderr: '',
        error: loopResult.ok
          ? null
          : `Phase ${phaseId} exhausted ${loopResult.finalRound} round(s). See eval/failure_report_${phaseId}.md`,
      }
      if (loopResult.ok) {
        await deleteFeedbackFile({ runDir, phaseId })
      } else {
        const report = renderFailureReport({
          phaseId, featureId, maxRounds: getMaxRounds(), rounds: loopResult.rounds,
        })
        const reportPath = join(runDir, 'eval', `failure_report_${phaseId}.md`)
        await writeFile(reportPath, report, 'utf8')
        process.stderr.write(`\n===== ${phaseId.toUpperCase()} FAILURE REPORT =====\n${report}\n=====\n`)
      }
    } else {
      phaseResult = await runPhaseAsync(phaseId, featureId, runDir, fixtureDir)
    }

    const durationMs = Date.now() - t0
    phaseResult.duration_ms = durationMs

    // Per-phase evaluation (unchanged path)
    if (hasEvaluator(phaseId)) {
      try {
        const evaluation = await evaluatePhase({ phaseId, featureId, runDir, durationMs })
        phaseResult.evaluation = evaluation
      } catch (err) {
        phaseResult.evaluation = {
          phase: phaseId, missing: false, quantitative: {},
          validators: [{ name: 'evaluator_error', ok: false, failures: [`evaluatePhase threw: ${err.message}`] }],
          artifact_paths: [], notes: [err.stack || ''],
        }
      }
    }

    // Merge rounds[] into eval/<phase>.json (if we ran a retry loop)
    if (loopResult) {
      const evalPath = join(runDir, 'eval', `${phaseId}.json`)
      try {
        const existing = JSON.parse(await readFile(evalPath, 'utf8'))
        existing.rounds = loopResult.rounds
        existing.round1_ok = Boolean(loopResult.rounds[0]?.ok)
        existing.final_round = loopResult.finalRound
        existing.rescue = loopResult.rescue
        existing.exhausted = loopResult.exhausted
        await writeFile(evalPath, JSON.stringify(existing, null, 2) + '\n', 'utf8')
      } catch {
        // eval file may be absent if evaluatePhase was skipped; that's fine
      }
      phaseResult.round_summary = {
        final_round: loopResult.finalRound,
        rescue: loopResult.rescue,
        exhausted: loopResult.exhausted,
      }
    }

    result.phases[phaseId] = phaseResult
    if (!phaseResult.ok) {
      result.ok = false
      result.error = phaseResult.error
      await finalizeLlmGradesSafely(result, runDir)
      return result
    }
  }
```

- [ ] **Step 5: Update the stderr summary block at the end of `main`**

Replace the per-case stderr block (~line 369-377) with:

```javascript
  for (const r of results) {
    const icon = r.ok ? '✓' : '✗'
    console.error(`${icon} ${r.feature_id}${r.ok ? '' : ` — ${r.error}`}`)
    for (const [phaseId, pr] of Object.entries(r.phases || {})) {
      const phaseIcon = pr.ok ? '✓' : '✗'
      if (pr.round_summary) {
        const { final_round, rescue, exhausted } = pr.round_summary
        const tag = exhausted
          ? `exhausted ${final_round} rounds — see eval/failure_report_${phaseId}.md`
          : rescue
          ? `round ${final_round}/${getMaxRounds()}, rescue`
          : ''
        console.error(`  ${phaseIcon} ${phaseId}${tag ? ` (${tag})` : ''}`)
      } else {
        console.error(`  ${phaseIcon} ${phaseId}`)
      }
    }
    if (r.score) {
      for (const [name, v] of Object.entries(r.score.validators || {})) {
        console.error(`  ${v.ok ? '✓' : '✗'} ${name}${v.ok ? '' : `: ${v.failures.join(', ')}`}`)
      }
    }
  }
```

- [ ] **Step 6: Sanity-check with a dry run**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/
```

Expected: PASS. Existing eval-harness tests must still pass with the new branching (they should exercise non-retry phases or set `MAX_PHASE_ROUNDS=1`).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs
git commit -m "$(cat <<'EOF'
feat(eval): wire runPhaseWithRetries into run-eval.mjs (#113)

For phase4a/4b/5a/5b/6, runCase now calls runPhaseWithRetries with
runPhaseAsync+post-validation-record as runPhaseOnce and
writeFeedbackFile+bumpTaskPhaseRound as postFailureHook. On success
deletes the feedback file; on exhaustion writes a markdown failure
report via renderFailureReport, echoes it to stderr, and marks the
case red. MAX_PHASE_ROUNDS env var controls cap (default 3, clamped
to [1,5]). Merges rounds[]/round1_ok/final_round/rescue/exhausted
into eval/<phase>.json for dashboard consumption.
EOF
)"
```

---

## Task 8: Integration test — rescue on round 2

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs`

**Context:** End-to-end test with a fake phase subprocess. No real LLM. Asserts that when round 1 fails and round 2 passes, `eval/phase4a.json` has `rounds.length === 2` and `rescue: true`, exit code is 0, and the feedback file is deleted at the end.

Integration tests for `run-eval.mjs` are heavy because they need real `task.json`/`run.json` state. To keep this test tractable we directly exercise `runPhaseWithRetries` with fakes that simulate the file-system side effects the harness normally performs, while using the **real** `writeFeedbackFile`/`deleteFeedbackFile`/`renderFailureReport` modules. This covers all the wiring from Task 5, 6, and 7 except the `run-eval.mjs` branch itself.

- [ ] **Step 1: Write the test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhaseWithRetries } from '../lib/roundLoop.mjs'
import { writeFeedbackFile, deleteFeedbackFile } from '../lib/feedbackFile.mjs'
import { renderFailureReport } from '../lib/failureReport.mjs'

function tmpRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'roundloop-int-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'eval'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'FEAT1' }) + '\n', 'utf8')
  return dir
}

describe('round-loop integration (rescue)', () => {
  it('rescues on round 2 after feedback is applied', async () => {
    const runDir = tmpRunDir()
    try {
      const failValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['missing journey table'] },
      ]
      const passValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: true, failures: [] },
      ]
      let call = 0
      const runPhaseOnce = async () => {
        call += 1
        // Round 1: fail unless the feedback file is present → fail
        // Round 2: pass because feedback is now present
        const hasFeedback = existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))
        return hasFeedback
          ? { ok: true, validators: passValidators, duration_ms: 120 }
          : { ok: false, validators: failValidators, duration_ms: 100 }
      }
      const postFailureHook = async ({ runDir, phaseId, round, validators }) => {
        await writeFeedbackFile({ runDir, phaseId, round, validators })
      }
      const result = await runPhaseWithRetries({
        phaseId: 'phase4a', featureId: 'FEAT1', runDir, fixtureDir: '/tmp/fx',
        maxRounds: 3, runPhaseOnce, postFailureHook,
      })
      if (result.ok) await deleteFeedbackFile({ runDir, phaseId: 'phase4a' })

      expect(result.ok).toBe(true)
      expect(result.finalRound).toBe(2)
      expect(result.rescue).toBe(true)
      expect(result.rounds).toHaveLength(2)
      expect(call).toBe(2)
      expect(existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the test and confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs
git commit -m "test(eval): integration test for round-2 rescue (#113)"
```

---

## Task 9: Integration test — exhaustion writes failure report

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs`

- [ ] **Step 1: Append an exhaustion test**

Append a second `describe` block in the same file from Task 8:

```javascript
import { writeFile } from 'node:fs/promises'

describe('round-loop integration (exhausted)', () => {
  it('writes a failure report after all 3 rounds fail', async () => {
    const runDir = tmpRunDir()
    try {
      const failValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['missing journey table'] },
        { name: 'phase4a_draft', ok: false, failures: ['banned phrase; excerpt: The editor remains usable'] },
      ]
      const runPhaseOnce = async () => ({ ok: false, validators: failValidators, duration_ms: 100 })
      const postFailureHook = async ({ runDir, phaseId, round, validators }) => {
        await writeFeedbackFile({ runDir, phaseId, round, validators })
      }
      const result = await runPhaseWithRetries({
        phaseId: 'phase4a', featureId: 'FEAT1', runDir, fixtureDir: '/tmp/fx',
        maxRounds: 3, runPhaseOnce, postFailureHook,
      })
      if (!result.ok) {
        const report = renderFailureReport({
          phaseId: 'phase4a', featureId: 'FEAT1', maxRounds: 3, rounds: result.rounds,
        })
        await writeFile(join(runDir, 'eval', 'failure_report_phase4a.md'), report, 'utf8')
      }

      expect(result.ok).toBe(false)
      expect(result.exhausted).toBe(true)
      expect(result.rounds).toHaveLength(3)
      const report = readFileSync(join(runDir, 'eval', 'failure_report_phase4a.md'), 'utf8')
      expect(report).toMatch(/All 3 rounds failed/)
      expect(report).toMatch(/### Round 1/)
      expect(report).toMatch(/### Round 3/)
      expect(report).toMatch(/## How to enhance/)
      expect(report).toMatch(/phase4a_journey_synthesis_table/)
      expect(report).toMatch(/phase4a_draft/)
      // feedback file should still exist (not deleted on exhaustion — a human might inspect it)
      expect(existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the test and confirm it passes**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs
```

Expected: PASS on both describe blocks.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs
git commit -m "test(eval): integration test for round-3 exhaustion + failure report (#113)"
```

---

## Task 10: Aggregate headlines (round1_pass_rate, retry_rescue_count, exhausted_count)

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs` (extend)

**Context:** Spec §10 — compute three new aggregate headlines from the `rounds[]` metadata written into `eval/<phase>.json` by Task 7.

- [ ] **Step 1: Add failing tests to the aggregate test file**

Append to `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { computeRoundHeadlines } from '../../aggregate.mjs'

describe('aggregate — round headlines', () => {
  const phaseFiles = {
    // Two cases × (some retry phases, some not)
    BCIN_A: {
      phase4a: { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase4b: { round1_ok: false, final_round: 2, rescue: true,  exhausted: false },
      phase6:  { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase3:  {}, // no retry metadata → ignored
    },
    BCIN_B: {
      phase4a: { round1_ok: false, final_round: 3, rescue: false, exhausted: true  },
      phase4b: { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
      phase6:  { round1_ok: true,  final_round: 1, rescue: false, exhausted: false },
    },
  }

  it('counts round1-ok cells across all cases/phases', () => {
    const h = computeRoundHeadlines(phaseFiles)
    // 5 round1_ok out of 6 cells with retry metadata (phase3 excluded)
    expect(h.round1_pass_rate).toBeCloseTo(5 / 6)
    expect(h.retry_rescue_count).toBe(1) // only BCIN_A.phase4b
    expect(h.exhausted_count).toBe(1)    // only BCIN_B.phase4a
  })

  it('returns zeros when no cell has retry metadata', () => {
    const h = computeRoundHeadlines({ BCIN_A: { phase3: {} } })
    expect(h.round1_pass_rate).toBe(null)
    expect(h.retry_rescue_count).toBe(0)
    expect(h.exhausted_count).toBe(0)
  })
})
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs
```

Expected: FAIL — `computeRoundHeadlines is not a function` (or undefined).

- [ ] **Step 3: Add `computeRoundHeadlines` to `aggregate.mjs`**

Add a new export in `aggregate.mjs` (locate a good home near the other pure helpers):

```javascript
// Pure: compute round1_pass_rate / retry_rescue_count / exhausted_count from
// the per-case map { <featureId>: { <phaseId>: {round1_ok, rescue, exhausted} } }.
// Only cells carrying retry metadata are counted; non-retry phases (phase3,
// phase7) are ignored so their absence doesn't dilute the denominator.
export function computeRoundHeadlines(perCase) {
  let round1Ok = 0
  let cellsWithRetry = 0
  let rescue = 0
  let exhausted = 0
  for (const phases of Object.values(perCase || {})) {
    for (const cell of Object.values(phases || {})) {
      if (cell && typeof cell.round1_ok === 'boolean') {
        cellsWithRetry += 1
        if (cell.round1_ok) round1Ok += 1
        if (cell.rescue) rescue += 1
        if (cell.exhausted) exhausted += 1
      }
    }
  }
  return {
    round1_pass_rate: cellsWithRetry > 0 ? round1Ok / cellsWithRetry : null,
    retry_rescue_count: rescue,
    exhausted_count: exhausted,
  }
}
```

Then wire the output into `benchmark.json`. Locate the spot in `aggregate.mjs` where the top-level object is assembled (search for `per_phase` or the final `JSON.stringify`). Extend the output:

```javascript
const roundHeadlines = computeRoundHeadlines(perCasePhaseFiles) // use the existing variable that maps featureId→phaseId→eval JSON
benchmark.round_headlines = roundHeadlines
```

(Use the existing variable name for the per-case-phase map; the test on `computeRoundHeadlines` validates the pure logic so the benchmark wiring is simple glue.)

- [ ] **Step 4: Run the tests**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs
```

Expected: PASS (both new tests + existing).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/aggregate.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/aggregate.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): aggregate headlines round1_pass_rate, retry_rescue_count, exhausted_count (#113)

Pure computeRoundHeadlines(perCase) reads round1_ok/rescue/exhausted
from eval/<phase>.json cells (ignoring non-retry phases) and emits
three dashboard-ready numbers so round-1 pass rate stays visible even
when retries rescue later rounds.
EOF
)"
```

---

## Task 11: Dashboard heatmap colors + failure-report link

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs` (extend)

**Context:** Spec §10 — heatmap cell color encodes round1_ok (green), rescue (amber), exhausted (red). Cell tooltip shows `round N/max`. When exhausted, cell links to the failure report.

- [ ] **Step 1: Add failing tests**

Append to `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { retryCellColor, retryCellTooltip } from '../../dashboard.mjs'

describe('dashboard retry cell rendering', () => {
  it('returns green for round1_ok', () => {
    expect(retryCellColor({ round1_ok: true, rescue: false, exhausted: false })).toBe('green')
  })
  it('returns amber for rescue', () => {
    expect(retryCellColor({ round1_ok: false, rescue: true, exhausted: false })).toBe('amber')
  })
  it('returns red for exhausted', () => {
    expect(retryCellColor({ round1_ok: false, rescue: false, exhausted: true })).toBe('red')
  })
  it('falls back to neutral when no retry metadata is present', () => {
    expect(retryCellColor({})).toBe('neutral')
  })
  it('tooltip shows round/max + rescue or exhausted label', () => {
    expect(retryCellTooltip({ final_round: 2, rescue: true }, 3)).toMatch(/round 2\/3.*rescue/i)
    expect(retryCellTooltip({ final_round: 3, exhausted: true }, 3)).toMatch(/round 3\/3.*exhausted/i)
    expect(retryCellTooltip({ final_round: 1, round1_ok: true }, 3)).toMatch(/round 1\/3/)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs
```

Expected: FAIL — `retryCellColor is not a function`.

- [ ] **Step 3: Add helpers + wire into HTML emission**

In `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`, add the two pure helpers near the top (after `escapeHtml`):

```javascript
export function retryCellColor(cell) {
  if (cell?.exhausted) return 'red'
  if (cell?.rescue) return 'amber'
  if (cell?.round1_ok) return 'green'
  return 'neutral'
}

export function retryCellTooltip(cell, maxRounds) {
  if (!cell || typeof cell.final_round !== 'number') return ''
  const base = `round ${cell.final_round}/${maxRounds}`
  if (cell.exhausted) return `${base} — exhausted`
  if (cell.rescue) return `${base} — rescue`
  return base
}
```

Locate the HTML cell emission loop (search for `class="cell"` or the `passRateColor` call in `dashboard.mjs`). Extend the per-cell template to use `retryCellColor` + `retryCellTooltip` when the cell carries retry metadata (i.e., `typeof cell.round1_ok === 'boolean'`), and fall back to the existing `passRateColor` otherwise. On exhausted cells, emit an `<a href="…/eval/failure_report_<phase>.md">` instead of a plain `<span>`.

Because the existing variable names for `runDirRel`, `phaseId`, `icon`, `maxRounds` are local to the dashboard's current loop, **read the surrounding code first** and drop the snippet below in with the right local names:

```javascript
// Sketch — adapt variable names to match what the existing loop already uses:
const color = retryCellColor(cell)                // used as the cell's CSS class
const tooltip = retryCellTooltip(cell, maxRounds) // shown on hover
const cellHtml = cell?.exhausted
  ? `<a href="${escapeHtml(runDirRel)}/eval/failure_report_${escapeHtml(phaseId)}.md" title="${escapeHtml(tooltip)}">✗</a>`
  : `<span title="${escapeHtml(tooltip)}">${icon}</span>`
```

The `maxRounds` value needs to be passed into `dashboard.mjs` from its caller; if it isn't today, read it from `benchmark.round_headlines` (written by Task 10) or default to 3. Document which one was chosen in a one-line comment at the top of the cell-rendering block.

- [ ] **Step 4: Run the tests**

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/dashboard.test.mjs
git commit -m "$(cat <<'EOF'
feat(eval): heatmap amber + failure-report link for retry phases (#113)

dashboard.mjs now uses retryCellColor/retryCellTooltip to distinguish
round1-pass (green), rescue (amber), exhausted (red). Exhausted cells
link directly to eval/failure_report_<phase>.md for one-click triage.
EOF
)"
```

---

## Task 12: README + final regression pass

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md`

- [ ] **Step 1: Append a "Per-phase retry loop" section**

Near the end of the file, before any trailing footnotes/links:

````markdown
## Per-phase retry loop (phase4a–phase6)

By default, phase4a/4b/5a/5b/6 each run up to **3 rounds** in the eval
harness. On post-validation failure the harness writes a bounded feedback
artifact to `<runDir>/context/<phase>_round_feedback.md` and re-invokes the
phase subprocess; the next round's prompt begins with
`PRIOR ROUND FEEDBACK — FIX THESE FIRST`. On success the feedback file is
deleted.

When a phase exhausts all rounds, the harness writes a deterministic
report to `<runDir>/eval/failure_report_<phase>.md` listing (a) which
validators failed in each round and (b) how to enhance the prompt or
harness to prevent the same failure — sourced from
`lib/enhancementHints.mjs`. The full report is also echoed to stderr
under a `===== <PHASE> FAILURE REPORT =====` banner.

**Env vars**

- `MAX_PHASE_ROUNDS` — override the cap (integer, clamped to `[1, 5]`).
  `MAX_PHASE_ROUNDS=1` restores pre-#113 one-shot behaviour. Default: `3`.

**Regression visibility**

`aggregate.mjs` computes three new headlines so retries cannot silently
hide prompt drift:

- `round_headlines.round1_pass_rate` — fraction of (case × retry-phase)
  where round 1 passed. Drop below baseline = investigate prompts.
- `round_headlines.retry_rescue_count` — how often retries rescued a
  round-1 miss. Non-zero = prompt is working but flaky.
- `round_headlines.exhausted_count` — how often all rounds failed.
  Non-zero = blocker that the failure report can triage.

Dashboard heatmap reflects these: **green** (round1 pass), **amber**
(rescue on round 2+), **red** (exhausted — cell links to the failure
report).

**Scope**

Retries are deliberately **not** applied to phase3 (cheap ledger build)
or phase7 (dry-run summariser); those stay one-shot.
````

- [ ] **Step 2: Run the full test suite as a regression pass**

```bash
npx vitest run
```

Expected: PASS. Every pre-existing test in the repo must still pass. If any fail, fix the implementation before continuing.

- [ ] **Step 3: Commit + final summary**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/README.md
git commit -m "docs(eval): per-phase retry loop usage + env vars (#113)"
git log --oneline origin/main..HEAD
```

Expected: git log shows the full implementation commit chain from Task 1 through 12.

- [ ] **Step 4: Push the branch**

```bash
git push -u origin claude/affectionate-almeida-4e9ed9
```

- [ ] **Step 5: Open the PR**

```bash
gh pr create --title "feat(eval): per-phase retry loop for qa-plan-orchestrator (#113)" --body "$(cat <<'EOF'
## Summary
- Wraps phase4a/4b/5a/5b/6 in a round-retry loop capped at `MAX_PHASE_ROUNDS` (default 3). Each retry receives a bounded, validator-derived feedback artifact that the prompt builder prepends to the next task description.
- On round-exhaustion, writes `<runDir>/eval/failure_report_<phase>.md` covering "why failed" (per-round validator trace) and "how to enhance" (deduped suggestions mapped from `enhancementHints.mjs`) — and echoes it to stderr so CI logs capture it verbatim.
- Preserves round-1 pass rate visibility via new `round_headlines.round1_pass_rate` / `retry_rescue_count` / `exhausted_count` fields and an amber heatmap color for rescue cells, so stochastic recovery never masks a real prompt regression.

Fixes https://github.com/xuyin_mstr/qa-skills/issues/113

## Test plan
- [x] `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/` (unit + integration green)
- [x] `npx vitest run skills/qa-plan-orchestrator/scripts/test/` (runPhase + promptBuilders green)
- [x] `npx vitest run` (full repo regression green)
- [ ] Wet run: `npm run eval -- --case BCIN-7289 --allow-stale` with `MAX_PHASE_ROUNDS=3`; confirm phase4a rescues or produces the failure report
- [ ] Verify `benchmark.json` contains `round_headlines` and dashboard renders amber/red correctly
EOF
)"
```

---

## Self-Review

**Spec coverage check** — walking each spec section against the plan:

- §1 Problem / §2 Goals — addressed by the architecture as a whole.
- §3 Scope & config — Task 7 defines `RETRY_PHASES` + `getMaxRounds` with clamping.
- §4 Round-loop architecture — Task 5 (`roundLoop.mjs`) + Task 7 (wiring).
- §4.3 Advancing the round counter — Task 7 `bumpTaskPhaseRound`.
- §5 Post-validation record — Task 2 (`runValidations` helper + refactor 5 postValidate functions).
- §6 Feedback file contract — Task 3 (`feedbackFile.mjs`) + Task 6 (prompt injection).
- §7 Enhancement hints — Task 1 (full 35-label table + coverage test).
- §8 Failure report — Task 4 (`failureReport.mjs`) + Task 7 (writing + stderr echo).
- §9 Eval JSON schema — Task 7 (rounds[] merge into `eval/<phase>.json`).
- §10 Aggregate headlines / stderr / dashboard — Task 7 (stderr), Task 10 (aggregate), Task 11 (dashboard).
- §11 Exit code semantics — Task 7 (loopResult.ok drives phaseResult.ok).
- §12 Testing strategy — Task 1-11 each include their own tests; Tasks 8, 9 cover integration.
- §13 File touch list — matches `File Structure` table above.
- §14 Risk/mitigation — addressed by the test matrix (FEEDBACK_LINE_LIMIT truncation test in Task 3; merge-not-overwrite of eval/<phase>.json in Task 7).
- §15 Rollout — Task ordering mirrors the rollout steps (pure modules first, then wiring, then integration, then aggregate/dashboard, then docs).

All 16 sections are traceable to at least one task. No gaps.

**Placeholder scan** — grep'd plan for `TBD|TODO|FIXME|fill in|similar to`: no matches in actionable steps. (There's one intentional phrase "add an entry to enhancementHints.mjs" inside a fallback string — that's the fallback telling a future engineer how to extend the table, not a TODO in the plan itself.)

**Type consistency** — validator names are consistent everywhere: snake_case from `labelToSnake`/`toSnakeCase`. Feedback-file keys use the same names. Enhancement-hint keys use the same names. The coverage test in Task 1 is the belt-and-braces guard.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-04-18-eval-phase-retry-loop.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

**Which approach?**
