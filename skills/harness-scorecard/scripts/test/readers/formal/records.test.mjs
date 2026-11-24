// The formal record readers (SPEC-formal-records §1, §3, §5): pure, unknown stays null, a record that
// breaks its schema returns problems instead of facts (the caller quarantines it).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { coverageFacts, folderOfFeatureDir, pbtFacts, tlcRunFacts } from '../../../lib/readers/formal/records.mjs'
import { FIXTURES } from './fixtureRoot.mjs'

const json = (rel) => JSON.parse(readFileSync(join(FIXTURES, 'out', rel), 'utf8'))
const CHECK = 'qa-test-plan/models/BCIN6386Formal/20261124T105300Z-BCIN6386Formal/run.json'
const ATF = 'qa-test-plan/models/BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf/run.json'
const BASE = 'qa-test-plan/models/ReportWorkingInstance/20261124T061024Z-ReportWorkingInstance/run.json'

describe('folderOfFeatureDir', () => {
  it('takes the folder after output/qa-test-plan/, else the last segment; null stays null', () => {
    expect(folderOfFeatureDir('output/qa-test-plan/BCIN-6386-formal')).toBe('BCIN-6386-formal')
    expect(folderOfFeatureDir('output/qa-test-plan/BCIN-6386-formal/')).toBe('BCIN-6386-formal')
    expect(folderOfFeatureDir('BCIN-6386-formal')).toBe('BCIN-6386-formal')
    // A qa-test-plan segment that does not follow output/ is not the plan root (the skill's own fixtures).
    expect(folderOfFeatureDir('skills/qa-test-plan/scripts/test/contract/fixtures/with-model')).toBe('with-model')
    expect(folderOfFeatureDir('output/qa-test-plan/X/sub/qa-test-plan/Y')).toBe('X')
    expect(folderOfFeatureDir(null)).toBe(null)
    expect(folderOfFeatureDir('')).toBe(null)
  })
})

describe('tlcRunFacts (formal-tlc-run/v1)', () => {
  it('a check run: counts, rules, reach and the plan folder', () => {
    expect(tlcRunFacts(json(CHECK)).facts).toEqual({
      kind: 'tlc-run', surface: 'report-editor', module: 'BCIN6386Formal', cfg: 'BCIN6386Formal.cfg', purpose: 'check', folder: 'BCIN-6386-formal',
      startedAt: '2026-11-24T10:53:00.000Z', endedAt: '2026-11-24T10:54:47.000Z', wallMs: 107000, exit: 12,
      statesGenerated: 1284310, distinctStates: 214772, depth: 31,
      rulesHeld: ['INV_RemoveFromReportGone', 'INV_UndoRestores', 'INV_NoXWithoutPrivilege', 'INV_GridMatchesReport'],
      rulesBroken: [{ name: 'INV_XRemovesOnlyFromGrid', steps: 7 }],
      reach: [{ name: 'REACH_ReportModeX', steps: 5 }, { name: 'REACH_SettingChangedMidEdit', steps: 9 }], deadlock: false,
      countsReason: null, rulesNotChecked: [], featureRulesBroken: [{ name: 'INV_XRemovesOnlyFromGrid', steps: 7 }],
    })
  })

  it('featureRulesBroken: read as written; an older record without it gives null; a bad one is a problem', () => {
    expect(tlcRunFacts(json(BASE)).facts.featureRulesBroken).toEqual([])
    const { featureRulesBroken, ...older } = json(CHECK)
    expect(featureRulesBroken).toBeDefined()
    expect(tlcRunFacts(older).facts.featureRulesBroken).toBeNull()
    expect(tlcRunFacts({ ...json(CHECK), featureRulesBroken: ['INV_X'] }).problems).toEqual(['featureRulesBroken: not [{ name, steps }] or null'])
  })

  it('an able-to-fail run and a base run (no plan folder)', () => {
    expect(tlcRunFacts(json(ATF)).facts).toMatchObject({ purpose: 'able-to-fail', folder: 'BCIN-6386-formal', rulesBroken: [{ name: 'INV_RemoveFromReportGone', steps: 4 }, { name: 'INV_XRemovesOnlyFromGrid', steps: 7 }] })
    expect(tlcRunFacts(json(BASE)).facts).toMatchObject({ purpose: 'base', folder: null, module: 'ReportWorkingInstance' })
  })

  it('a truncated run (counts null) keeps null, never 0, with the reason the producer gave', () => {
    const facts = tlcRunFacts({ ...json(CHECK), statesGenerated: null, distinctStates: null, depth: null, wallMs: null, countsReason: 'tlc.out has no final state count' }).facts
    expect(facts).toMatchObject({ statesGenerated: null, distinctStates: null, depth: null, wallMs: null, countsReason: 'tlc.out has no final state count' })
  })

  it('a wrong schema, an unknown purpose or a negative count gives problems and no facts', () => {
    expect(tlcRunFacts({ ...json(CHECK), schema: 'formal-tlc-run/v2' })).toEqual({ problems: ['schema: expected formal-tlc-run/v1'] })
    expect(tlcRunFacts({ ...json(CHECK), purpose: 'smoke' }).problems).toEqual(['purpose: not check, able-to-fail or base'])
    expect(tlcRunFacts({ ...json(CHECK), distinctStates: -1 }).problems).toEqual(['distinctStates: not a count or null'])
    expect(tlcRunFacts({ ...json(CHECK), rulesBroken: [{ steps: 3 }] }).problems).toEqual(['rulesBroken: not [{ name, steps }]'])
    expect(tlcRunFacts(null).problems).toEqual(['record: not an object'])
  })
})

describe('coverageFacts (formal-coverage/v1)', () => {
  it('arrows, covered, not tested, unmapped and the number of cases used', () => {
    expect(coverageFacts(json('qa-test-plan/BCIN-6386-formal/formal/coverage.json'), 'BCIN-6386-formal').facts).toEqual({
      kind: 'coverage', folder: 'BCIN-6386-formal', at: '2026-11-24T11:02:41.000Z', wallMs: 18400, graphStates: 214772,
      arrows: 46, covered: 38, notTested: 6, unmapped: 2, casesUsed: 22, exit: 0,
    })
  })

  it('more covered than arrows is a broken record', () => {
    const bad = { ...json('qa-test-plan/BCIN-6386-formal/formal/coverage.json'), covered: 50 }
    expect(coverageFacts(bad, 'X').problems).toEqual(['covered: more than arrows'])
  })
})

describe('pbtFacts re-scrubs stop and target (second line of defence, qa-test-plan scrubText)', () => {
  it('a secret that reached a summary does not reach a row', () => {
    const record = { ...json('qa-formal/pbt/20261124T011813Z-RPT_BOMBADIL_M2_20261124/summary.json'),
      stop: 'login failed {"password":"hunter2"} at https://u:p@host.example/x?token=abc123 in /Users/bob/run',
      target: 'RPT X-MSTR-AuthToken: tok999' }
    const facts = pbtFacts(record, 'r').facts
    for (const secret of ['hunter2', 'u:p@', 'abc123', '/Users/bob', 'tok999']) {
      expect(facts.stop + facts.target).not.toContain(secret)
    }
    expect(facts.stop).toContain('login failed')
  })
})

describe('pbtFacts (formal-pbt-run/v1)', () => {
  it('the real D6 M2 summary: a lead with its replay verdict and the run verdict', () => {
    expect(pbtFacts(json('qa-formal/pbt/20261124T011813Z-RPT_BOMBADIL_M2_20261124/summary.json'), '20261124T011813Z-RPT_BOMBADIL_M2_20261124').facts).toEqual({
      kind: 'pbt-run', run: '20261124T011813Z-RPT_BOMBADIL_M2_20261124', surface: 'report-editor', target: 'RPT_BOMBADIL_M2_20261124', featureKey: null,
      startedAt: '2026-11-24T01:18:13.131Z', endedAt: '2026-11-24T01:26:38.387Z', wallMs: 505256, stop: 'driver stalled',
      clicks: 3207, inputs: 15,
      violations: [
        { property: 'noConsoleErrors', userVisible: false, onsets: 13, triage: 'untriaged' },
        { property: 'noUnhandledPromiseRejections', userVisible: false, onsets: 9, triage: 'untriaged' },
        { property: 'INV_ERR_noServerErrorDialog', userVisible: true, onsets: 7, triage: 'lead' },
        { property: 'noUncaughtExceptions', userVisible: false, onsets: 4, triage: 'untriaged' },
      ],
      replay: { attempts: 3, reproduced: 0 }, verdict: 'lead',
    })
  })

  it('the real M1b summary: no violation, a run-level verdict; a summary with no verdict reads null', () => {
    expect(pbtFacts(json('qa-formal/pbt/20261124T014958Z-RPT_BOMBADIL_M1_20261124/summary.json'), 'm1b').facts).toMatchObject({ clicks: 6, inputs: 0, violations: [], verdict: 'tool' })
    const { verdict: _v, ...noVerdict } = json('qa-formal/pbt/20261124T014958Z-RPT_BOMBADIL_M1_20261124/summary.json')
    expect(pbtFacts(noVerdict, 'x').facts.verdict).toBe(null)
  })

  it('a triage outside the five verdicts or a bad replay is a broken record', () => {
    const m2 = json('qa-formal/pbt/20261124T011813Z-RPT_BOMBADIL_M2_20261124/summary.json')
    expect(pbtFacts({ ...m2, violations: [{ ...m2.violations[0], triage: 'bug' }] }, 'x').problems).toEqual(['violations: triage not real, noise, tool, lead or untriaged'])
    expect(pbtFacts({ ...m2, replay: { attempts: 3, reproduced: 4 } }, 'x').problems).toEqual(['replay: not { attempts, reproduced } or null'])
    expect(pbtFacts({ ...m2, verdict: 'bug' }, 'x').problems).toEqual(['verdict: not real, noise, tool, lead or untriaged'])
    expect(pbtFacts({ ...m2, violations: [{ ...m2.violations[0], onsets: [1, 2] }] }, 'x').problems).toEqual(['violations: not [{ property, userVisible, onsets, triage }]'])
  })
})
