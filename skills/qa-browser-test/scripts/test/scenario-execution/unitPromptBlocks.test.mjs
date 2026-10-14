import { describe, it, expect } from 'vitest'
import {
  findingsCaptureBlock,
  staleCorrectionBlock,
  execBriefingBlock,
  provenAbsenceCitationBlock,
  executionInstructionsBlock,
} from '../../lib/scenario-execution/unitPromptBlocks.mjs'
import { scenarioOutputBlock } from '../../lib/scenario-execution/scenarioOutputContract.mjs'
import { CAPTURE_FAILURE_MARKER } from '../../lib/browser-session/captureFindingCommand.mjs'
import {
  librarySubscriptionNavigationBlock,
} from '../../lib/scenario-execution/librarySubscriptionNavigation.mjs'

// screenshotBlock moved to ./screenshotLocation.test.mjs alongside its module.

describe('librarySubscriptionNavigationBlock — Library 26.08 bounded navigation', () => {
  const navigationScenario = {
    id: 'campaign_fcaab110:master',
    v3: { surface: 'Library-SubscriptionList' },
    steps: [{
      action: 'Open the Library subscription list',
      expected_result: 'The subscription list renders without an authentication or environment error',
    }],
  }

  it('renders the current selector, both navigation oracles, and the one-retry cap', () => {
    const block = librarySubscriptionNavigationBlock(navigationScenario)

    expect(block).toContain('1400×900')
    expect(block).toContain('[data-feature-id="library-sidebar-subscriptions"]')
    expect(block).toMatch(/grid headings/i)
    expect(block).toContain('No Subscriptions')
    expect(block).toMatch(/one.*reset.*one.*retry/i)
    expect(block).toMatch(/authentication.*environment error/i)
  })

  it('requires before/action/final screenshots and a positive result timing span', () => {
    const block = librarySubscriptionNavigationBlock(navigationScenario)

    for (const phase of ['before', 'action', 'final']) {
      expect(block).toMatch(new RegExp(`${phase}.*screenshot`, 'i'))
    }
    expect(block).toMatch(/started_at.*completed_at/i)
    expect(block).toMatch(/positive.*timing span/i)
    expect(block).toMatch(/recovery_attempts/i)
    expect(block).toContain('contract_version: 1')
  })

  it('does not weaken a fixture-specific owner-row oracle on the same surface', () => {
    const fixtureScenario = {
      ...navigationScenario,
      steps: [{
        action: 'Open the Library subscription list',
        expected_result: 'The owner-bound row for SUB_SnapshotLegacySendContent is visible',
      }],
    }

    expect(librarySubscriptionNavigationBlock(fixtureScenario)).toBe('')
  })

  it('does not match a single owner-row step that embeds the generic navigation phrases', () => {
    expect(librarySubscriptionNavigationBlock({
      ...navigationScenario,
      steps: [{
        action: 'Open the Library subscription list and inspect its owner-bound rows',
        expected_result: 'The subscription list renders without an authentication or environment error and SUB_A is owned by mstr1',
      }],
    })).toBe('')
  })

  it('matches the exact authoritative identity after whitespace and case normalization', () => {
    expect(librarySubscriptionNavigationBlock({
      ...navigationScenario,
      steps: [{
        action: '  OPEN   THE library subscription LIST  ',
        expected_result: ' THE subscription list renders without an AUTHENTICATION or environment error ',
      }],
    })).toContain('Library 26.08 subscription-list navigation')
  })

  it('does not render for an unrelated surface', () => {
    expect(librarySubscriptionNavigationBlock({
      ...navigationScenario,
      v3: { surface: 'Library-Dashboard' },
    })).toBe('')
  })
})

// Task 2 (checklist 3, A8) — findings/stale-correction blocks route their finding
// file through the caller-supplied per-attempt scratch dir instead of the shared
// `/tmp`, which collides across concurrently-dispatched units.
describe('findingsCaptureBlock — scratch-dir routing (Task 2, A8)', () => {
  const base = { scenarioId: 'scenario-01', generation: 1, strategyTestRunDir: '/runs/st' }

  it('without scratchDir: keeps the legacy /tmp/finding.json path byte-stable', () => {
    const block = findingsCaptureBlock(base)
    expect(block).toContain('JSON.stringify')
    expect(block).toContain('--from-file /tmp/finding.json --json')
    expect(block).not.toMatch(/cat > .*<<['"]JSON['"]/)
  })

  it('with scratchDir: writes to <scratchDir>/finding.json and never mentions /tmp', () => {
    const block = findingsCaptureBlock({ ...base, scratchDir: '/x/scratch' })
    expect(block).toContain('JSON.stringify')
    expect(block).toContain('--from-file /x/scratch/finding.json --json')
    expect(block).not.toContain('/tmp/finding.json')
    expect(block).not.toContain('/tmp')
  })
})

// Seventh pass. Both blocks taught a BARE capture call, so a unit whose findings all
// failed to store reported success and lost every one of them.
describe('findings capture is asserted, not assumed', () => {
  const base = { scenarioId: 'scenario-01', generation: 1, strategyTestRunDir: '/runs/st' }

  it('findingsCaptureBlock asserts the stored flag and shouts on failure', () => {
    const block = findingsCaptureBlock(base)
    expect(block).toContain(`grep -q '"stored":true' "$capture_output"`)
    expect(block).toContain(CAPTURE_FAILURE_MARKER)
  })

  it('preserves a rejected payload beside the capture transcript for commit-time evidence', () => {
    const block = findingsCaptureBlock({ ...base, scratchDir: '/x/scratch' })

    expect(block).toContain('capture_rejected=/x/scratch/finding.json.capture-${capture_sequence}.rejected')
    expect(block).toContain('cp /x/scratch/finding.json "$capture_rejected"')
    expect(block).toContain('cat "$capture_output"')
  })

  it('findingsCaptureBlock redirects rather than pipes, so the status stays the capture\'s own', () => {
    expect(findingsCaptureBlock(base)).not.toMatch(/capture-finding[^\n]*\|/)
  })

  // What the marker OBLIGES is stated once per prompt, by buildPreamble — which is
  // prepended to every unit prompt in every stage, while these two blocks are Stage 6 only.
  // Repeating it here rendered the same paragraph twice in one assembled prompt.
  it.each([
    ['findingsCaptureBlock', findingsCaptureBlock],
    ['staleCorrectionBlock', staleCorrectionBlock],
  ])('%s does not restate the contract the preamble owns', (_name, build) => {
    expect(build(base)).not.toContain('observations[]')
  })
})

describe('staleCorrectionBlock — compact correction delta', () => {
  const base = { scenarioId: 'scenario-01', generation: 1, strategyTestRunDir: '/runs/st' }

  it('reuses the finding recipe instead of rendering a second heredoc or capture command', () => {
    const block = staleCorrectionBlock(base)
    expect(block).not.toContain("<<'JSON'")
    expect(block).not.toContain('capture-finding')
    expect(block).toMatch(/reuse the finding payload\s+and capture command above/)
  })

  it('keeps the generation-scoped stale and superseded finding ids as a compact stub', () => {
    const block = staleCorrectionBlock(base)
    expect(block).toContain('"type": "stale"')
    expect(block).toContain('"finding_id": "scenario-01:local:1:<next number>"')
    expect(block).toContain('"supersedes_finding_id": "scenario-01:local:1:<the earlier number you are invalidating>"')
  })
})

// Pure splice used by buildScenarioPrompt to inject the loaded exec_briefing.md content —
// the caller (buildScenarioPrompt) owns loading the template text, this function only
// substitutes the placeholder, keeping every block builder in this module pure/I/O-free.
describe('execBriefingBlock — {{SCRATCH_DIR}} placeholder splice (Task 2, A8)', () => {
  it('replaces every {{SCRATCH_DIR}} occurrence with the literal path', () => {
    const template = 'Scratch is `{{SCRATCH_DIR}}`. Write inside `{{SCRATCH_DIR}}` only.'
    const out = execBriefingBlock(template, '/runs/r/scenarios/s1/attempts/1/scratch')
    expect(out).toBe('Scratch is `/runs/r/scenarios/s1/attempts/1/scratch`. Write inside `/runs/r/scenarios/s1/attempts/1/scratch` only.')
    expect(out).not.toContain('{{SCRATCH_DIR}}')
  })

  it('leaves template text with no placeholder untouched', () => {
    expect(execBriefingBlock('no placeholder here', '/x')).toBe('no placeholder here')
  })
})

// The executor is the only party that KNOWS whether a check was automated or
// manual, and nothing ever asked it to say. The report could therefore describe
// what a scenario concluded and never how — and inferring "automated" from the
// wording of a check would be a claim about how the work was done, made up.
//
// So `verification[]` is part of the result contract, with an explicit `method`
// from a closed vocabulary. Absent on every run already on disk, which the report
// handles by falling back to check_results.
describe('scenarioOutputBlock — the verification contract', () => {
  const block = () => scenarioOutputBlock({
    scenarioId: 'campaign_a:master',
    outputDir: '/abs/run/scenarios/campaign_a:master',
    errorCodes: ['OPERATION_ABSENT', 'PRODUCT_GAP'],
    screenshotDirNote: 'shots go here',
  })

  it('asks for a verification array in the result shape', () => {
    expect(block()).toContain('"verification"')
  })

  it('names every method the vocabulary allows', () => {
    const text = block()
    for (const method of ['dom_probe', 'network_payload', 'screenshot', 'mailpit', 'cli', 'operator_manual']) {
      expect(text, method).toContain(method)
    }
  })

  it('asks for expected AND observed per entry, not just a verdict', () => {
    const text = block()
    expect(text).toContain('"expected"')
    expect(text).toContain('"observed"')
  })

  // The rule that keeps the field honest: a guess about the method is worse than
  // no method, because the report prints it as fact.
  it('tells the executor to record the method it actually used, never a guess', () => {
    expect(block()).toMatch(/actually used|never guess|do not guess/i)
  })

  it('still carries the pre-existing result fields', () => {
    const text = block()
    expect(text).toContain('"observations"')
    expect(text).toContain('"steps_total"')
    expect(text).toContain('OPERATION_ABSENT')
  })

  it('renders the result JSON as an 8–12-line skeleton', () => {
    const text = block()
    const skeleton = text.slice(text.lastIndexOf('```json') + 7, text.lastIndexOf('```')).trim()
    expect(skeleton.split('\n').length).toBeGreaterThanOrEqual(8)
    expect(skeleton.split('\n').length).toBeLessThanOrEqual(12)
  })

  it('gates defect_candidates on the same flag as the C3 loop', () => {
    expect(block()).not.toContain('"defect_candidates"')
    expect(scenarioOutputBlock({
      scenarioId: 'campaign_a:master',
      outputDir: '/abs/run/scenarios/campaign_a:master',
      errorCodes: ['OPERATION_ABSENT'],
      defectCandidates: true,
    })).toContain('"defect_candidates"')
  })

  it('keeps the C3-enabled result skeleton compact without dropping required fields', () => {
    const text = scenarioOutputBlock({
      scenarioId: 'campaign_a:master',
      outputDir: '/abs/run/scenarios/campaign_a:master',
      errorCodes: ['OPERATION_ABSENT'],
      screenshotPathPrefix: 'scenarios/campaign_a:master/screenshots',
      defectCandidates: true,
    })
    const skeleton = text.slice(text.lastIndexOf('```json') + 7, text.lastIndexOf('```')).trim()

    expect(skeleton.split('\n').length).toBeGreaterThanOrEqual(8)
    expect(skeleton.split('\n').length).toBeLessThanOrEqual(12)
    for (const field of [
      '"status"', '"failure_kind"', '"steps_total"', '"knowledge_required"',
      '"defect_candidates"', '"verification"', '"check_results"', '"errors"',
    ]) expect(skeleton, field).toContain(field)
    expect(skeleton).toContain('scenarios/campaign_a:master/screenshots/')
  })
})

// ONE SHAPE FOR A CITED SCREENSHOT, and the reason it has to be one is that a
// consumer cannot tell a wrong resolution from a lost file.
//
// This contract used to state TWO shapes forty lines apart — `errors[].screenshot`
// by a run-relative example, `verification[].screenshots` by a bare-filename one —
// and said nothing at all about `check_results[].screenshots`. Measured on
// BCIN-8194's real run: 13 citations, 10 distinct paths, 5 of them bare and
// resolving to nothing when read as run-relative. Every one of those 5 came from
// `check_results[]`, the field with no example to copy.
//
// The prefix is SUPPLIED, not derived. The orchestrator already knows the
// run-relative screenshots directory (unitRelativePaths), so handing the executor
// the literal string removes the only step where it could guess — which is
// stageDeclaredIo.mjs's rule applied to a prompt instead of a declaration.
describe('scenarioOutputBlock — one citation shape', () => {
  const PREFIX = 'scenarios/campaign_a:master/screenshots'
  const block = () => scenarioOutputBlock({
    scenarioId: 'campaign_a:master',
    outputDir: '/abs/run/scenarios/campaign_a:master',
    errorCodes: ['OPERATION_ABSENT'],
    screenshotPathPrefix: PREFIX,
  })

  it('states the rule once, in prose, naming all THREE citation fields', () => {
    const text = block()
    expect(text).toContain('errors[].screenshot')
    expect(text).toContain('verification[].screenshots')
    expect(text).toContain('check_results[].screenshots')
  })

  it('gives the run-relative prefix literally so nothing has to be derived', () => {
    expect(block()).toContain(PREFIX)
  })

  // The regression that produced the mixed run: an example is what the executor
  // copies, so a bare-filename example IS the instruction, whatever the prose says.
  it('shows NO bare-filename screenshot example anywhere', () => {
    for (const line of block().split('\n')) {
      const cited = line.match(/"[^"]*\.png"/g) ?? []
      for (const name of cited) {
        expect(name, `bare screenshot citation in: ${line.trim()}`).toContain(`${PREFIX}/`)
      }
    }
  })

  it('prefixes the verification example, which used to be the bare one', () => {
    const text = block()
    const shown = text.slice(text.indexOf('"verification"'), text.indexOf('"errors"'))
    expect(shown).toContain(`${PREFIX}/`)
  })

  it('shows check_results in the result shape, so it has an example to copy', () => {
    expect(block()).toContain('"check_results"')
  })

  // Absent prefix must not silently produce `undefined/x.png` in a prompt an
  // executor then obeys. No prefix means no example claiming a location.
  it('omits the prefix rather than interpolating undefined when none is supplied', () => {
    const text = scenarioOutputBlock({
      scenarioId: 'campaign_a:master', outputDir: '', errorCodes: ['OPERATION_ABSENT'],
    })
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('null/')
  })
})

describe('provenAbsenceCitationBlock — names the proved control', () => {
  const citation = (key) => ({
    schema_version: 1,
    dropped_checks: [{ check_id: 'absent' }],
    citation: {
      key,
      error_code: 'UI_CONTROL_ABSENT',
      proving_unit: 'scenario-11',
      evidence: { result_path: 'scenarios/scenario-11/result.json', screenshot: null },
    },
  })

  it('names Keep Only when that is the proof', () => {
    const block = provenAbsenceCitationBlock(citation('library.keep-only-exclude'))
    expect(block).toMatch(/Keep Only/i)
    expect(block).toContain('scenario-11')
    expect(block).toContain('scenarios/scenario-11/result.json')
    expect(block).toMatch(/do not\s+re-prove|stop repeating|do not repeat/i)
    expect(block).toContain('UI_CONTROL_ABSENT')
  })

  it('still names Pause for the consumption Pause proof', () => {
    const block = provenAbsenceCitationBlock(citation('library.pause-consumption-controls'))
    expect(block).toMatch(/Pause control absent/i)
    expect(block).toContain('scenario-11')
  })
})

describe('executionInstructionsBlock — proven-missing operations', () => {
  it('tells the executor to stop repeating a context-proved missing operation and keep the failed check', () => {
    const block = executionInstructionsBlock()
    expect(block).toMatch(/proven.*absent|already proved/i)
    expect(block).toMatch(/do not repeat|stop repeating/i)
    expect(block).toContain('UI_CONTROL_ABSENT')
  })
})

describe('executionInstructionsBlock — active execution control', () => {
  it('binds checkpoint and safe-stop acknowledgement instructions to the frozen attempt', () => {
    const block = executionInstructionsBlock({
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce' },
      attempt: { run_id: 'run-1', unit_id: 'S-1', kind: 'scenario', generation: 2 },
    })
    expect(block).toContain('record-checkpoint')
    expect(block).toContain('before each browser interaction')
    expect(block).toContain('generation 2')
    expect(block).toContain('stop_safe')
    expect(block).toContain('ack-control')
    expect(block).toContain('heartbeat may omit evidence')
  })
})
