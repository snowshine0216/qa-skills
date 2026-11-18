import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateCase } from '../../../../../../lib/qa-review/index.mjs'
import { spectreEvidenceFor, withSpectreEvidence } from '../../../lib/adapters/wdio-jenkins/spectreEvidence.mjs'
import { extract } from '../../../lib/adapters/wdio-jenkins/extract.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const RUN = 'http://10.23.33.4:3000/projects/wdio_ci/suites/s/runs/4975'
const H = (c) => c.repeat(64)

const record = (over = {}) => ({
  tcId: 'TC56748', caseId: 'x', name: 'TC56748 - 600_CancelReset', url: `${RUN}#test_1`, runUrl: RUN, runId: 4975, testId: 1, line: 58,
  page: { path: 'evidence/_spectre/run-4975.html', sha256: H('a') },
  images: ['baseline', 'test', 'diff'].map((role, i) => ({ role, path: `evidence/c/spectre/${role}.png`, url: `http://10.23.33.4:3000/media/${i}`, sha256: H(String(i)) })),
  reason: null,
  ...over,
})

describe('spectreEvidenceFor', () => {
  it('maps a shot to spectre-run (page path, link with #test_id) then baseline, test, diff', () => {
    expect(spectreEvidenceFor([record()], 'TC56748')).toEqual([
      { kind: 'spectre-run', path: 'evidence/_spectre/run-4975.html', url: `${RUN}#test_1`, sha256: H('a') },
      { kind: 'spectre-baseline', path: 'evidence/c/spectre/baseline.png', url: 'http://10.23.33.4:3000/media/0', sha256: H('0') },
      { kind: 'spectre-test', path: 'evidence/c/spectre/test.png', url: 'http://10.23.33.4:3000/media/1', sha256: H('1') },
      { kind: 'spectre-diff', path: 'evidence/c/spectre/diff.png', url: 'http://10.23.33.4:3000/media/2', sha256: H('2') },
    ])
  })

  it('an unread page has no spectre-run entry (no file to point at); other TCs get nothing', () => {
    expect(spectreEvidenceFor([record({ page: null, images: [], reason: 'x' })], 'TC56748')).toEqual([])
    expect(spectreEvidenceFor([record()], 'TC1')).toEqual([])
    expect(spectreEvidenceFor(undefined, 'TC1')).toEqual([])
  })
})

describe('extract with gathered Spectre records', () => {
  it('Reset #72: the TC case carries the Spectre evidence and still validates', () => {
    const consoleText = readFileSync(join(HERE, 'parse', 'fixtures', 'reset-72.console.txt'), 'utf8')
    const raw = { job: 'Reset_WDIO', source: 'LibraryHome', parent: null, build: { number: 72, url: 'http://j.test/job/Reset_WDIO/72/', timestamp: Date.UTC(2026, 10, 18), result: 'FAILURE' },
      consolePath: 'evidence/_consoles/Reset_WDIO_72.txt', consoleText, consoleError: null, spectre: [record()] }
    const [kase] = extract(raw, { runId: 'afternoon:2026-11-18', profile: { testRepo: { specRoot: 'tests/wdio' } } })
    expect(kase.evidence.map((e) => e.kind)).toEqual(['console-excerpt', 'spectre-run', 'spectre-baseline', 'spectre-test', 'spectre-diff'])
    expect(validateCase(kase)).toEqual({ ok: true, errors: [] })
  })

  it('withSpectreEvidence leaves cases unchanged when there are no records', () => {
    const cases = [{ tcId: 'TC1', evidence: [] }]
    expect(withSpectreEvidence(cases, undefined)).toBe(cases)
  })
})
