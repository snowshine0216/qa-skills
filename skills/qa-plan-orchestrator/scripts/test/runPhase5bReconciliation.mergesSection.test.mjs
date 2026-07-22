// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.mergesSection.test.mjs
//
// Task 3.4b: "phase 5b reconciliation surfaces the round's merges to the
// operator" (spec §4 / CONTEXT.md coverage-preservation-audit entry;
// flagged as residual gap #3 in task-3.3-report.md — runPhase5bReconciliation
// had zero sidecar references before this task).
//
// "The round's merges" are the phase5a round's own coverage-preservation
// audit sidecar (coverage_preservation_audit_phase5a_r<N>.json) — the
// review/refactor loop that just ran immediately before phase5b's
// checkpoint. runPhase.mjs's postValidatePhase5b (the runPhase edge) already
// resolves "the phase5a draft that fed this phase5b round" as `beforePath`
// (via the existing resolvePreviousDraftPath(state.task, runDir, 'phase5b')
// -> previousMap.phase5b === 'phase5a' -> latest phase5a draft on disk).
// Deriving the sidecar round from THAT path with the already-exported
// parseRoundFromDraftPath + loadAuditSidecar (same idiom postValidatePhase5b
// already uses for phase5a/5b/6's own sidecars) is correct, not ambiguous:
// see the "phase5a round resolution" describe block below, which proves the
// composition using only already-exported runPhase.mjs/qaPlanValidators.mjs
// primitives (the actual 2-line addition in postValidatePhase5b is a direct
// application of this same composition).
//
// The parsed sidecar is handed to runPhase5bReconciliation via
// ctx.phase5aMergesSidecar; rendering is a pure formatter
// (formatMergesThisRoundSection in coveragePreservationAudit.mjs, unit
// tested separately in coveragePreservationAudit.test.mjs). This keeps the
// fs read at the edge and the section-building pure, mirroring the existing
// xfReconciliation.mjs (pure) / runPhase5bReconciliation.mjs (edge) split.
//
// This surfacing is a DIFFERENT, unrelated concern from the XF-pattern-audit
// reconciliation machinery already in this file (gated by
// FQPO_XF_AUDIT_ENABLED / --no-xf-audit / xf_audit.json presence) — it must
// keep firing when XF audit is disabled or xf_audit.json is absent, and it
// must not perturb those paths' exact skip-object shape (pinned via toEqual
// in runPhase5bReconciliation.disabled.test.mjs / .noAudit.test.mjs).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'
import { resolvePreviousDraftPath, findLatestPhaseDraftPath } from '../lib/draftPaths/draftPathResolver.mjs'
import { loadAuditSidecar } from '../lib/postValidate/auditSidecarShapeCheck.mjs'
import { parseRoundFromDraftPath } from '../lib/reviewContracts/qaPlanValidators.mjs'

let runDir, oldEnabled

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'rec-merges-'))
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  // XF-pattern-audit machinery is irrelevant to this feature; keep it off so
  // every assertion below demonstrates the merges section is independent of it.
  process.env.FQPO_XF_AUDIT_ENABLED = 'false'
  delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
})

afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
})

async function captureLogs(fn) {
  const lines = []
  const origLog = console.log
  console.log = (...args) => lines.push(args.join(' '))
  try {
    const result = await fn()
    return { result, output: lines.join('\n') }
  } finally {
    console.log = origLog
  }
}

describe('runPhase5bReconciliation surfaces the phase5a round merges to the operator', () => {
  it('prints a "Merges this round" section with one line per disposition', async () => {
    const phase5aMergesSidecar = {
      round: 2,
      removed: [
        { removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps' },
        { removed_title: 'Legacy export dialog', disposition: 'superseded-by', target_title: 'Export via toolbar', reason: 'redesigned flow' },
        { removed_title: 'Deprecated filter chip', disposition: 'out-of-scope', target_title: null, reason: 'Case-B REJECT' },
      ],
    }

    const { result, output } = await captureLogs(() => runPhase5bReconciliation('TEST-MERGES-1', runDir, {
      draftPath: join(runDir, 'drafts/x.md'),
      state: { task: {} },
      phase5aMergesSidecar,
    }))

    expect(output).toContain('Merges this round')
    expect(output).toContain('Sort descending on metric → merged-into → Sort ascending on metric')
    expect(output).toContain('Legacy export dialog → superseded-by → Export via toolbar')
    expect(output).toContain('Deprecated filter chip → out-of-scope → (none)')
    // The unrelated XF-audit gate is untouched: exact skip shape preserved.
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-env' })
  })

  it('also surfaces merges on the no-audit-file skip path (XF enabled, xf_audit.json absent)', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    const { result, output } = await captureLogs(() => runPhase5bReconciliation('TEST-MERGES-2', runDir, {
      draftPath: join(runDir, 'drafts/x.md'),
      state: { task: {} },
      phase5aMergesSidecar: {
        round: 1,
        removed: [{ removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'r' }],
      },
    }))

    expect(output).toContain('Merges this round')
    expect(output).toContain('A → merged-into → B')
    expect(result).toEqual({ skipped: true, reason: 'no-audit-file' })
  })

  it('back-compat: no phase5aMergesSidecar in ctx -> no merges output, byte-identical skip result', async () => {
    const { result, output } = await captureLogs(() => runPhase5bReconciliation('TEST-MERGES-3', runDir, {
      draftPath: join(runDir, 'drafts/x.md'),
      state: { task: {} },
    }))

    expect(output).not.toContain('Merges this round')
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-env' })
  })

  it('back-compat: phase5aMergesSidecar with an empty removed array -> no merges output', async () => {
    const { output } = await captureLogs(() => runPhase5bReconciliation('TEST-MERGES-4', runDir, {
      draftPath: join(runDir, 'drafts/x.md'),
      state: { task: {} },
      phase5aMergesSidecar: { round: 1, removed: [] },
    }))

    expect(output).not.toContain('Merges this round')
  })

  it('back-compat: absent phase5a sidecar (loadAuditSidecar default {}) -> no merges output', async () => {
    const { output } = await captureLogs(() => runPhase5bReconciliation('TEST-MERGES-5', runDir, {
      draftPath: join(runDir, 'drafts/x.md'),
      state: { task: {} },
      phase5aMergesSidecar: {},
    }))

    expect(output).not.toContain('Merges this round')
  })
})

describe('phase5a round resolution for the phase5b merges section (runPhase.mjs wiring)', () => {
  it('resolvePreviousDraftPath + parseRoundFromDraftPath + loadAuditSidecar compose to the LATEST phase5a round, not round 1', async () => {
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# r1 draft', 'utf8')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r2.md'), '# r2 draft', 'utf8')
    const sidecarR1 = { round: 1, removed: [{ removed_title: 'Stale round-1 removal', disposition: 'merged-into', target_title: 'X', reason: 'r' }] }
    const sidecarR2 = { round: 2, removed: [{ removed_title: 'Current round-2 removal', disposition: 'superseded-by', target_title: 'Y', reason: 'r' }] }
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase5a_r1.json'), JSON.stringify(sidecarR1), 'utf8')
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase5a_r2.json'), JSON.stringify(sidecarR2), 'utf8')

    const beforePath = await resolvePreviousDraftPath({}, runDir, 'phase5b')
    expect(beforePath).toMatch(/qa_plan_phase5a_r2\.md$/)

    const round = parseRoundFromDraftPath(beforePath)
    expect(round).toBe(2)

    const sidecar = await loadAuditSidecar(runDir, 'phase5a', round)
    expect(sidecar).toEqual(sidecarR2)
  })
})

// Task 3.4b fix-round-1 (Critical review finding). The Round-1 composition
// test directly above only ever exercised `task = {}` — the branch of
// `resolvePreviousDraftPath` that takes the `previousMap.phase5b ===
// 'phase5a'` fallback (findLatestPhaseDraftPath). It never exercised the
// OTHER branch of that same function: `task.return_to_phase === 'phase5b'`,
// which `resolvePreviousDraftPath` special-cases to return
// `task.latest_draft_path` instead. That branch is not a rare corner case —
// it is exactly the state set after every phase5b "return phase5b" checkpoint
// verdict (references/review-rubric-phase5b.md:46; gated by the
// `rerunRequested` check at runPhase.mjs:722), i.e. every phase5b self-loop
// round 2+. On that path, `task.latest_draft_path` is the PREVIOUS phase5b
// draft (e.g. `qa_plan_phase5b_r1.md`, or a `_r1_reconciled.md` sibling),
// not a phase5a draft at all — so deriving "the phase5a round" from it
// silently extracted a phase5b round number (or 0 for the `_reconciled.md`
// case, which does not match parseRoundFromDraftPath's `_r(\d+)\.md$`
// pattern) instead. The Round-1 report's claim that the composition test
// "proves the composition, not ambiguous" was therefore overstated: it proved
// correctness for one of the two branches inside resolvePreviousDraftPath,
// not for the branch actually reachable on a phase5b self-loop.
describe('phase5a round resolution for the phase5b merges section — self-loop round 2+ (Task 3.4b fix-round-1)', () => {
  it('resolves the phase5a round independently of beforePath when task.return_to_phase === "phase5b" (self-loop), where resolvePreviousDraftPath returns the previous phase5b draft instead of a phase5a draft', async () => {
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r2.md'), '# phase5a r2 draft', 'utf8')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b r1 draft', 'utf8')
    const sidecarR1WrongPhase = { round: 1, removed: [{ removed_title: 'Stale — belongs to no phase5a round', disposition: 'merged-into', target_title: 'W', reason: 'r' }] }
    const sidecarR2 = { round: 2, removed: [{ removed_title: 'Self-loop round-2 removal', disposition: 'superseded-by', target_title: 'Z', reason: 'r' }] }
    // A phase5b-qualified round-1 sidecar exists too, to prove the fixed
    // resolution reads the phase5a-qualified filename, never the phase5b one.
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase5b_r1.json'), JSON.stringify(sidecarR1WrongPhase), 'utf8')
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase5a_r2.json'), JSON.stringify(sidecarR2), 'utf8')

    const task = {
      return_to_phase: 'phase5b',
      latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'),
    }

    // Demonstrates the bug: on a phase5b self-loop, resolvePreviousDraftPath's
    // return_to_phase special case returns the PREVIOUS phase5b draft, not a
    // phase5a draft at all. Deriving a round from it (the pre-fix wiring)
    // extracts a phase5b round number that has no relationship to the phase5a
    // round that actually fed this phase5b sequence.
    const beforePath = await resolvePreviousDraftPath(task, runDir, 'phase5b')
    expect(beforePath).toMatch(/qa_plan_phase5b_r1\.md$/)
    expect(parseRoundFromDraftPath(beforePath)).toBe(1)

    // The fixed composition resolves independently of beforePath / self-loop
    // state: the latest phase5a draft actually on disk, regardless of how
    // many phase5b self-loops have run.
    const phase5aDraftPath = await findLatestPhaseDraftPath(runDir, 'phase5a')
    expect(phase5aDraftPath).toMatch(/qa_plan_phase5a_r2\.md$/)
    const round = parseRoundFromDraftPath(phase5aDraftPath)
    expect(round).toBe(2)
    const sidecar = await loadAuditSidecar(runDir, 'phase5a', round)
    expect(sidecar).toEqual(sidecarR2)
  })

  it('regression guard: the first phase5b round (task.return_to_phase !== "phase5b") still resolves via the same fixed composition', async () => {
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a r1 draft', 'utf8')
    const sidecarR1 = { round: 1, removed: [{ removed_title: 'First-round removal', disposition: 'merged-into', target_title: 'A', reason: 'r' }] }
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase5a_r1.json'), JSON.stringify(sidecarR1), 'utf8')

    const phase5aDraftPath = await findLatestPhaseDraftPath(runDir, 'phase5a')
    expect(phase5aDraftPath).toMatch(/qa_plan_phase5a_r1\.md$/)
    const round = parseRoundFromDraftPath(phase5aDraftPath)
    expect(round).toBe(1)
    const sidecar = await loadAuditSidecar(runDir, 'phase5a', round)
    expect(sidecar).toEqual(sidecarR1)
  })
})
