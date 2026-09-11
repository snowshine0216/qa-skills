import { describe, it, expect } from 'vitest'
import {
  CAPTURE_FAILURE_MARKER,
  captureFindingCommand,
  captureFindingContract,
  serializeFindingRecipe,
} from '../../lib/browser-session/captureFindingCommand.mjs'

const RUN_DIR = '/tmp/output/qbt/runs/r1/strategy-test/BCIN-1'
const FINDING = '/tmp/scratch/finding.json'

describe('captureFindingCommand.captureFindingCommand', () => {
  it('quotes the run dir and passes the finding file through --from-file --json', () => {
    const out = captureFindingCommand({ runDir: RUN_DIR, findingPath: FINDING })
    expect(out).toContain(`bin/strategy-test-run capture-finding "${RUN_DIR}"`)
    expect(out).toContain(`--from-file ${FINDING}`)
    expect(out).toContain('--json')
  })

  // The whole point of the pass. A pipe reports the LAST command's status, so a piped
  // capture reads as success no matter what the capture did.
  it('never pipes the capture — it redirects, so the status stays the capture\'s own', () => {
    const out = captureFindingCommand({ runDir: RUN_DIR, findingPath: FINDING })
    expect(out).toContain('> "$capture_output" 2>&1')
    expect(out).not.toMatch(/capture-finding[^\n]*\|/)
  })

  // Same rule as `test -f` after a screenshot: assert the EFFECT, because this repo has a
  // measured family of commands that fail and still exit 0.
  it('asserts the stored flag rather than the exit code, and shouts on failure', () => {
    const out = captureFindingCommand({ runDir: RUN_DIR, findingPath: FINDING })
    expect(out).toContain(`grep -q '"stored":true' "$capture_output"`)
    expect(out).toContain(CAPTURE_FAILURE_MARKER)
    // The failing output must be shown, not just the marker — the error_code is the
    // whole diagnosis and swallowing it costs the next reader the same probe.
    expect(out).toContain('cat "$capture_output"')
  })

  it('preserves the rejected payload beside the failure transcript without retrying', () => {
    const out = captureFindingCommand({ runDir: RUN_DIR, findingPath: FINDING })
    const failureBranch = out.slice(out.indexOf('||'))

    expect(failureBranch).toContain(`cp ${FINDING} "$capture_rejected"`)
    expect(failureBranch).toContain('cat "$capture_output"')
    expect(out.match(/capture-finding/g)).toHaveLength(1)
  })

  it('allocates an append-only deterministic identity for every capture attempt', () => {
    const out = captureFindingCommand({ runDir: RUN_DIR, findingPath: FINDING })

    expect(out).toContain(`${FINDING}.capture-sequence`)
    expect(out).toContain(`capture_output=${FINDING}.capture-\${capture_sequence}.out`)
    expect(out).toContain(`capture_rejected=${FINDING}.capture-\${capture_sequence}.rejected`)
    expect(out).not.toContain(`> ${FINDING}.out`)
    expect(out).not.toContain(`cp ${FINDING} ${FINDING}.rejected`)
  })

  it('requires both a run dir and a finding path', () => {
    expect(() => captureFindingCommand({ findingPath: FINDING })).toThrow(/runDir/)
    expect(() => captureFindingCommand({ runDir: '', findingPath: FINDING })).toThrow(/runDir/)
    expect(() => captureFindingCommand({ runDir: RUN_DIR })).toThrow(/findingPath/)
    expect(() => captureFindingCommand({ runDir: RUN_DIR, findingPath: '' })).toThrow(/findingPath/)
  })

  it('is deterministic', () => {
    const args = { runDir: RUN_DIR, findingPath: FINDING }
    expect(captureFindingCommand(args)).toBe(captureFindingCommand(args))
  })
})

describe('captureFindingCommand.serializeFindingRecipe', () => {
  it('serializes a JS finding object with JSON.stringify rather than concatenating quoted strings', () => {
    const out = serializeFindingRecipe({
      findingPath: FINDING,
      unitId: 'scenario-16',
      generation: 1,
    })

    expect(out).toContain('JSON.stringify')
    expect(out).toContain(`writeFileSync(${JSON.stringify(FINDING)}`)
    expect(out).toContain('"unit_id": "scenario-16"')
    expect(out).toContain('"finding_id": "scenario-16:local:1:1"')
    expect(out).not.toMatch(/cat > .*<<['"]JSON['"]/)
    expect(out).not.toMatch(/strategy-test-run begin/)
    expect(out.match(/capture-finding/g)).toBeNull()
  })

  it('requires a finding path', () => {
    expect(() => serializeFindingRecipe({})).toThrow(/findingPath/)
    expect(() => serializeFindingRecipe({ findingPath: '' })).toThrow(/findingPath/)
  })
})

describe('captureFindingCommand.captureFindingContract', () => {
  it('forbids a unit from beginning the run itself, and says who does', () => {
    const out = captureFindingContract()
    expect(out).toMatch(/do NOT run `strategy-test-run begin`/i)
    expect(out).toMatch(/Stage 1/)
  })

  it('forbids retrying, since a broken binding does not heal on a second call', () => {
    expect(captureFindingContract()).toMatch(/do not retry/i)
  })

  // A unit that stays quiet is exactly the failure this pass exists to remove: it
  // reports success while having recorded nothing.
  it('requires the failure AND the lost finding text to reach observations[]', () => {
    const out = captureFindingContract()
    expect(out).toContain(CAPTURE_FAILURE_MARKER)
    expect(out).toContain('observations[]')
  })

  it('distinguishes rejected capture evidence from the durable findings store', () => {
    const out = captureFindingContract()

    expect(out).toContain('finding.json.capture-<sequence>.rejected/.out')
    expect(out).toMatch(/did not enter the durable findings store/i)
    expect(out).toContain('observations[]')
  })

  it('names the orchestrator-side repair rather than leaving the unit to invent one', () => {
    expect(captureFindingContract()).toMatch(/rebind/)
  })

  it('is deterministic', () => {
    expect(captureFindingContract()).toBe(captureFindingContract())
  })
})
