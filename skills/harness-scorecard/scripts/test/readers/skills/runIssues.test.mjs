import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lintIssueReport } from '../../../../../../lib/qa-plans/results/issueReport.mjs'
import { issueIdOf, issueLinks, parseIssue, splitDuplicateIssues } from '../../../lib/readers/skills/runIssues.mjs'

const issue = (bullets, heading = '# I-03: [Library Report Editor] Opening a report by its edit URL removes objects from the grid only') =>
  `${heading}\n\n${bullets.join('\n')}\n\n## Summary\nSee TC-99 in prose, and BCIN-1 in prose.\n`

const BULLETS = [
  '- Kind: product (confirmed)',
  '- Severity (proposed): High',
  '- Seen: 3 of 3 (tries 2 and 3 in fresh sessions)',
  '- Cases: TC-32, TC-19',
  '- Audit: [audit/I-03.md](../../audit/I-03.md)',
]

describe('parseIssue', () => {
  it('reads the heading and the header bullets of a product issue', () => {
    expect(parseIssue(issue(BULLETS))).toEqual({
      ok: true,
      issue: {
        issueId: 'I-03', title: '[Library Report Editor] Opening a report by its edit URL removes objects from the grid only',
        product: true, issueKind: 'confirmed', severity: 'High', seen: '3 of 3 (tries 2 and 3 in fresh sessions)',
        cases: ['TC-32', 'TC-19'], auditLink: '../../audit/I-03.md', jiraKey: null, filing: null,
      },
    })
  })

  it.each([['product (suspected)', 'suspected'], ['product (intermittent)', 'intermittent'], ['Product (Confirmed)', 'confirmed']])('kind %j → %j', (kind, issueKind) => {
    const out = parseIssue(issue([`- Kind: ${kind}`]))
    expect(out.issue).toMatchObject({ product: true, issueKind })
  })

  it('takes the key from a "- Jira:" line', () => {
    expect(parseIssue(issue([...BULLETS, '- Jira: BCIN-10816 (filed 2026-11-16)'])).issue.jiraKey).toBe('BCIN-10816')
    expect(parseIssue(issue([...BULLETS, '- Jira: not filed'])).issue.jiraKey).toBeNull()
    expect(parseIssue(issue([...BULLETS, '- Jira: not filed (see I-03)'])).issue.jiraKey).toBeNull()
    expect(parseIssue(issue([...BULLETS, '- Jira: TC-05, then BCIN-12'])).issue.jiraKey).toBe('BCIN-12')
  })

  it('accepts a plain "Severity:" bullet and leaves missing bullets empty', () => {
    expect(parseIssue(issue(['- Kind: product (confirmed)', '- Severity: Low'])).issue).toMatchObject({ severity: 'Low', seen: null, cases: [], auditLink: null })
  })

  it('marks a non-product kind as not product', () => {
    expect(parseIssue(issue(['- Kind: environment (blocker)'])).issue).toMatchObject({ product: false, issueKind: null })
  })

  it.each([
    ['no I-xx heading', issue(BULLETS, '# Some notes'), 'NO_HEADING'],
    ['an empty file', '', 'NO_HEADING'],
    ['no Kind bullet', issue(['- Severity (proposed): High']), 'NO_KIND'],
    ['a product kind with an unknown state', issue(['- Kind: product (maybe)']), 'KIND_UNKNOWN'],
  ])('reports %s as unreadable', (_, text, detail) => {
    expect(parseIssue(text)).toEqual({ ok: false, reason: 'RUN_ISSUE_UNREADABLE', detail })
  })

  it('reads bullets only from the header block, not from the body', () => {
    const text = `# I-04: Title\n\n- Kind: product (confirmed)\n\n## Steps\n- Jira: BCIN-77\n- Cases: TC-88\n`
    expect(parseIssue(text).issue).toMatchObject({ jiraKey: null, cases: [] })
  })
})

describe('issueIdOf', () => {
  it.each([
    ['findings/issues/I-03.md', 'I-03'], ['[I-03](findings/issues/I-03.md)', 'I-03'],
    ['[I-02 Python query](findings/issues/I-02-python-query-type-label.md)', 'I-02'],
    ['I-07.md', 'I-07'], ['F1', null], ['', null], [null, null], ['findings/blockers/B-01.md', null],
  ])('%j → %j', (text, id) => expect(issueIdOf(text)).toBe(id))
})

// Rows of run.defectCandidates as lib/qa-plans reads the Defect candidates table.
const dc = (id, finding, jira = '', reason = '') => ({ id, finding, severity: 'High', verdict: '', reason, jira })

describe('issueLinks', () => {
  it('maps each linked I-xx to its DC rows in table order, the key from the Jira column only', () => {
    expect(issueLinks([
      dc('DC-1', '[I-03](findings/issues/I-03.md)', ' BCIN-10864'),
      dc('DC-01', '[I-01](findings/issues/I-01.md)'),
      dc('DC-3', 'F3 free text', 'BCIN-5'),
      dc('DC-4', '[I-04](findings/issues/I-04.md)', 'BCIN-10868', 'duplicate of BCIN-1'),
      dc('DC-5', '[I-05](findings/issues/I-05.md)', '', 'duplicate of BCIN-1'),
      dc('DC-6', '[I-03 again](findings/issues/I-03.md)', 'not filed (see I-03)'),
    ])).toEqual(new Map([
      ['I-03', [{ dcId: 'DC-1', jiraKey: 'BCIN-10864' }, { dcId: 'DC-6', jiraKey: null }]],
      ['I-01', [{ dcId: 'DC-01', jiraKey: null }]],
      ['I-04', [{ dcId: 'DC-4', jiraKey: 'BCIN-10868' }]],
      ['I-05', [{ dcId: 'DC-5', jiraKey: null }]],
    ]))
  })

  it('is empty for no rows', () => {
    expect(issueLinks([])).toEqual(new Map())
    expect(issueLinks(undefined)).toEqual(new Map())
  })
})

describe('splitDuplicateIssues', () => {
  const f = (id, name) => ({ id, rel: `findings/issues/${name}` })
  it('keeps the exact I-xx.md, else the first by name; the rest are duplicates', () => {
    const files = [f('I-01', 'I-01.md'), f('I-02', 'I-02-copy.md'), f('I-02', 'I-02.md'), f('I-03', 'I-03-b.md'), f('I-03', 'I-03-a.md')]
    expect(splitDuplicateIssues(files)).toEqual({
      kept: [files[0], files[2], files[4]],
      duplicates: [files[1], files[3]],
    })
  })
})

// The qa-test-run reader issue template prescribes the "- Jira:" bullet; the run linter
// (lib/qa-plans) and the scorecard parser must read the same key from that exact text.
describe('reader issue template Jira bullet', () => {
  const template = readFileSync(new URL('../../../../../qa-test-run/references/finding-template.md', import.meta.url), 'utf8')
  const readerIssue = /## Reader issue[\s\S]*?```markdown\n([\s\S]*?)```/.exec(template)[1]
  const filed = readerIssue.replaceAll('<KEY>', 'BCIN-1234').replace(/^- Kind: .*$/m, '- Kind: product (confirmed)')

  it('prescribes the Jira bullet right after the Audit bullet', () => {
    expect(readerIssue).toMatch(/^- Audit: .*\n- Jira: \[<KEY>\]\(https:\/\/strategyagile\.atlassian\.net\/browse\/<KEY>\)$/m)
  })

  it('is read as the same key by lintIssueReport and parseIssue', () => {
    const linted = lintIssueReport({ text: filed, filePath: 'findings/issues/I-01.md' }).jiraKey
    expect(linted).toBe('BCIN-1234')
    expect(parseIssue(filed).issue.jiraKey).toBe(linted)
  })
})
