import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase1Agents, buildFigmaRecapturePrompt, buildPhase1Request } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'
import { DEFERRED_EVIDENCE_SENTINEL } from '../../lib/uxEvidence/uxEvidenceSentinel.mjs'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib')

describe('DEFERRED EVIDENCE sentinel (AC-11)', () => {
  it('the provisional figma prompt emits the sentinel token verbatim', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-sentinel-'))
    try {
      const agents = await buildPhase1Agents('BCIN-1', runDir, { has_supporting_artifacts: false }, {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/x/Y',
        provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
      })
      expect(agents[0].prompt).toContain(DEFERRED_EVIDENCE_SENTINEL)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('buildFigmaRecapturePrompt drops the provisional deferral and asks for a real capture', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-recapture-'))
    try {
      const prompt = buildFigmaRecapturePrompt('BCIN-1', runDir, {
        seed_figma_url: 'https://www.figma.com/design/x/Y',
        provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
      }, {})
      expect(prompt).toContain('capture the frames')
      expect(prompt).not.toContain(DEFERRED_EVIDENCE_SENTINEL)
      expect(prompt).not.toContain('PENDING')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('the raw literal is defined once — every other module uses the identifier (no second literal)', () => {
    const sentinelSrc = readFileSync(join(LIB, 'uxEvidence', 'uxEvidenceSentinel.mjs'), 'utf8')
    // Batch-5: the figma-provisional branch that consumes DEFERRED_EVIDENCE_SENTINEL moved
    // from promptDrafting/promptBuilders.mjs into promptDrafting/phase1ArtifactRequirements.mjs
    // (its new physical home) -- this assertion follows it there.
    const promptSrc = readFileSync(join(LIB, 'promptDrafting', 'phase1ArtifactRequirements.mjs'), 'utf8')
    expect((sentinelSrc.match(/'DEFERRED EVIDENCE'/g) || []).length).toBe(1)
    expect(promptSrc).toContain('DEFERRED_EVIDENCE_SENTINEL')
    expect(promptSrc).not.toContain("'DEFERRED EVIDENCE'")
  })

  // Review Finding 2 (tightened Task-7 Step-3 drift guard): the plan's own regression
  // command (`grep -rn "'DEFERRED EVIDENCE'" scripts/lib | grep -v uxEvidenceSentinel.mjs`)
  // only matches a quote-BOUNDED literal, so a raw occurrence sitting mid-string (e.g. as
  // prose inside a halt-message constant) reports clean while AC-11's "no second literal"
  // invariant is actually broken. This sweep greps for the BARE substring across every
  // scripts/lib module (excluding the sentinel's own source of truth) and asserts zero hits
  // — it would have failed against refineUxGate.mjs's former EXPECTED_CAPTURE_LINE, which
  // embedded "...the DEFERRED EVIDENCE sentinel removed." as prose instead of interpolating
  // the imported DEFERRED_EVIDENCE_SENTINEL constant.
  it('no bare "DEFERRED EVIDENCE" substring drifted into any scripts/lib module (Task 7 Step 3, tightened for mid-string occurrences)', () => {
    const offenders = readdirSync(LIB, { recursive: true })
      .filter((f) => f.endsWith('.mjs') && !f.endsWith('uxEvidenceSentinel.mjs'))
      .filter((f) => readFileSync(join(LIB, f), 'utf8').includes('DEFERRED EVIDENCE'))
    expect(offenders).toEqual([])
  })
})

// Consumer-side coverage for the figma-pending predicate now delegated to
// hasFigmaPendingMarker (captureArrivalRecognizer.mjs) — locks in that
// buildPhase1Task's figma branch selection is unchanged post-refactor.
describe('figma-pending predicate delegation (buildPhase1Task figma branch selection)', () => {
  const requestTask = (task) => buildPhase1Request('figma', 'BCIN-1', '/tmp/run', {}, task).request.task

  it('figma-pending marker present → provisional deferral prompt', () => {
    const prompt = requestTask({
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    })
    expect(prompt).toContain('UX evidence is PENDING')
    expect(prompt).toContain(DEFERRED_EVIDENCE_SENTINEL)
  })

  it('non-figma provisional marker → real-capture prompt (not provisional)', () => {
    const prompt = requestTask({
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'confluence-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    })
    expect(prompt).toContain('Figma access is gated at phase 0.5')
    expect(prompt).not.toContain('UX evidence is PENDING')
    expect(prompt).not.toContain(DEFERRED_EVIDENCE_SENTINEL)
  })

  it('no provisional array → real-capture prompt (not provisional)', () => {
    const prompt = requestTask({ seed_figma_url: 'https://www.figma.com/design/x/Y' })
    expect(prompt).toContain('Figma access is gated at phase 0.5')
    expect(prompt).not.toContain('UX evidence is PENDING')
    expect(prompt).not.toContain(DEFERRED_EVIDENCE_SENTINEL)
  })

  it('undefined task → does not throw, real-capture prompt (not provisional)', () => {
    const prompt = requestTask(undefined)
    expect(prompt).toContain('Figma access is gated at phase 0.5')
    expect(prompt).not.toContain('UX evidence is PENDING')
    expect(prompt).not.toContain(DEFERRED_EVIDENCE_SENTINEL)
  })
})
