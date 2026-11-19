import { expect, it } from 'vitest';
import { checkRun } from '../../results/runChecks.mjs';
import { issueReport } from './runDirFixture.mjs';

const ISSUE = 'findings/issues/I-01.md';
const AUDIT_LINE = '- Audit: [audit/I-01.md](../../audit/I-01.md)\n';
const link = key => `[${key}](https://strategyagile.atlassian.net/browse/${key})`;
const index = { beforeSummary: true, issuesFound: [ISSUE], blockedByCause: [] };

const issueWithJira = key => issueReport().replace(AUDIT_LINE, `${AUDIT_LINE}- Jira: ${link(key)}\n`);
const candidate = jira => ({ id: 'DC-1', finding: `[I-01](${ISSUE})`, severity: 'High', verdict: 'real', reason: '', jira });

function check({ issueText, jira }) {
  const run = { results: [], findings: [], defectCandidates: [candidate(jira)] };
  return checkRun({ run, index, files: { [ISSUE]: { text: issueText } } });
}

it('accepts a reader issue whose Jira bullet matches the Defect candidates Jira cell', () => {
  expect(check({ issueText: issueWithJira('BCIN-1234'), jira: link('BCIN-1234') })).toEqual([]);
});

it('accepts an unfiled candidate whose reader issue has no Jira bullet', () => {
  expect(check({ issueText: issueReport(), jira: '' })).toEqual([]);
});

it.each([
  ['a different key', link('BCIN-9999'), 'BCIN-9999'],
  ['an empty cell', '', 'nothing'],
])('flags a reader issue Jira bullet that disagrees with %s in the candidates row', (_label, jira, cellSays) => {
  expect(check({ issueText: issueWithJira('BCIN-1234'), jira })).toEqual([{
    file: ISSUE,
    problem: expect.stringMatching(new RegExp(`^jira-mismatch: .*BCIN-1234.*DC-1.*${cellSays}`)),
  }]);
});

it('flags a filed candidate whose reader issue has no Jira bullet', () => {
  expect(check({ issueText: issueReport(), jira: link('BCIN-1234') })).toEqual([{
    file: ISSUE,
    problem: expect.stringMatching(/^jira-missing: .*DC-1.*BCIN-1234/),
  }]);
});
