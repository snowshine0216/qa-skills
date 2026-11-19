// Evidence for one automation-review row (SPEC-scorecard-areview §5, T22): the public form of its
// case file (toPublic, never the raw file: cases/ is not a served path) and its card in report.html.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { areviewBundle, areviewRefs, readAreviewCase } from '../../lib/ui/areviewEvidence.mjs'
import { evidenceTarget, hasEvidence } from '../../lib/ui/evidenceBundle.mjs'
import { unitSummary } from '../../lib/ui/tcRows.mjs'
import { loadCases } from '../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'

const exampleCase = () => loadCases()[0].kase // its password is { value: 'dummy-pass', secret: true }

const RUN = 'automation-review/afternoon/2026-11-18-17'
const CASE_FILE = 'afternoon_2026-11-18-17_wdio-jenkins_ReportEditor_TC1.json'
const areviewRow = (patch = {}, facts = {}) => ({
  id: 'pipeline-tc:areview:afternoon:2026-11-18:ReportEditor:TC1', lane: 'pipeline-tc', date: '2026-11-18', project: null, view: 'wdio-jenkins', job: 'ReportEditor', model: null,
  facts: {
    origin: 'areview', tc: 'TC1', caseId: 'afternoon:2026-11-18-17:wdio-jenkins:ReportEditor:TC1', runId: 'afternoon:2026-11-18-17', card: 'c3',
    triage: 'possible-prod', hand: 'product', handBy: 'hand-check', decidedBy: 'llm', rule: null, fieldsComplete: false, unresolvedFields: ['account.user'],
    clearance: null, ...facts,
  },
  source: { kind: 'areview-case', ref: `output/${RUN}/cases/${CASE_FILE}#c3`, hash: 'sha256:x', readAt: '2026-11-19T00:00:00Z' },
  ...patch,
})

describe('which rows open an automation-review bundle', () => {
  it('an areview pipeline row has evidence; a Grok pipeline row still has none', () => {
    expect(hasEvidence(areviewRow())).toBe(true)
    expect(hasEvidence({ ...areviewRow(), facts: { tc: 'TC1', triage: 'script' } })).toBe(false)
    expect(evidenceTarget([areviewRow()], areviewRow().id)).toMatchObject({ ok: true })
  })
  it('a unit behind an areview rate carries its row id as the Evidence button target', () => {
    expect(unitSummary({ rowId: areviewRow().id, hit: true, corrected: false, row: areviewRow() }).evidenceId).toBe(areviewRow().id)
  })
})

describe('areviewRefs (pure)', () => {
  it('splits source.ref into the case file, the card and the run report, relative to output/', () => {
    expect(areviewRefs(areviewRow())).toEqual({ caseRef: `${RUN}/cases/${CASE_FILE}`, card: 'c3', report: `${RUN}/report.html` })
  })
  it('refuses a ref that is not a run case file with a card: traversal, dot folders, no card, another root', () => {
    ;[`output/${RUN}/../x/cases/a.json#c1`, `output/automation-review/.p/r/cases/a.json#c1`, `output/${RUN}/cases/a.json`,
      `output/${RUN}/cases/a.json#x1`, `output/qa-test-run/a/b/cases/a.json#c1`, `output/${RUN}/hand/a.json#c1`, `${RUN}/cases/a.json#c1`, null]
      .forEach((ref) => expect(areviewRefs(areviewRow({ source: { kind: 'areview-case', ref } }))).toBeNull())
  })
})

describe('areviewBundle (pure)', () => {
  const kase = { kase: { caseId: 'x', account: { password: { redacted: true } } }, unresolved: ['account.user'] }
  it('carries the row facts, the report card link and the public case', () => {
    const bundle = areviewBundle(areviewRow(), kase)
    expect(bundle).toMatchObject({
      id: areviewRow().id, kind: 'areview',
      header: { tc: 'TC1', job: 'ReportEditor', runId: 'afternoon:2026-11-18-17', card: 'c3', date: '2026-11-18', triage: 'possible-prod', hand: 'product', decidedBy: 'llm', fieldsComplete: false, unresolvedFields: ['account.user'] },
      report: { path: `${RUN}/report.html`, anchor: 'c3' },
      case: { ref: `${RUN}/cases/${CASE_FILE}`, value: kase.kase, problem: null },
    })
  })
  it('a case that could not be read says why and carries no value', () => {
    expect(areviewBundle(areviewRow(), { problem: { reason: 'INVALID_CASE', detail: 'account.password: must be marked secret: true' } }).case)
      .toEqual({ ref: `${RUN}/cases/${CASE_FILE}`, value: null, problem: { reason: 'INVALID_CASE', detail: 'account.password: must be marked secret: true' } })
  })
  it('a row whose ref cannot be split has no report and no case', () => {
    const bundle = areviewBundle(areviewRow({ source: { kind: 'areview-case', ref: 'bad' } }), null)
    expect(bundle).toMatchObject({ report: null, case: null })
  })
})

describe('readAreviewCase (I/O, real temp output folder)', () => {
  let tmp, outputDir
  const cases = () => join(outputDir, ...RUN.split('/'), 'cases')
  // The example case keeps its own caseId (the validator ties it to its run and key); the row names it.
  const row = (patch = {}) => areviewRow(patch, { caseId: exampleCase().caseId })
  const caseOf = () => exampleCase()
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-areview-case-'))
    outputDir = join(tmp, 'output')
    mkdirSync(cases(), { recursive: true })
    writeFileSync(join(cases(), CASE_FILE), JSON.stringify(caseOf()))
    writeFileSync(join(tmp, 'outside.json'), JSON.stringify(caseOf()))
    writeFileSync(join(cases(), 'unmarked.json'), JSON.stringify({ ...caseOf(), account: { ...exampleCase().account, password: { value: 'hunter2', source: 'spec' } } }))
    symlinkSync(join(tmp, 'outside.json'), join(cases(), 'link.json'))
    mkdirSync(join(outputDir, 'automation-review', 'evil', 'r1'), { recursive: true })
    symlinkSync(join(tmp), join(outputDir, 'automation-review', 'evil', 'r1', 'cases'))
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  it('returns only the public form: secret fields are { redacted: true }, the raw value never leaves', () => {
    const read = readAreviewCase({ outputDir, row: row() })
    expect(read.kase.caseId).toBe(exampleCase().caseId)
    expect(JSON.stringify(read)).not.toContain('"secret":true')
    expect(JSON.stringify(read)).not.toContain('dummy-pass')
    expect(read.kase.account.password).toEqual({ redacted: true })
  })

  it('a password not marked secret is refused with the validator\'s error, and nothing of the case is returned', () => {
    const read = readAreviewCase({ outputDir, row: row({ source: { kind: 'areview-case', ref: `output/${RUN}/cases/unmarked.json#c3` } }) })
    expect(read).toEqual({ problem: { reason: 'INVALID_CASE', detail: expect.stringContaining('account.password') } })
    expect(JSON.stringify(read)).not.toContain('hunter2')
  })

  it('refuses a symlinked case file or a symlinked cases folder that leaves the automation-review root', () => {
    expect(readAreviewCase({ outputDir, row: row({ source: { kind: 'areview-case', ref: `output/${RUN}/cases/link.json#c3` } }) }).problem.reason).toBe('CANDIDATE_NOT_REGULAR')
    expect(readAreviewCase({ outputDir, row: row({ source: { kind: 'areview-case', ref: 'output/automation-review/evil/r1/cases/outside.json#c3' } }) }).problem.reason).toBe('OUTSIDE_ROOT')
  })

  it('a missing case file or an unusable ref is a problem, never a throw', () => {
    expect(readAreviewCase({ outputDir, row: row({ source: { kind: 'areview-case', ref: `output/${RUN}/cases/nope.json#c3` } }) })).toEqual({ problem: { reason: 'CASE_FILE_MISSING', detail: null } })
    expect(readAreviewCase({ outputDir, row: row({ source: { kind: 'areview-case', ref: 'bad' } }) })).toBeNull()
  })
})
