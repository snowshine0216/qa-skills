// The formal reader against the real producers (SPEC-formal-records): records built by qa-test-plan's own
// builders from real TLC outputs, the real runs.jsonl fixture and the real D6 summaries all read with no
// problem, and every fixture this suite uses passes the producers' validators. Guards schema drift.
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseTlcOut } from '../../../../../qa-test-plan/scripts/lib/formal/parseTlcOut.mjs'
import { parseReport } from '../../../../../qa-test-plan/scripts/lib/formal/parseReport.mjs'
import { buildTlcRun, tlcRunPointer, validateTlcRun, validateTlcRunPointer } from '../../../../../qa-test-plan/scripts/lib/formal/tlcRunRecord.mjs'
import { validatePbtRun } from '../../../../../qa-test-plan/scripts/lib/formal/pbtRecord.mjs'
import { validateCoverage } from '../../../../../qa-test-plan/scripts/lib/formal/coverageRecord.mjs'
import { coverageFacts, pbtFacts, pointerFacts, tlcRunFacts } from '../../../lib/readers/formal/records.mjs'
import { FIXTURES } from './fixtureRoot.mjs'

const QTP = resolve(FIXTURES, '..', '..', '..', '..', '..', 'qa-test-plan', 'scripts', 'test')
const tlcFixture = (name) => join(QTP, 'formal', 'fixtures', 'tlc', name)
const OUT = join(FIXTURES, 'out')
const json = (rel) => JSON.parse(readFileSync(join(OUT, rel), 'utf8'))
const built = (name, extra = {}) => buildTlcRun({
  surface: 'report-editor', module: 'Feature', cfg: 'Feature.cfg', purpose: 'check', featureDir: 'output/qa-test-plan/BCIN-6386-formal',
  startedAtMs: Date.parse('2026-11-24T10:00:00Z'), endedAtMs: Date.parse('2026-11-24T10:01:00Z'), exit: 12,
  tlcOut: parseTlcOut(readFileSync(join(tlcFixture(name), 'tlc.out'), 'utf8')), report: parseReport(readFileSync(join(tlcFixture(name), 'report.md'), 'utf8')), ...extra,
})

describe('records built by the producers read with no problem', () => {
  it.each(['b3', 'able-to-fail', 'c1', 'c1-holds', 'base'])('run.json from the real %s output', (name) => {
    const record = built(name)
    expect(validateTlcRun(record)).toEqual([])
    const read = tlcRunFacts(JSON.parse(JSON.stringify(record)))
    expect(read.problems).toBeUndefined()
    expect(read.facts).toMatchObject({ folder: 'BCIN-6386-formal', statesGenerated: record.statesGenerated, rulesBroken: record.rulesBroken, reach: record.reach, deadlock: record.deadlock })
  })

  it('the real with-model runs.jsonl pointers', () => {
    const lines = readFileSync(join(QTP, 'contract', 'fixtures', 'with-model', 'formal', 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    // Captured before featureRulesBroken existed: read as null, so the scorecard falls back to the base cfg.
    expect(lines.map((l) => pointerFacts(l).facts)).toEqual([
      { run: 'output/qa-test-plan/models/DerivedElementsOnBase/20261124T080805Z-DerivedElementsOnBase/run.json', module: 'DerivedElementsOnBase', purpose: 'check', endedAt: '2026-11-24T08:08:11.030Z', exit: 1, rulesBroken: ['INV_NOLOSS', 'INV_ASK'], featureRulesBroken: null },
      { run: 'output/qa-test-plan/models/DerivedElementsOnBase/20261124T080811Z-DerivedElementsOnBase/run.json', module: 'DerivedElementsOnBase', purpose: 'able-to-fail', endedAt: '2026-11-24T08:08:16.962Z', exit: 1, rulesBroken: ['INV_DE_MODAL_IN_AUTHORING', 'INV_NOLOSS', 'INV_ASK'], featureRulesBroken: null },
    ])
  })

  it('featureRulesBroken from the producer reaches the scorecard in run.json and in the pointer', () => {
    const record = built('able-to-fail', { purpose: 'able-to-fail', baseRules: ['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME'] })
    expect(validateTlcRun(record)).toEqual([])
    expect(tlcRunFacts(JSON.parse(JSON.stringify(record))).facts.featureRulesBroken).toEqual([{ name: 'INV_DE_MODAL_IN_AUTHORING', steps: 1 }])
    const pointer = tlcRunPointer(record, null)
    expect(validateTlcRunPointer(pointer)).toEqual([])
    expect(pointerFacts(JSON.parse(JSON.stringify(pointer))).facts.featureRulesBroken).toEqual(['INV_DE_MODAL_IN_AUTHORING'])
  })
})

describe('every fixture of this suite passes the producers validators', () => {
  const pbtDirs = readdirSync(join(OUT, 'qa-formal', 'pbt'))
  const modelRuns = ['BCIN6386Formal/20261124T103100Z-BCIN6386Formal', 'BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf', 'BCIN6386Formal/20261124T105300Z-BCIN6386Formal', 'ReportWorkingInstance/20261124T061024Z-ReportWorkingInstance']

  it.each(pbtDirs)('summary.json %s', (dir) => {
    const record = json(`qa-formal/pbt/${dir}/summary.json`)
    expect(validatePbtRun(record)).toEqual([])
    expect(pbtFacts(record, dir).problems).toBeUndefined()
  })

  it.each(modelRuns)('run.json %s', (key) => {
    expect(validateTlcRun(json(`qa-test-plan/models/${key}/run.json`))).toEqual([])
  })

  it('coverage.json and the runs.jsonl pointers', () => {
    const coverage = json('qa-test-plan/BCIN-6386-formal/formal/coverage.json')
    expect(validateCoverage(coverage)).toEqual([])
    expect(coverageFacts(coverage, 'BCIN-6386-formal').problems).toBeUndefined()
    readFileSync(join(OUT, 'qa-test-plan', 'BCIN-6386-formal', 'formal', 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
      .forEach((p) => expect(validateTlcRunPointer(p)).toEqual([]))
  })
})
