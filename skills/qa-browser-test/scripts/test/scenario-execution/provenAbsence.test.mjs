import { describe, expect, it } from 'vitest'
import {
  PAUSE_ABSENCE_KEY,
  classifyProvenAbsence,
} from '../../lib/scenario-execution/provenAbsence.mjs'

const proof = {
  key: PAUSE_ABSENCE_KEY,
  error_code: 'UI_CONTROL_ABSENT',
  proving_unit: 'scenario-02',
  evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
  recorded_at: '2026-08-27T01:00:00.000Z',
}
const registry = { schema_version: 1, absences: [proof] }

const scenario = (patch = {}) => ({
  id: 'scenario-03',
  title: 'Pause controls in consumption mode',
  testable: true,
  setup_steps: [
    { action: 'Login to Library' },
    { action: 'Navigate to the dossier in consumption mode' },
  ],
  checks: [
    { check_id: 'pause-menu', action: 'Open More and inspect Pause' },
    { check_id: 'resume-icon', expected: 'single-icon-library-resume is absent' },
  ],
  ...patch,
})

describe('classifyProvenAbsence — consumption Pause stamp', () => {
  it('leaves the unit unchanged until the run registry contains the Pause proof', () => {
    const input = scenario()
    expect(classifyProvenAbsence(input, { schema_version: 1, absences: [] })).toEqual({
      kind: 'unchanged', scenario: input, droppedChecks: [], citation: null,
    })
  })

  it('matches Pause-family tokens across title, operation, steps, setup_steps, and checks', () => {
    const variants = [
      { title: 'Resume a subscription', setup_steps: [], checks: [] },
      { title: 'Consumption controls', operation: 'pause', setup_steps: [], checks: [] },
      { title: 'Consumption controls', steps: [{ action: 'Use single-icon-library-pause' }], setup_steps: [], checks: [] },
      { title: 'Consumption controls', setup_steps: [{ action: 'Inspect Resume' }], checks: [] },
      { title: 'Consumption controls', setup_steps: [], checks: [{ check_id: 'pause', expected: 'Pause is absent' }] },
    ]

    for (const patch of variants) {
      expect(classifyProvenAbsence(scenario(patch), registry).kind, JSON.stringify(patch)).not.toBe('unchanged')
    }
  })

  it('never applies the consumption proof to an editor /edit unit', () => {
    const input = scenario({
      steps: [{ action: 'Open /Library/app/edit/ABC and inspect Pause' }],
      setup_steps: [], checks: [],
    })
    expect(classifyProvenAbsence(input, registry).kind).toBe('unchanged')
  })

  it('preserves the legacy root /edit route exclusion', () => {
    const input = scenario({
      steps: [{ action: 'Open /edit/ABC and inspect Pause' }],
      setup_steps: [], checks: [],
    })
    expect(classifyProvenAbsence(input, registry).kind).toBe('unchanged')
  })

  it('never applies the consumption proof to a full editor URL', () => {
    const input = scenario({
      steps: [{ action: 'Open https://host/Library/app/edit/ABC and inspect Pause' }],
      setup_steps: [], checks: [],
    })

    expect(classifyProvenAbsence(input, registry)).toEqual({
      kind: 'unchanged', scenario: input, droppedChecks: [], citation: null,
    })
  })

  it('drops Last Updated hide/show only when the unit also contains a Pause widget token', () => {
    const withWidget = scenario({ checks: [
      { check_id: 'pause', expected: 'Pause is absent' },
      { check_id: 'updated', expected: 'Last Updated is hidden' },
    ] })
    const withoutWidget = scenario({
      title: 'Consumption metadata',
      checks: [{ check_id: 'updated', expected: 'Show Last Updated' }],
    })

    expect(classifyProvenAbsence(withWidget, registry).droppedChecks.map((entry) => entry.check_id))
      .toEqual(['pause', 'updated'])
    expect(classifyProvenAbsence(withoutWidget, registry).kind).toBe('unchanged')
  })

  it('skip-spawns when removing Pause work leaves setup-only open/login/navigate/screenshot actions', () => {
    const classified = classifyProvenAbsence(scenario(), registry)
    expect(classified).toMatchObject({
      kind: 'skip',
      scenario: { id: 'scenario-03', checks: [] },
      citation: proof,
    })
    expect(classified.droppedChecks.map((entry) => entry.check_id)).toEqual(['pause-menu', 'resume-icon'])
  })

  it('keeps a mixed unit runnable while dropping only Pause-family work', () => {
    const input = scenario({
      steps: [
        { action: 'Open the consumption dossier' },
        { action: 'Pause the refresh' },
        { action: 'Export the dossier to PDF' },
      ],
      setup_steps: [],
      checks: [],
    })
    const classified = classifyProvenAbsence(input, registry)

    expect(classified.kind).toBe('mixed')
    expect(classified.scenario.steps).toEqual([
      { action: 'Open the consumption dossier' },
      { action: 'Export the dossier to PDF' },
    ])
    expect(classified.droppedChecks).toHaveLength(1)
  })

  it('does not mistake an open-prefixed product action for setup-only navigation', () => {
    const classified = classifyProvenAbsence(scenario({
      steps: [
        { action: 'Inspect Pause in the More menu' },
        { action: 'Open Export and download the dossier as PDF' },
      ],
      setup_steps: [], checks: [],
    }), registry)

    expect(classified.kind).toBe('mixed')
    expect(classified.scenario.steps).toEqual([{ action: 'Open Export and download the dossier as PDF' }])
  })

  it('projects immutably', () => {
    const input = scenario()
    const before = structuredClone(input)
    const classified = classifyProvenAbsence(input, registry)

    expect(input).toEqual(before)
    expect(classified.scenario).not.toBe(input)
    expect(classified.scenario.setup_steps).not.toBe(input.setup_steps)
    expect(classified.scenario.checks).not.toBe(input.checks)
  })
})
