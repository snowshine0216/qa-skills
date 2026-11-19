import { describe, expect, it } from 'vitest'
import { HAND_AGENT, HAND_MANIFEST_FILE, actionList, approvedSteps, buildHandManifest, handPaths, handResumeCommand, handTask } from '../../lib/hand/manifest.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { approval } from '../handoff/fixtures.mjs'
import { PASSWORD, qaItem } from './fixtures.mjs'

const RUN_DIR = '/data/output/automation-review/synth/2026-11-18'
const groupOf = (item) => selectHandChecks({ current: [item], earlier: [], maxCases: 6 }).selected[0]
const group = () => groupOf(qaItem({ tcId: 'TC1001_01' }))

describe('approvedSteps / actionList', () => {
  it('a hand-action approval on the case approves every step that needs permission', () => {
    const g = group()
    expect(approvedSteps(g.packet, [], g.caseId)).toEqual([])
    expect(approvedSteps(g.packet, [approval(g.caseId, 'diagnose')], g.caseId)).toEqual([])
    expect(approvedSteps(g.packet, [approval('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC9', 'hand-action')], g.caseId)).toEqual([])
    expect(approvedSteps(g.packet, [approval(g.caseId, 'hand-action')], g.caseId)).toEqual([3])
  })

  it('numbers the spec actions and marks each allowed, approved or stop', () => {
    const g = group()
    expect(actionList(g.kase, g.packet, [])).toEqual([
      { step: 1, action: 'loginPage.login(***)', permission: 'allowed' },
      { step: 2, action: "libraryPage.openDossier('Sales')", permission: 'allowed' },
      { step: 3, action: "toolbar.clickButton('Save')", permission: 'stop' },
    ])
    expect(actionList(g.kase, g.packet, [3])[2].permission).toBe('approved')
  })

  it('is null when the action list is unresolved', () => {
    const item = qaItem()
    const kase = { ...item.kase, actions: { unresolved: 'spec not found' } }
    expect(actionList(kase, { ...item.packet, allowedActions: [], needsPermission: [] }, [])).toBeNull()
  })
})

describe('handTask', () => {
  const task = (approved = []) => handTask({ group: group(), runDir: RUN_DIR, repeats: 3, when: '2026-11-19', approved })

  it('names the case, the exact URL, the account and the secrets file, never the password', () => {
    const t = task()
    expect(t).toContain('automation-review-hand')
    expect(t).toContain('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_01')
    expect(t).toContain('Open: https://lib.test/MicroStrategyLibrary/app/0123456789ABCDEF0123456789ABCDEF/FEDCBA9876543210FEDCBA9876543210')
    expect(t).toContain('Account: qa_user')
    expect(t).toContain(`${RUN_DIR}/${handPaths(group().slug).secrets}`)
    expect(t).not.toContain(PASSWORD)
    expect(t).not.toContain('{{login}}')
  })

  it('lists the steps, the Expect line, repeats with screenshot paths, the output file and the date', () => {
    const t = task()
    expect(t).toContain('1. Open the grid')
    expect(t).toContain('Expect: total 42')
    expect(t).toContain('Repeat the whole sequence 3 times')
    for (const n of [1, 2, 3]) expect(t).toContain(`${RUN_DIR}/hand/${group().slug}/attempt-${n}.png`)
    expect(t).toContain(`Output: write the result JSON to ${RUN_DIR}/hand/${group().slug}.json`)
    expect(t).toContain('when: 2026-11-19')
    expect(t).toContain('Write only the output file and the screenshots')
  })

  it('marks the step needing permission as a stop unless approved, and lists the approved steps', () => {
    expect(task()).toContain("3. toolbar.clickButton('Save') — NEEDS PERMISSION, not approved: stop before it")
    expect(task()).toContain('Approved hand-action steps: none')
    expect(task([3])).toContain("3. toolbar.clickButton('Save') — needs permission, APPROVED")
    expect(task([3])).toContain('Approved hand-action steps: 3')
  })

  it('names the siblings that inherit the verdict', () => {
    const g = selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC1001_02' })], earlier: [], maxCases: 6 }).selected[0]
    expect(handTask({ group: g, runDir: RUN_DIR, repeats: 3, when: '2026-11-19', approved: [] })).toContain('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_02')
  })
})

describe('buildHandManifest', () => {
  const manifest = () => buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [group()], repeats: 3, when: '2026-11-19', approvals: [] })

  it('one automation-review-hand request per selected check, dispatched sequentially', () => {
    const m = manifest()
    expect(HAND_MANIFEST_FILE).toBe('hand/manifest.json')
    expect(m).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'HandManifest', stage: 'hand', runId: 'synth:2026-11-18', sequential: true, resume: handResumeCommand(RUN_DIR) })
    expect(m.dispatch).toMatch(/one at a time/)
    expect(m.requests).toHaveLength(1)
    const [r] = m.requests
    expect(r.dispatch.agentName).toBe(HAND_AGENT)
    expect(r.dispatch.args).toMatchObject({ label: `hand:${group().slug}`, output_file: `${RUN_DIR}/hand/${group().slug}.json` })
    expect(r).toMatchObject({ caseId: group().caseId, slug: group().slug, output: `hand/${group().slug}.json`, secrets: `hand/secrets/${group().slug}.json`, siblings: [] })
    expect(r.audit).toEqual({ allowedActions: ['loginPage.login(***)', "libraryPage.openDossier('Sales')"], needsPermission: [{ step: 3, action: "toolbar.clickButton('Save')" }], approvedSteps: [] })
  })

  it('holds no password anywhere', () => {
    expect(JSON.stringify(manifest())).not.toContain(PASSWORD)
  })

  it('the resume command is hand-resume on the run folder', () => {
    expect(handResumeCommand(RUN_DIR)).toBe(`bash skills/automation-review/scripts/run.sh hand-resume --run ${RUN_DIR}`)
  })
})
