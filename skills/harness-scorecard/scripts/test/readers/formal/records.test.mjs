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
  it('takes the folder after qa-test-plan, else the last segment; null stays null', () => {
    expect(folderOfFeatureDir('output/qa-test-plan/BCIN-6386-formal')).toBe('BCIN-6386-formal')
    expect(folderOfFeatureDir('qa-test-plan/BCIN-6386-formal/')).toBe('BCIN-6386-formal')
    expect(folderOfFeatureDir('BCIN-6386-formal')).toBe('BCIN-6386-formal')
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
    })
  })

  it('an able-to-fail run and a base run (no plan folder)', () => {
    expect(tlcRunFacts(json(ATF)).facts).toMatchObject({ purpose: 'able-to-fail', folder: 'BCIN-6386-formal', rulesBroken: [{ name: 'INV_RemoveFromReportGone', steps: 4 }, { name: 'INV_XRemovesOnlyFromGrid', steps: 7 }] })
    expect(tlcRunFacts(json(BASE)).facts).toMatchObject({ purpose: 'base', folder: null, module: 'ReportWorkingInstance' })
  })

  it('a truncated run (counts null) keeps null, never 0', () => {
    const facts = tlcRunFacts({ ...json(CHECK), statesGenerated: null, distinctStates: null, depth: null, wallMs: null }).facts
    expect(facts).toMatchObject({ statesGenerated: null, distinctStates: null, depth: null, wallMs: null })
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

describe('pbtFacts (formal-pbt-run/v1)', () => {
  it('a D6 lead run with its replay verdict', () => {
    expect(pbtFacts(json('qa-formal/pbt/20261124T011000Z-m2/summary.json'), '20261124T011000Z-m2').facts).toEqual({
      kind: 'pbt-run', run: '20261124T011000Z-m2', surface: 'report-editor', target: 'RPT_BOMBADIL_M2_20261124', featureKey: null,
      startedAt: '2026-11-24T01:10:00.000Z', endedAt: '2026-11-24T01:18:30.000Z', wallMs: 510000, stop: 'driver stalled',
      clicks: 3207, inputs: 15,
      violations: [
        { property: 'noErrorDialog', userVisible: true, onsets: 6, at: null, triage: 'lead' },
        { property: 'noUncaughtExceptions', userVisible: false, onsets: 4, at: null, triage: 'noise' },
      ],
      replay: { attempts: 3, reproduced: 0 },
    })
  })

  it('onsets given as action indices are kept as marker positions', () => {
    const facts = pbtFacts(json('qa-formal/pbt/20261124T130000Z-bcin6386-copy/summary.json'), 'p').facts
    expect(facts.featureKey).toBe('BCIN-6386')
    expect(facts.violations[0]).toEqual({ property: 'INV_RemoveFromReportGone', userVisible: true, onsets: 2, at: [412, 1388], triage: 'real' })
  })

  it('a triage outside the five verdicts or a bad replay is a broken record', () => {
    const m2 = json('qa-formal/pbt/20261124T011000Z-m2/summary.json')
    expect(pbtFacts({ ...m2, violations: [{ ...m2.violations[0], triage: 'bug' }] }, 'x').problems).toEqual(['violations: triage not real, noise, tool, lead or untriaged'])
    expect(pbtFacts({ ...m2, replay: { attempts: 3, reproduced: 4 } }, 'x').problems).toEqual(['replay: not { attempts, reproduced } or null'])
  })
})
