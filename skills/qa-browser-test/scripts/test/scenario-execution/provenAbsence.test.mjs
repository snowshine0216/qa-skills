import { describe, expect, it } from 'vitest'
import {
  PAUSE_ABSENCE_KEY,
  KEEP_ONLY_ABSENCE_KEY,
  classifyProvenAbsence,
  provenKeepOnlyAbsenceProof,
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

const keepOnlyContext = {
  surface: 'Library-Report',
  mode: 'consumption',
  object_id_or_name: 'RPT_NormalObjectPrompt',
  permissions_or_account: 'ai-admin-2',
  build_identity: '11.6.1000.00549',
}

const keepOnlyProof = {
  key: KEEP_ONLY_ABSENCE_KEY,
  error_code: 'UI_CONTROL_ABSENT',
  proving_unit: 'scenario-11',
  evidence: { result_path: 'scenarios/scenario-11/result.json', screenshot: null },
  recorded_at: '2026-09-10T12:00:00.000Z',
  context: keepOnlyContext,
}

const keepOnlyRegistry = { schema_version: 1, absences: [keepOnlyProof] }

const keepOnlyScenario = (patch = {}) => ({
  id: 'scenario-12',
  title: 'Keep Only and Exclude in consumption',
  testable: true,
  v3: { ...keepOnlyContext, fixture: keepOnlyContext.object_id_or_name },
  setup_steps: [
    { action: 'Login to Library' },
    { action: 'Navigate to the report in consumption mode' },
  ],
  checks: [
    { check_id: 'keep-only', action: 'Right-click a cell and apply Keep Only' },
    { check_id: 'exclude', expected: 'Exclude is absent from the xtab menu' },
  ],
  ...patch,
})

describe('classifyProvenAbsence — context-bound Keep Only/Exclude', () => {
  it('mixed-projects a matching consumption object: drops Keep Only/Exclude, keeps sort/filter, cites UI_CONTROL_ABSENT', () => {
    const input = keepOnlyScenario({
      checks: [
        { check_id: 'keep-only', action: 'Right-click a cell and apply Keep Only' },
        { check_id: 'exclude', expected: 'Exclude is absent from the xtab menu' },
        { check_id: 'sort', action: 'Sort Cost Ascending' },
        { check_id: 'filter-data', action: 'Open Filter Data and apply a view filter' },
      ],
    })
    const classified = classifyProvenAbsence(input, keepOnlyRegistry)

    expect(classified.kind).toBe('mixed')
    expect(classified.citation).toEqual(keepOnlyProof)
    expect(classified.citation.error_code).toBe('UI_CONTROL_ABSENT')
    expect(classified.droppedChecks.map((entry) => entry.check_id)).toEqual(['keep-only', 'exclude'])
    expect(classified.scenario.checks).toEqual([
      { check_id: 'sort', action: 'Sort Cost Ascending' },
      { check_id: 'filter-data', action: 'Open Filter Data and apply a view filter' },
    ])
  })

  it('skip-spawns when removing Keep Only/Exclude leaves only setup-only work', () => {
    const classified = classifyProvenAbsence(keepOnlyScenario(), keepOnlyRegistry)
    expect(classified).toMatchObject({
      kind: 'skip',
      scenario: { id: 'scenario-12', checks: [] },
      citation: keepOnlyProof,
    })
    expect(classified.droppedChecks.map((entry) => entry.check_id)).toEqual(['keep-only', 'exclude'])
  })

  it('does not drop a Filter Data step as a Keep Only substitute', () => {
    const input = keepOnlyScenario({
      steps: [
        { action: 'Open Filter Data and apply a view filter' },
        { action: 'Apply Keep Only on the selected cell' },
      ],
      setup_steps: [],
      checks: [],
    })
    const classified = classifyProvenAbsence(input, keepOnlyRegistry)

    expect(classified.kind).toBe('mixed')
    expect(classified.scenario.steps).toEqual([
      { action: 'Open Filter Data and apply a view filter' },
    ])
    expect(classified.droppedChecks).toHaveLength(1)
  })

  it('leaves the unit unchanged when the same key is bound to a different object', () => {
    const input = keepOnlyScenario({
      v3: { ...keepOnlyContext, fixture: 'RPT_FlatGrid', object_id_or_name: 'RPT_FlatGrid' },
    })
    expect(classifyProvenAbsence(input, keepOnlyRegistry)).toEqual({
      kind: 'unchanged', scenario: input, droppedChecks: [], citation: null,
    })
  })

  it('leaves the unit unchanged when mode is /edit', () => {
    const viaV3 = keepOnlyScenario({
      v3: { ...keepOnlyContext, mode: 'edit' },
    })
    const viaRoute = keepOnlyScenario({
      v3: { ...keepOnlyContext, mode: undefined },
      steps: [{ action: 'Open /Library/app/edit/ABC and inspect Keep Only' }],
    })

    expect(classifyProvenAbsence(viaV3, keepOnlyRegistry).kind).toBe('unchanged')
    expect(classifyProvenAbsence(viaRoute, keepOnlyRegistry).kind).toBe('unchanged')
  })

  it('invalidates the proof when permissions or build identity change', () => {
    const otherAccount = keepOnlyScenario({
      v3: { ...keepOnlyContext, permissions_or_account: 'ai-admin-5' },
    })
    const otherBuild = keepOnlyScenario({
      v3: { ...keepOnlyContext, build_identity: '11.6.0900.01170' },
    })

    expect(classifyProvenAbsence(otherAccount, keepOnlyRegistry).kind).toBe('unchanged')
    expect(classifyProvenAbsence(otherBuild, keepOnlyRegistry).kind).toBe('unchanged')
  })

  it('does not treat a Keep Only proof as a whole-surface skip for unrelated Library-Report work', () => {
    const input = keepOnlyScenario({
      title: 'Sort the consumption report',
      checks: [{ check_id: 'sort', action: 'Sort Cost Ascending' }],
    })
    expect(classifyProvenAbsence(input, keepOnlyRegistry).kind).toBe('unchanged')
  })

  it('stamps a context-bound Keep Only proof from a failed UI_CONTROL_ABSENT result', () => {
    const scenario = keepOnlyScenario()
    const result = {
      status: 'fail',
      errors: [{ code: 'UI_CONTROL_ABSENT', screenshot: 'scenarios/scenario-12/screenshots/menu.png' }],
    }

    expect(provenKeepOnlyAbsenceProof(scenario, result)).toEqual({
      key: KEEP_ONLY_ABSENCE_KEY,
      error_code: 'UI_CONTROL_ABSENT',
      proving_unit: 'scenario-12',
      evidence: {
        result_path: 'scenarios/scenario-12/result.json',
        screenshot: 'scenarios/scenario-12/screenshots/menu.png',
      },
      context: keepOnlyContext,
    })
  })

  it('leaves a different v1/v2 Keep Only unit unchanged when the proof has no object identity', () => {
    const unitA = {
      id: 'scenario-a',
      title: 'Keep Only on the first report',
      testable: true,
      setup_steps: [{ action: 'Login to Library' }],
      checks: [{ check_id: 'keep-only', action: 'Right-click a cell and apply Keep Only' }],
    }
    const unitB = {
      id: 'scenario-b',
      title: 'Keep Only on a different report',
      testable: true,
      setup_steps: [{ action: 'Login to Library' }],
      checks: [{ check_id: 'exclude', expected: 'Exclude is absent from the xtab menu' }],
    }
    const proof = provenKeepOnlyAbsenceProof(unitA, {
      status: 'fail',
      errors: [{ code: 'UI_CONTROL_ABSENT' }],
    })

    expect(classifyProvenAbsence(unitB, { schema_version: 1, absences: [proof] })).toEqual({
      kind: 'unchanged', scenario: unitB, droppedChecks: [], citation: null,
    })
  })
})
