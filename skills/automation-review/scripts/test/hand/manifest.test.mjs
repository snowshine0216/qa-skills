import { describe, expect, it } from 'vitest'
import { HAND_AGENT, HAND_MANIFEST_FILE, actionList, approvedSteps, buildHandManifest, handPaths, handResumeLine, handTask } from '../../lib/hand/manifest.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { approval } from '../handoff/fixtures.mjs'
import { prose } from '../handoff/fixtures.mjs'
import { PASSWORD, copySetupItem, qaItem, setupItem } from './fixtures.mjs'

const RUN_DIR = '/data/output/automation-review/synth/2026-11-18'
const groupOf = (item) => selectHandChecks({ current: [item], earlier: [] }).selected[0]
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

  it('numbers the spec actions; every one is allowed (scripted), the data-changing ones flagged as information (owner decision C)', () => {
    const g = group()
    expect(actionList(g.kase, g.packet)).toEqual([
      { step: 1, action: 'loginPage.login(***)', changesData: false },
      { step: 2, action: "libraryPage.openDossier('Sales')", changesData: false },
      { step: 3, action: "toolbar.clickButton('Save')", changesData: true },
    ])
  })

  it('is null when the action list is unresolved', () => {
    const item = qaItem()
    const kase = { ...item.kase, actions: { unresolved: 'spec not found' } }
    expect(actionList(kase, { ...item.packet, allowedActions: [], needsPermission: [] })).toBeNull()
  })

  it('an unresolved action list stops as the tool gap INCONCLUSIVE (unresolved actions), never BLOCKED (SPEC-hand-check F1)', () => {
    const item = qaItem({ tcId: 'TC1001_01' })
    const g = groupOf({ ...item, kase: { ...item.kase, actions: { unresolved: 'spec not found' } } })
    const t = handTask({ group: g, runDir: RUN_DIR, maxAttempts: 3, when: WHEN })
    expect(t).toContain('If a step needs more, stop with INCONCLUSIVE (unresolved actions) naming it.')
    expect(t).not.toContain('BLOCKED (owner stop)')
  })
})

describe('handTask', () => {
  const task = () => handTask({ group: group(), runDir: RUN_DIR, maxAttempts: 3, when: '2026-11-19' })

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

  it('asks for one attempt under the default limit', () => {
    const t = handTask({ group: group(), runDir: RUN_DIR, maxAttempts: 1, when: WHEN })
    expect(t).toContain('Run the whole sequence once, in a fresh browser session')
    expect(t).not.toContain('attempt-2.png')
  })

  it('lists the steps, the Expect line, attempts with screenshot paths, the output file and the date', () => {
    const t = task()
    expect(t).toContain('1. Open the grid')
    expect(t).toContain('Expect: total 42')
    expect(t).toContain('Run the whole sequence in a fresh browser session, up to 3 attempts')
    expect(t).toContain('Stop at the first attempt that reproduces the failure')
    for (const n of [1, 2, 3]) expect(t).toContain(`${RUN_DIR}/hand/${group().slug}/attempt-${n}.png`)
    expect(t).toContain(`Output: write the result JSON to ${RUN_DIR}/hand/${group().slug}.json`)
    expect(t).toContain('when: 2026-11-19')
    expect(t).toContain('Write only the output file, the screenshots, the step logs and REPRO.md')
  })

  it('names the evidence on disk: a step log per attempt and REPRO.md (SPEC-hand-check F1)', () => {
    const lines = task().split('\n')
    const dir = `${RUN_DIR}/hand/${group().slug}`
    for (const n of [1, 2, 3]) expect(lines).toContain(`  attempt ${n}: screenshot ${dir}/attempt-${n}.png, step log ${dir}/attempt-${n}.json`)
    expect(lines).toContain(`REPRO.md: write the steps as you performed them to ${dir}/REPRO.md (Jira STR shape: Open … as the user, numbered steps, Expect …, Actual …, the screenshot names; no password).`)
  })

  it('states the verdict rule: conclusive, INCONCLUSIVE only from the closed list, never BLOCKED', () => {
    expect(task().split('\n')).toContain('Verdict: PASS, FAIL PRODUCT or FAIL SCRIPT. INCONCLUSIVE only for host unreachable (probe in attempt-1.json), login rejected (screenshot), setup failed: <status> (setup.log.json) or unresolved <field>; never BLOCKED.')
  })

  it('lists every scripted action as allowed, a save action included, with no stop marker (owner decision C)', () => {
    const lines = task().split('\n')
    expect(lines).toContain('1. loginPage.login(***) — allowed (scripted)')
    expect(lines).toContain("2. libraryPage.openDossier('Sales') — allowed (scripted)")
    expect(lines).toContain("3. toolbar.clickButton('Save') — allowed (scripted; changes data)")
    expect(task()).not.toMatch(/NEEDS PERMISSION|owner stop|APPROVED|Approved hand-action steps/)
  })

  it('says to follow the script: every listed action may be performed, never one outside the list', () => {
    expect(task()).toContain('Actions from the spec, in the script\'s order (follow the script: each one is allowed, including ones that save, create, share or delete, because the script does them; never perform an action that is not in this list; log each one you perform in actionsPerformed with this exact action text):')
  })

  it('names the siblings that inherit the verdict', () => {
    const g = selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC1001_02' })], earlier: [] }).selected[0]
    expect(handTask({ group: g, runDir: RUN_DIR, maxAttempts: 3, when: '2026-11-19' })).toContain('synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_02')
  })
})

describe('handTask: prose steps are context only (owner decision C)', () => {
  const proseTask = (steps) => handTask({ group: groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps }) })), runDir: RUN_DIR, maxAttempts: 3, when: WHEN })

  it('passes every prose step through as written, a "Share the dashboard" step included: no stop marker', () => {
    const lines = proseTask(['Open x as {{login}}', '1. Share the dashboard', '2. Click Share and send it to bob', '3. Expect total 42']).split('\n')
    expect(lines).toContain('1. Share the dashboard')
    expect(lines).toContain('2. Click Share and send it to bob')
    expect(lines).toContain('3. Expect total 42')
    expect(proseTask(['Open x as {{login}}', '1. Share the dashboard'])).not.toMatch(/NEEDS PERMISSION|owner stop/)
  })

  it('says the steps are context and only Actions-list items may be performed; a step never authorizes an off-list action', () => {
    expect(proseTask(['Open x as {{login}}', '1. Share the dashboard']).split('\n')).toContain(
      'Steps (context only: perform only the Actions below, in the script\'s order, plus opening the URL or the Library home, logging in through hand-login.sh, reading the page and screenshots; a step never authorizes an action that is not in the Actions list):',
    )
  })
})

describe('handTask: unresolved inputs warn and go ahead (owner decision B)', () => {
  const urlTask = () => handTask({ group: groupOf(qaItem({ tcId: 'TC1001_01', openUrl: false })), runDir: RUN_DIR, maxAttempts: 3, when: WHEN })

  it('names the best known start instead of a broken URL', () => {
    const lines = urlTask().split('\n')
    expect(lines).toContain('Open: start at the Library home https://lib.test/MicroStrategyLibrary/')
    expect(urlTask()).not.toMatch(/^Open: UNRESOLVED/m)
  })

  it('carries an explicit UNRESOLVED block: follow the Actions to reach it, else INCONCLUSIVE (unresolved <field>), not BLOCKED', () => {
    expect(urlTask().split('\n')).toContain('UNRESOLVED openUrl — need reportConstants.thresholdReport GUID. Follow the spec\'s Actions in order (they open, locate or create the object the way the script does; creating it is allowed, no approval needed) to reach it; if you cannot reach it, the verdict is INCONCLUSIVE (unresolved openUrl), not BLOCKED.')
  })

  it('names an unresolved step the same way and keeps the exact URL when it is resolved', () => {
    const g = groupOf(qaItem({ tcId: 'TC1001_01', p: prose({ steps: ['Open x as {{login}}', '1. Open UNRESOLVED — need sourceReport GUID', '2. Expect total 42'] }) }))
    const t = handTask({ group: g, runDir: RUN_DIR, maxAttempts: 3, when: WHEN })
    expect(t).toContain('Open: https://lib.test/MicroStrategyLibrary/app/')
    expect(t).toContain('UNRESOLVED step 1 — need sourceReport GUID. Follow the spec\'s Actions in order')
    expect(t).toContain('the verdict is INCONCLUSIVE (unresolved step 1), not BLOCKED.')
  })

  it('a resolved check has no UNRESOLVED block', () => {
    expect(handTask({ group: group(), runDir: RUN_DIR, maxAttempts: 3, when: WHEN })).not.toContain('UNRESOLVED')
  })

  it('the scripted Save action is allowed without an approval (owner decision C)', () => {
    expect(urlTask().split('\n')).toContain("3. toolbar.clickButton('Save') — allowed (scripted; changes data)")
  })
})

describe('buildHandManifest', () => {
  const manifest = (approvals = []) => buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [group()], maxAttempts: 3, when: '2026-11-19', approvals })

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

  // Clarified (2026-11-22): batches, not a cap. The manifest names its batch; without one it names none.
  it('names its batch position when given one', () => {
    const batch = { index: 2, of: 3 }
    expect(buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [group()], maxAttempts: 3, when: WHEN, approvals: [], batch }).batch).toEqual(batch)
    expect(manifest()).not.toHaveProperty('batch')
  })

  it('a hand-action approval is still recorded in the audit, and the task is the same with or without it', () => {
    const approved = manifest([approval(group().caseId, 'hand-action')])
    expect(approved.requests[0].audit.approvedSteps).toEqual([3])
    expect(approved.requests[0].dispatch.args.task).toBe(manifest().requests[0].dispatch.args.task)
  })

  it('holds no password anywhere', () => {
    expect(JSON.stringify(manifest())).not.toContain(PASSWORD)
  })

  it('the resume command is hand-resume on the run folder', () => {
    expect(handResumeLine(RUN_DIR)).toBe(`bash skills/automation-review/scripts/run.sh hand-resume --run ${RUN_DIR}`)
  })
})

describe('handTask / manifest: the script\'s REST setup (SPEC-hand-check F1 shape (b))', () => {
  const g = () => groupOf(setupItem({ tcId: 'TC76714' }))
  const task = () => handTask({ group: g(), runDir: RUN_DIR, maxAttempts: 3, when: WHEN })
  const paths = () => handPaths(g().slug)

  it('handPaths names the setup file in the case folder', () => {
    expect(paths().setup).toBe(`hand/${g().slug}/setup.json`)
  })

  it('the open line runs hand-setup.sh and opens the openUrl it prints; no UNRESOLVED block', () => {
    const lines = task().split('\n')
    expect(lines).toContain(`Setup: bash skills/automation-review/scripts/hand-setup.sh ${RUN_DIR}/${paths().secrets} ${RUN_DIR}/${paths().setup}; open the openUrl it prints.`)
    expect(task()).not.toContain('UNRESOLVED')
    expect(task()).not.toContain('start at the Library home')
  })

  it('each attempt runs its own setup and, when the script deletes the object, its cleanup', () => {
    const lines = task().split('\n')
    expect(lines).toContain('Each attempt runs its own setup first (a fresh object, as the script does per run).')
    expect(lines).toContain(`Cleanup: after each attempt, bash skills/automation-review/scripts/hand-setup.sh ${RUN_DIR}/${paths().secrets} ${RUN_DIR}/${paths().setup} --cleanup (a cleanup failure is a note, not a verdict change).`)
  })

  it('the request names the setup file', () => {
    const m = buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [g()], maxAttempts: 3, when: WHEN, approvals: [] })
    expect(m.requests[0].setup).toBe(paths().setup)
    expect(buildHandManifest({ runId: 'synth:2026-11-18', runDir: RUN_DIR, groups: [group()], maxAttempts: 3, when: WHEN, approvals: [] }).requests[0].setup).toBeUndefined()
  })

  // Coordinator decision (2026-11-21): a judge step marker the setup step meets is no UNRESOLVED block;
  // the task says the id is in the openUrl hand-setup prints.
  it('a step marker naming the created custom app id: no UNRESOLVED block, the task says where the id comes from', () => {
    const steps = ['Open x as {{login}}', '1. Create the custom app; UNRESOLVED — need customAppIdLibraryHomeDisableFavorite GUID', '2. Expect total 42']
    const grp = groupOf(setupItem({ tcId: 'TC78888', p: prose({ steps }) }))
    expect(grp.warnings).toEqual([])
    const t = handTask({ group: grp, runDir: RUN_DIR, maxAttempts: 3, when: WHEN })
    expect(t).not.toContain('UNRESOLVED step 1')
    expect(t.split('\n')).toContain('Step 1 names the custom app the setup creates (need customAppIdLibraryHomeDisableFavorite GUID): its id is the one in the openUrl hand-setup prints (…/app/config/‹id›); it is not missing.')
  })

  it('a lone custom app has no objects or already-created wording', () => {
    expect(task()).not.toContain('objects')
    expect(task()).not.toContain('already created')
  })
})

// Clarified 2026-11-22: runtime REST copies. hand-setup prints { id, openUrl, objects }; the task explains the
// objects block, says the copies and apps are already made, and names met markers as the copy or the app.
describe('handTask: REST copies made by hand-setup', () => {
  const STEPS = ['Open x as {{login}}', '1. Edit the copy; UNRESOLVED — need copyB.id', '2. Edit from the app; UNRESOLVED — need reportModeAppId GUID', '3. Expect total 42']
  const grp = () => groupOf(copySetupItem({ tcId: 'BCIN-6386_32', p: prose({ steps: STEPS }) }))
  const lines = () => handTask({ group: grp(), runDir: RUN_DIR, maxAttempts: 3, when: WHEN }).split('\n')
  const p = () => handPaths(grp().slug)

  it('explains the objects block with the script variables the setup makes', () => {
    expect(lines()).toContain('hand-setup prints one JSON line { id, openUrl, objects }: objects maps each script variable the setup made to { id, name? }: reportModeAppId (the custom app), copyA, copyB (REST copies). Where a later step or Action uses one of these variables (copyB.id, copyB.name, reportModeAppId), use that id or name exactly.')
  })

  it('says they are already created and must not be re-created; cleanup runs hand-setup --cleanup', () => {
    expect(lines()).toContain('hand-setup has already created them: the Actions that make them (copyOf(...), createCustomApp(...)) are done; do not perform those Actions again and do not re-create these objects in the UI or any other way.')
    expect(lines()).toContain(`Cleanup: after each attempt, bash skills/automation-review/scripts/hand-setup.sh ${RUN_DIR}/${p().secrets} ${RUN_DIR}/${p().setup} --cleanup (a cleanup failure is a note, not a verdict change).`)
  })

  it('names a met marker as the REST copy or the custom app, by its variable', () => {
    expect(grp().warnings).toEqual([])
    expect(lines()).toContain('Step 1 names the REST copy copyB the setup makes (need copyB.id): its id and name are objects.copyB.id and objects.copyB.name in what hand-setup prints; it is not missing.')
    expect(lines()).toContain('Step 2 names the custom app reportModeAppId the setup creates (need reportModeAppId GUID): its id is objects.reportModeAppId.id in what hand-setup prints; it is not missing.')
  })
})
