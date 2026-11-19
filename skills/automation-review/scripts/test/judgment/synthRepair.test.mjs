import { describe, it, expect } from 'vitest'
import { SYNTH_INPUT_FILE, SYNTH_OUTPUT_FILE } from '../../lib/judgment/synth.mjs'
import { SYNTH_PREVIOUS_FILE, SYNTH_REPAIR_MANIFEST_FILE, buildSynthRepairManifest } from '../../lib/judgment/synthRepair.mjs'

const RUN_DIR = '/data/output/automation-review/afternoon/2026-11-18-17'
const ERRORS = ['headline: 205 characters, max 200', 'patternNotes[1].letter: must be "B"']

describe('synth repair paths', () => {
  it('the manifest and the kept previous output live under judgment/repair/', () => {
    expect(SYNTH_REPAIR_MANIFEST_FILE).toBe('judgment/repair/synth-manifest.json')
    expect(SYNTH_PREVIOUS_FILE).toBe('judgment/repair/_synth.previous.json')
  })
})

describe('buildSynthRepairManifest', () => {
  const manifest = buildSynthRepairManifest({ runId: 'afternoon:2026-11-18-17', runDir: RUN_DIR, errors: ERRORS, previous: SYNTH_PREVIOUS_FILE })
  const [request] = manifest.requests

  it('is one synth request writing the same output file, with the resume command', () => {
    expect(manifest).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'SynthRepairManifest', stage: 'synth-repair', runId: 'afternoon:2026-11-18-17', runDir: RUN_DIR })
    expect(manifest.resume).toContain(RUN_DIR)
    expect(manifest.requests).toHaveLength(1)
    expect(request.dispatch.agentName).toBe('automation-review-synth')
    expect(request).toMatchObject({ input: SYNTH_INPUT_FILE, output: SYNTH_OUTPUT_FILE, previous: SYNTH_PREVIOUS_FILE, errors: ERRORS })
    expect(request.dispatch.args).toMatchObject({ label: 'synth-repair', output_file: `${RUN_DIR}/${SYNTH_OUTPUT_FILE}` })
  })

  it('the task names the input, the previous output, every error and the output file', () => {
    const task = request.dispatch.args.task
    expect(task).toContain(`Input: ${RUN_DIR}/${SYNTH_INPUT_FILE}`)
    expect(task).toContain(`Previous output: ${RUN_DIR}/${SYNTH_PREVIOUS_FILE}`)
    expect(task).toContain('- headline: 205 characters, max 200')
    expect(task).toContain('- patternNotes[1].letter: must be "B"')
    expect(task).toContain(`Output: write the corrected result JSON to ${RUN_DIR}/${SYNTH_OUTPUT_FILE}`)
    expect(task).toMatch(/one repair round/)
  })

  it('a missing first output → no previous path, the task says so', () => {
    const missing = buildSynthRepairManifest({ runId: 'r', runDir: RUN_DIR, errors: ['output: missing (judgment/out/_synth.json)'], previous: null })
    expect(missing.requests[0].previous).toBeNull()
    expect(missing.requests[0].dispatch.args.task).toContain('Previous output: none (the output file was missing)')
  })

  it('caps a very long error list and says how many were left out', () => {
    const errors = Array.from({ length: 45 }, (_, i) => `patternNotes[${i}].text: must be a non-empty string`)
    const task = buildSynthRepairManifest({ runId: 'r', runDir: RUN_DIR, errors, previous: SYNTH_PREVIOUS_FILE }).requests[0].dispatch.args.task
    expect(task).toContain('- patternNotes[39].text')
    expect(task).not.toContain('- patternNotes[40].text')
    expect(task).toContain('(+5 more errors)')
  })

  it('is frozen', () => {
    expect(Object.isFrozen(manifest)).toBe(true)
  })
})
