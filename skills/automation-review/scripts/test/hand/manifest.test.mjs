import { describe, expect, it } from 'vitest'
import { HAND_AGENT, HAND_MANIFEST_FILE, actionList, approvedSteps, buildHandManifest, handPaths, handResumeLine, handTask } from '../../lib/hand/manifest.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { approval } from '../handoff/fixtures.mjs'
import { prose } from '../handoff/fixtures.mjs'
import { PASSWORD, PATTERNS, qaItem } from './fixtures.mjs'

const RUN_DIR = '/data/output/automation-review/synth/2026-11-18'
const groupOf = (item) => selectHandChecks({ current: [item], earlier: [], maxCases: 6 }).selected[0]
const group = () => groupOf(qaItem({ tcId: 'TC1001_01' }))
const WHEN = '2026-11-19'

describe('approvedSteps / actionList', () => {
  it('a hand-action approval on the case approves every step that needs permission', () => {
    const g = group()
    expect(approvedSteps(g.packet, [], g, WHEN)).toEqual([])
    expect(approvedSteps(g.packet, [approval(g.caseId, 'diagnose')], g, WHEN)).toEqual([])
    expect(approvedSteps(g.packet, [approval('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC9', 'hand-action')], g, WHEN)).toEqual([])
    expect(approvedSteps(g.packet, [approval(g.caseId, 'hand-action')], g, WHEN)).toEqual([3])
  })

  it('an approval on an earlier call of the same TC (caseKey) counts within the 30-day open-call window (same profile only)', () => {
    const g = group()
    const earlier = (date) => approval(`synth:${date}:wdio-jenkins:Cluster_WDIO:TC1001_01`, 'hand-action')
    expect(approvedSteps(g.packet, [earlier('2026-11-10')], g, WHEN)).toEqual([3])
    expect(approvedSteps(g.packet, [earlier('2026-10-20')], g, WHEN)).toEqual([3])
    expect(approvedSteps(g.packet, [earlier('2026-10-19')], g, WHEN)).toEqual([])
    expect(approvedSteps(g.packet, [approval('other:2026-11-10:wdio-jenkins:Cluster_WDIO:TC1001_01', 'hand-action')], g, WHEN)).toEqual([])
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
  const task = (approved = []) => handTask({ group: group(), runDir: RUN_DIR, repeats: 3, when: '2026-11-19', approved, covered: approved.length > 0, patterns: PATTERNS })

  it('names the case, the exact URL, the account and the secrets file, never the password', () => {
    const t = task()
    expect(t).toContain('automation-review-hand')
    expect(t).toContain('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_01')
    expect(t).toContain('Open: https://lib.test/MicroStrategyLibrary/app/0123456789ABCDEF0123456789ABCDEF/FEDCBA9876543210FEDCBA9876543210')
    expect(t).toContain('Account: qa_user')
    expect(t).toContain(`bash skills/automation-review/scripts/hand-login.sh ${RUN_DIR}/${handPaths(group().slug).secrets} <ref of the password field>`)
    expect(t).toContain('never Read the secrets file')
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
    expect(handTask({ group: g, runDir: RUN_DIR, repeats: 3, when: '2026-11-19', approved: [], covered: false, patterns: PATTERNS })).toContain('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_02')
  })
})

describe('handTask: prose steps are classified with the pack patterns', () => {
  const proseGroup = () => groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps: ['Open x as {{login}}', '1. Open the grid', '2. Click Share and send it to bob', '3. Expect total 42'] }) }))
  const lines = (covered, patterns = PATTERNS) => handTask({ group: proseGroup(), runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered, patterns }).split('\n')

  it('a step matching a pattern is a stop unless a hand-action approval covers the case; the others stay as written', () => {
    expect(lines(false)).toContain('1. Open the grid')
    expect(lines(false)).toContain('2. Click Share and send it to bob — NEEDS PERMISSION, not approved: stop before it with BLOCKED (owner stop)')
    expect(lines(false)).toContain('3. Expect total 42')
    expect(lines(true)).toContain('2. Click Share and send it to bob — needs permission, APPROVED')
  })

  it('without pack patterns every step needs permission (fail closed)', () => {
    expect(lines(false, [])).toContain('1. Open the grid — NEEDS PERMISSION, not approved: stop before it with BLOCKED (owner stop)')
  })

  it('an Expect step is never a permission stop (owner decision A); a non-Expect step naming the same word still is', () => {
    const steps = ['Open x as {{login}}', '1. Share the dashboard', '2. Expect the Share dialog opens', 'Expect the Share dialog lists bob', '3.Expected: shared']
    const t = handTask({ group: groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps }) })), runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered: false, patterns: PATTERNS }).split('\n')
    expect(t).toContain('1. Share the dashboard — NEEDS PERMISSION, not approved: stop before it with BLOCKED (owner stop)')
    expect(t).toContain('2. Expect the Share dialog opens')
    expect(t).toContain('Expect the Share dialog lists bob')
    expect(t).toContain('3.Expected: shared')
    expect(handTask({ group: groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps }) })), runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered: false, patterns: [] }).split('\n')).toContain('2. Expect the Share dialog opens')
  })

  it('says the steps describe the check and only the listed actions are performed', () => {
    expect(lines(false).join('\n')).toMatch(/Steps \(they describe the check: perform only the Actions below/)
  })
})

describe('handTask: unresolved inputs warn and go ahead (owner decision B)', () => {
  const urlTask = () => handTask({ group: groupOf(qaItem({ tcId: 'TC1001_01', openUrl: false })), runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered: false, patterns: PATTERNS })

  it('names the best known start instead of a broken URL', () => {
    const lines = urlTask().split('\n')
    expect(lines).toContain('Open: start at the Library home https://lib.test/MicroStrategyLibrary/')
    expect(urlTask()).not.toMatch(/^Open: UNRESOLVED/m)
  })

  it('carries an explicit UNRESOLVED block: follow the Actions to reach it, else INCONCLUSIVE (unresolved <field>), not BLOCKED', () => {
    expect(urlTask().split('\n')).toContain('UNRESOLVED openUrl — need reportConstants.thresholdReport GUID. Follow the spec\'s Actions in order (they open, locate or create the object the way the script does) to reach it; if you cannot reach it, the verdict is INCONCLUSIVE (unresolved openUrl), not BLOCKED.')
  })

  it('names an unresolved step the same way and keeps the exact URL when it is resolved', () => {
    const g = groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps: ['Open x as {{login}}', '1. Open UNRESOLVED — need sourceReport GUID', '2. Expect total 42'] }) }))
    const t = handTask({ group: g, runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered: false, patterns: PATTERNS })
    expect(t).toContain('Open: https://lib.test/MicroStrategyLibrary/app/')
    expect(t).toContain('UNRESOLVED step 1 — need sourceReport GUID. Follow the spec\'s Actions in order')
    expect(t).toContain('the verdict is INCONCLUSIVE (unresolved step 1), not BLOCKED.')
  })

  it('a resolved check has no UNRESOLVED block', () => {
    expect(handTask({ group: group(), runDir: RUN_DIR, repeats: 3, when: WHEN, approved: [], covered: false, patterns: PATTERNS })).not.toContain('UNRESOLVED')
  })

  it('the permission rules are unchanged: the Save action still stops without an approval', () => {
    expect(urlTask()).toContain("3. toolbar.clickButton('Save') — NEEDS PERMISSION, not approved: stop before it")
  })
})

describe('buildHandManifest', () => {
  const manifest = () => buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [group()], repeats: 3, when: '2026-11-19', approvals: [], patterns: PATTERNS })

  it('one automation-review-hand request per selected check, dispatched sequentially', () => {
    const m = manifest()
    expect(HAND_MANIFEST_FILE).toBe('hand/manifest.json')
    expect(m).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'HandManifest', stage: 'hand', runId: 'synth:2026-11-18', sequential: true, resume: handResumeLine(RUN_DIR) })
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
    expect(handResumeLine(RUN_DIR)).toBe(`bash skills/automation-review/scripts/run.sh hand-resume --run ${RUN_DIR}`)
  })
})
