// Task 3.4 (spec §4 duplicate gate): the phase5a reviewer prompt must carry
// the mechanical overlapRatio pre-pass candidate pairs so the qa-reviewer
// rubric's blocking dimension has something concrete to resolve.
//
// Two prompt-building paths exist for phase5a:
//   - buildSinglePhaseAgent (phaseDescriptions/phase5a.mjs, PHASE_DESCRIPTION_BUILDERS) —
//     exercised by scripts/test/phaseDescriptions.byteIdentical.test.mjs and
//     phaseDescriptions.phase5aLensEnumeration.test.mjs, but NOT the live
//     runtime path for phase5a/5b (see runPhase.mjs: phaseId === 'phase5a' ||
//     'phase5b' routes through buildSinglePhaseReviewAgent instead).
//   - buildSinglePhaseReviewAgent (promptBuilders.mjs, agentName: 'qa-reviewer') —
//     the actual live dispatch path (runPhase.mjs line ~781).
// Both must carry the duplicate-candidate block, so both are covered here.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase5aDescription } from '../../lib/phaseDescriptions/phase5a.mjs'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = join(TEST_DIR, '..', '../../references/review-rubric-phase5a.md')

const baseArgs = {
  featureId: 'BCED-4819',
  runDir: '/tmp/run',
  paths: {
    inputDraftPath: '/tmp/run/drafts/qa_plan_phase4a_r1.md',
    outputDraftPath: '/tmp/run/drafts/qa_plan_phase5a_r1.md',
  },
}

describe('Phase 5a description — duplicate candidate pre-pass (unit)', () => {
  it('reports zero candidates when no draftScenarios are supplied', () => {
    const prompt = buildPhase5aDescription(baseArgs)
    expect(prompt).toContain('flagged 0 candidate pairs this round')
    expect(prompt).not.toContain('BLOCKING (see references/review-rubric-phase5a.md')
  })

  it('lists flagged pairs and the blocking merge-disposition rule when scenarios overlap', () => {
    const scen = [
      { title: 'Sort metric ascending on column axis', block: 'sort metric ascending column axis apply' },
      { title: 'Ascending metric sort on the column axis', block: 'ascending metric sort column axis apply' },
      { title: 'Delete a saved view', block: 'delete saved view confirm' },
    ]
    const prompt = buildPhase5aDescription({ ...baseArgs, draftScenarios: scen })
    expect(prompt).toContain('"Sort metric ascending on column axis" ~ "Ascending metric sort on the column axis"')
    expect(prompt).toContain('BLOCKING (see references/review-rubric-phase5a.md "Duplicate Candidate Gate")')
    expect(prompt).toContain('merged-into')
    expect(prompt).toContain('superseded-by')
    expect(prompt).not.toContain('Delete a saved view')
  })

  // Item 003 fix round 1, finding 7 (hunter): buildPhase5aDescription calls
  // formatDuplicateCandidatesBlock WITHOUT overflowSidecarPath, so its cap never activates
  // (formatDuplicateCandidatesBlock's overCap check is `pairs.length > CAP && overflowSidecarPath`
  // — a falsy path makes overCap always false) — an unbounded inline list "if ever wired". Fix:
  // thread overflowSidecarPath through so the cap activates exactly like the live
  // buildSinglePhaseReviewAgent path already does.
  it('caps the inline list when overflowSidecarPath is supplied and pairs exceed the cap', () => {
    // 11 scenarios sharing IDENTICAL block content -> every pair has overlapRatio 1.0 -> a
    // fully-connected clique of C(11,2) = 55 pairs, safely over DUPLICATE_PAIR_INLINE_CAP (50).
    const scen = Array.from({ length: 11 }, (_, i) => ({ title: `variant ${i}`, block: 'identical shared body text for every variant' }))
    const withoutSidecar = buildPhase5aDescription({ ...baseArgs, draftScenarios: scen })
    expect(withoutSidecar).not.toContain('more pairs in')   // no path to write overflow to -> cap can't activate

    const withSidecar = buildPhase5aDescription({ ...baseArgs, draftScenarios: scen, overflowSidecarPath: '/tmp/run/context/duplicate_candidates_BCED-4819_r1.md' })
    expect(withSidecar).toContain('more pairs in /tmp/run/context/duplicate_candidates_BCED-4819_r1.md')
  })
})

describe('Phase 5a review rubric — Duplicate Candidate Gate BF-DUP row instruction (review finding follow-up)', () => {
  it('instructs recording an un-merged flagged pair as a BF-DUP-<n> row in ## Blocking Findings, paired with a ## Rewrite Requests row', () => {
    const rubric = readFileSync(RUBRIC_PATH, 'utf8')
    const sectionStart = rubric.indexOf('## Duplicate Candidate Gate')
    const sectionEnd = rubric.indexOf('## Request Fulfillment Gate')
    expect(sectionStart).toBeGreaterThan(-1)
    expect(sectionEnd).toBeGreaterThan(sectionStart)
    const gateSection = rubric.slice(sectionStart, sectionEnd)

    // Sibling BLOCKING dimensions (BF-FEAT-<n>, BF-LENS-<lens_id>) both hook the
    // existing enforcement machinery — validateSectionReviewChecklist's BF-N ↔
    // Rewrite Requests pairing and validateReviewDelta's resolution gate — by
    // instructing the reviewer to record a row in `## Blocking Findings` using a
    // dedicated id prefix. The Duplicate Candidate Gate must do the same with
    // `BF-DUP-<n>` so an un-merged duplicate can't sail through accept via only
    // a Rewrite Requests row + sidecar entry.
    expect(gateSection).toContain('BF-DUP-')
    expect(gateSection).toContain('## Blocking Findings')
    expect(gateSection).toContain('## Rewrite Requests')
  })
})

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDirWithDraft(featureId, draftBody) {
  const dir = mkdtempSync(join(tmpdir(), 'phase5a-dup-gate-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), draftBody)
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

const NEAR_DUPLICATE_DRAFT = `
- EndToEnd
    - Sort
        * <P1> Sort metric ascending on column axis
            - Apply ascending sort on the column axis
                - Rows reorder ascending

        * <P1> Ascending metric sort on the column axis
            - Apply ascending sort on the column axis
                - Rows reorder ascending

        * <P1> Delete a saved view
            - Delete the saved view and confirm
                - The view is removed
`

describe('Phase 5a description — duplicate candidate pre-pass (I/O wiring, promptBuilders.mjs)', () => {
  it('parses the real input draft and injects the flagged pair into the phase5a agent prompt', async () => {
    const runDir = makeRunDirWithDraft('FEAT-DUP', NEAR_DUPLICATE_DRAFT)
    const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-DUP', runDir, { feature_id: 'FEAT-DUP' })
    expect(agent.prompt).toContain('DUPLICATE CANDIDATE PRE-PASS')
    expect(agent.prompt).toContain('"Sort metric ascending on column axis" ~ "Ascending metric sort on the column axis"')
    expect(agent.prompt).not.toContain('"Delete a saved view"')
  })

  it('yields zero candidates (not a throw) when the input draft has no parseable scenario bullets', async () => {
    const runDir = makeRunDirWithDraft('FEAT-EMPTY', '# no scenarios yet\n')
    const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-EMPTY', runDir, { feature_id: 'FEAT-EMPTY' })
    expect(agent.prompt).toContain('flagged 0 candidate pairs this round')
  })

  // Item 003 fix round 1, finding 7 + fix round 2, finding 5: buildPhaseTaskText (the
  // buildSinglePhaseAgent call site) threads the overflow sidecar path ONLY when that sidecar
  // file actually EXISTS on disk — nothing on this (dead) description-builder path writes the
  // sidecar (the live buildSinglePhaseReviewAgent path is the sidecar's writer), so
  // unconditionally threading the path made the prompt reference a file the agent could never
  // read (a dangling reference).
  it('references the overflow sidecar when it EXISTS (e.g. written by the live path for the same round)', async () => {
    const manyDuplicates = [
      '- EndToEnd',
      '    - Sort',
      ...Array.from({ length: 11 }, (_, i) => [
        `        * <P1> variant ${i}`,
        '            - identical shared body text for every variant',
      ]).flat(),
    ].join('\n')
    const runDir = makeRunDirWithDraft('FEAT-DUP-CAP', manyDuplicates)
    writeFileSync(join(runDir, 'context', 'duplicate_candidates_FEAT-DUP-CAP_r1.md'), '- "a" ~ "b" (overlap 0.99)\n')
    const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-DUP-CAP', runDir, { feature_id: 'FEAT-DUP-CAP' })
    expect(agent.prompt).toContain(`more pairs in ${runDir}/context/duplicate_candidates_FEAT-DUP-CAP_r1.md`)
  })

  it('never emits a DANGLING sidecar reference when the sidecar file does not exist on this path', async () => {
    const manyDuplicates = [
      '- EndToEnd',
      '    - Sort',
      ...Array.from({ length: 11 }, (_, i) => [
        `        * <P1> variant ${i}`,
        '            - identical shared body text for every variant',
      ]).flat(),
    ].join('\n')
    const runDir = makeRunDirWithDraft('FEAT-DUP-NOSIDE', manyDuplicates)
    const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-DUP-NOSIDE', runDir, { feature_id: 'FEAT-DUP-NOSIDE' })
    expect(agent.prompt).not.toContain('more pairs in')
    // With no sidecar to spill to, every pair renders inline (the cap cannot activate — the
    // alternative would be silently dropping pairs, which "nothing may be dropped" forbids).
    expect(agent.prompt).toContain('DUPLICATE CANDIDATE PRE-PASS')
  })
})

describe('Phase 5a description — duplicate candidate pre-pass (LIVE dispatch path: buildSinglePhaseReviewAgent / qa-reviewer)', () => {
  it('parses the real input draft and injects the flagged pair into the live qa-reviewer prompt', async () => {
    const runDir = makeRunDirWithDraft('FEAT-DUP-LIVE', NEAR_DUPLICATE_DRAFT)
    const agent = await buildSinglePhaseReviewAgent('phase5a', 'FEAT-DUP-LIVE', runDir, { feature_id: 'FEAT-DUP-LIVE' })
    expect(agent.agentName).toBe('qa-reviewer')
    expect(agent.prompt).toContain('DUPLICATE CANDIDATE PRE-PASS')
    expect(agent.prompt).toContain('"Sort metric ascending on column axis" ~ "Ascending metric sort on the column axis"')
    expect(agent.prompt).toContain('BLOCKING (see references/review-rubric-phase5a.md "Duplicate Candidate Gate")')
    expect(agent.prompt).not.toContain('"Delete a saved view"')
  })

  it('yields zero candidates (not a throw) on the live path when the draft has no parseable scenario bullets', async () => {
    const runDir = makeRunDirWithDraft('FEAT-EMPTY-LIVE', '# no scenarios yet\n')
    const agent = await buildSinglePhaseReviewAgent('phase5a', 'FEAT-EMPTY-LIVE', runDir, { feature_id: 'FEAT-EMPTY-LIVE' })
    expect(agent.prompt).toContain('flagged 0 candidate pairs this round')
  })
})
