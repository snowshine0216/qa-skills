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

const issueWith = line => issueReport().replace(AUDIT_LINE, `${AUDIT_LINE}${line}\n`);
const asKind = (text, kind) => text.replace('product (confirmed)', kind).replace('Seen: 3 of 3', 'Seen: 1 of 3');
const STATES = {
  running: { status: 'running', currentCase: 'TC-131', detail: '', raw: 'running (TC-131)' },
  paused: { status: 'paused', reason: 'env down', raw: 'paused: env down' },
  finished: { status: 'finished', detail: '', raw: 'finished' },
};

function checkState({ issueText, state }) {
  const run = { runState: STATES[state], results: [], findings: [], defectCandidates: [] };
  return checkRun({ run, index, files: { [ISSUE]: { text: issueText } } });
}

it.each(['finished', 'paused'])('flags a product issue with neither a Jira nor a Filing bullet when the run is %s', state => {
  expect(checkState({ issueText: issueReport(), state })).toEqual([{
    file: ISSUE,
    problem: expect.stringMatching(/^filing-missing: .*product \(confirmed\).*after "- Audit:" add "- Jira: \[KEY\].*"- Filing: owner decides \(<what is missing>\)"/),
  }]);
});

it.each(['product (suspected)', 'product (intermittent)'])('flags a %s issue with no disposition when the run is finished', kind => {
  expect(checkState({ issueText: asKind(issueReport(), kind), state: 'finished' })).toEqual([
    { file: ISSUE, problem: expect.stringMatching(/^filing-missing: /) },
  ]);
});

it.each(['tool', 'automation'])('does not ask a %s issue for a disposition', kind => {
  expect(checkState({ issueText: asKind(issueReport(), kind).replace('Issue here:', 'Then:'), state: 'finished' })).toEqual([]);
});

it('does not ask for a disposition while the run is running', () => {
  expect(checkState({ issueText: issueReport(), state: 'running' })).toEqual([]);
});

it.each([
  '- Jira: [BCIN-1234](https://strategyagile.atlassian.net/browse/BCIN-1234)',
  '- Filing: not filed: false alarm (the grid was still loading)',
  '- Filing: not filed: by design (AC-4 of BCIN-9416)',
  '- Filing: owner decides (no spec for empty folders)',
])('accepts a finished run issue with %s', line => {
  expect(checkState({ issueText: issueWith(line), state: 'finished' })).toEqual([]);
});

it.each(['finished', 'paused'])('flags "- Filing: open" when the run is %s', state => {
  expect(checkState({ issueText: issueWith('- Filing: open (retry in a fresh session)'), state })).toEqual([{
    file: ISSUE,
    problem: expect.stringMatching(new RegExp(`^filing-open: .*${state}.*replace it with "- Jira: \\[KEY\\]`)),
  }]);
});

it('accepts "- Filing: open" while the run is running', () => {
  expect(checkState({ issueText: issueWith('- Filing: open (retry in a fresh session)'), state: 'running' })).toEqual([]);
});

it('flags a filed candidate whose reader issue has no Jira bullet', () => {
  expect(check({ issueText: issueReport(), jira: link('BCIN-1234') })).toEqual([{
    file: ISSUE,
    problem: expect.stringMatching(/^jira-missing: .*DC-1.*BCIN-1234/),
  }]);
});
