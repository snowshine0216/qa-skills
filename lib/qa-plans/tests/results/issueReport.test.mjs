import { expect, it } from 'vitest';
import { lintIssueReport } from '../../results/issueReport.mjs';
import { issueReport } from './runDirFixture.mjs';

const filePath = '/run/findings/issues/I-01.md';
const lint = text => lintIssueReport({ text, filePath });
const problemsOf = text => lint(text).problems;
const valid = issueReport();

it('reads a well-formed report with no problems', () => {
  expect(lint(valid)).toEqual({
    id: 'I-01',
    title: '[Report Editor] Applying a shortcut filter after deleting Country shows "invalid FilterUnit"',
    kind: 'product (confirmed)',
    severity: 'High',
    seen: { n: 3, m: 3 },
    cases: ['TC-131'],
    auditLink: '../../audit/I-01.md',
    jiraKey: null,
    filing: null,
    problems: [],
  });
});

it('accepts CRLF line endings', () => {
  expect(problemsOf(valid.replace(/\n/g, '\r\n'))).toEqual([]);
});

const expectRule = (text, rule) => {
  const problems = problemsOf(text);
  expect(problems.some(problem => problem.startsWith(`${rule}:`)), problems.join('\n')).toBe(true);
};

it.each([
  ['# I-01 Applying a filter fails'],
  ['# I-01: Applying a filter fails'],
  ['# Issue: [Report Editor] Applying a filter fails'],
])('flags a malformed title %s', title => {
  expectRule(valid.replace(/^.*$/m, title), 'title');
});

it.each(['', '- Kind: network\n', '- Kind: product\n'])('flags a missing or unknown kind (%j)', line => {
  expectRule(valid.replace('- Kind: product (confirmed)\n', line), 'kind');
});

it.each(['product (suspected)', 'product (intermittent)', 'tool', 'automation'])('accepts kind %s', kind => {
  const text = valid.replace('product (confirmed)', kind).replace('Seen: 3 of 3', 'Seen: 1 of 3');
  expect(problemsOf(text)).toEqual([]);
});

it.each(['', '- Seen: often\n', '- Seen: 4 of 4\n', '- Seen: 3 of 2\n'])('flags a missing or invalid seen count (%j)', line => {
  expectRule(valid.replace('- Seen: 3 of 3 (one fresh session)\n', line), 'seen');
});

it('holds confirmed reports to 3 of 3', () => {
  expectRule(valid.replace('Seen: 3 of 3', 'Seen: 2 of 3'), 'confirmed-gate');
});

it('rejects intermittent reports that reproduced twice or more', () => {
  expectRule(valid.replace('product (confirmed)', 'product (intermittent)').replace('Seen: 3 of 3', 'Seen: 2 of 3'), 'intermittent-gate');
});

it.each(['', '- Audit: none\n', '- Audit: [notes](../../evidence/I-01.md)\n'])('flags a missing audit link (%j)', line => {
  expectRule(valid.replace('- Audit: [audit/I-01.md](../../audit/I-01.md)\n', line), 'audit');
});

it.each(['Summary', 'Environment', 'Steps to reproduce', 'Actual', 'Expected'])('flags a missing %s section', name => {
  expectRule(valid.replace(`## ${name}\n`, '## Other\n'), `section:${name}`);
});

it('flags an empty section', () => {
  expectRule(valid.replace(/## Expected\n[^#]*$/, '## Expected\n\n'), 'section:Expected');
});

it('flags steps without a numbered first step', () => {
  expectRule(valid.replace(/^(\s*)1\. /m, '$1- '), 'steps');
});

it('flags product steps without an Issue here marker', () => {
  expectRule(valid.replace('Issue here:', 'Then:'), 'issue-here');
});

it('does not require an Issue here marker for tool findings', () => {
  const text = valid.replace('product (confirmed)', 'tool').replace('Issue here:', 'Then:');
  expect(problemsOf(text)).toEqual([]);
});

it('flags a summary longer than three sentences', () => {
  expectRule(valid.replace('One to three plain sentences.', 'One. Two. Three. Four.'), 'summary-length');
});

it('flags a summary longer than 600 characters', () => {
  expectRule(valid.replace('One to three plain sentences.', `${'word '.repeat(130)}.`), 'summary-length');
});

it('flags a raw object GUID in the steps', () => {
  expectRule(valid.replace('Switch to Design mode.', 'Open DDFE7C367E4E8D9A5CF35BA7A9E2F1D6 in Design mode.'), 'guid');
});

it.each([
  'Open https://host/app/DDFE7C367E4E8D9A5CF35BA7A9E2F1D6/edit in Design mode.',
  'Open [the report](https://host/app/DDFE7C367E4E8D9A5CF35BA7A9E2F1D6) in Design mode.',
  'Open `DDFE7C367E4E8D9A5CF35BA7A9E2F1D6` in Design mode.',
])('does not flag a GUID inside a URL, link target or code span: %s', step => {
  expect(problemsOf(valid.replace('Switch to Design mode.', step))).toEqual([]);
});

it.each(['L1-P22', 'CO-B113', 'L2-BLOCK-07', 'L1-T28'])('flags the lane alias %s', alias => {
  expectRule(valid.replace('Switch to Design mode.', `Open ${alias} in Design mode.`), 'alias');
});

it.each([
  ['Steps', 'Switch to Design mode.', 'Switch to actualfreshlogout mode.'],
  ['Summary', 'One to three plain sentences.', 'It failed on 3actualtries.'],
  ['Actual', 'Error dialog text:', 'The grid showed 1440rows and the error dialog text:'],
  ['Expected', 'The filter applies', 'The filter applies to 1440rows'],
])('flags squashed words in %s', (_, before, after) => {
  expectRule(valid.replace(before, after), 'squashed');
});

it('flags a report over 40 non-blank lines', () => {
  expectRule(valid.replace('## Expected\n', `## Notes\n${'- note\n'.repeat(30)}\n## Expected\n`), 'length');
});

it('collects every problem instead of throwing', () => {
  const result = lint('not a report');
  expect(result).toMatchObject({ id: 'I-01', kind: null, seen: null, cases: [], auditLink: null });
  expect(result.problems.map(problem => problem.split(':')[0])).toEqual(expect.arrayContaining(['title', 'kind', 'seen', 'audit', 'section']));
});

const withUser = line => valid.replace(/^- User: .*$/m, line);

it.each([
  ['an env var name only', '- User: `QA_LANE_1_USER` (report author)'],
  ['an env var name with a password note', '- User: `QA_LANE_1_USER` / password from .env (report author)'],
  ['a login name without a password', '- User: `ai-admin-1` (report author)'],
])('flags an Environment User line with %s', (_label, line) => {
  expectRule(withUser(line), 'credentials');
});

it('flags an Environment section with no User line', () => {
  expectRule(valid.replace(/^- User: .*\n/m, ''), 'credentials');
});

it('accepts a User line with the login name and password a developer types', () => {
  expect(problemsOf(withUser('- User: `ai-admin-1` / password `example-pass` (report author)'))).toEqual([]);
});

const AUDIT_LINE = '- Audit: [audit/I-01.md](../../audit/I-01.md)\n';
const withJira = line => valid.replace(AUDIT_LINE, `${AUDIT_LINE}${line}\n`);

it.each([
  ['a linked key', '- Jira: [BCIN-1234](https://strategyagile.atlassian.net/browse/BCIN-1234)'],
  ['a bare key', '- Jira: BCIN-1234'],
])('reads the filed Jira key from %s', (_label, line) => {
  expect(lint(withJira(line))).toMatchObject({ jiraKey: 'BCIN-1234', problems: [] });
});

it.each([
  ['a defect candidate id', '- Jira: DC-2'],
  ['an issue id', '- Jira: I-02'],
  ['a test case id', '- Jira: [TC-05](../../test-results.md)'],
  ['nothing', '- Jira:'],
])('flags a Jira bullet carrying %s instead of a key', (_label, line) => {
  const text = withJira(line);
  expect(lint(text).jiraKey).toBeNull();
  expectRule(text, 'jira-key');
});

it.each([
  ['false alarm', '- Filing: not filed: false alarm (the grid was still loading)', { state: 'false-alarm', text: 'the grid was still loading' }],
  ['owner decides', '- Filing: owner decides (no spec for empty folders)', { state: 'owner-decides', text: 'no spec for empty folders' }],
  ['open', '- Filing: open (retry in a fresh session)', { state: 'open', text: 'retry in a fresh session' }],
])('reads a %s Filing bullet', (_label, line, filing) => {
  expect(lint(withJira(line))).toMatchObject({ jiraKey: null, filing, problems: [] });
});

it.each(['- Filing: pending', '- Filing:'])('flags the unknown Filing value %j with the lines to use instead', line => {
  expect(problemsOf(withJira(line))).toEqual([
    expect.stringMatching(/^filing-format: .*"- Filing: not filed: false alarm \(<why>\)".*"- Filing: owner decides \(<what is missing>\)"/),
  ]);
});

it('flags an issue with both a Jira and a Filing bullet', () => {
  const text = withJira('- Jira: BCIN-1234\n- Filing: owner decides (severity)');
  expect(problemsOf(text)).toEqual([expect.stringMatching(/^filing-both: .*delete/)]);
});
