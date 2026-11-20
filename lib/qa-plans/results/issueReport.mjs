import { basename } from 'node:path';
import { firstJiraKey } from '../../jira/jiraKey.mjs';
import { preamble, sections } from '../markdown.mjs';
import { plainCell } from '../tableCells.mjs';
import { FILING_BOTH, filingFormatProblem, parseFiling } from './filing.mjs';

const KINDS = ['product (confirmed)', 'product (suspected)', 'product (intermittent)', 'tool', 'automation'];
const REQUIRED_SECTIONS = ['Summary', 'Environment', 'Steps to reproduce', 'Actual', 'Expected'];
const MAX_LINES = 40;

function bullet(header, label) {
  const match = new RegExp(`^- ${label}:[ \\t]*(.*)$`, 'm').exec(header);
  return match ? match[1].trim() : null;
}

function parseSeen(value) {
  const match = /^(\d+) of (\d+)\b/.exec(value ?? '');
  if (!match) return null;
  const [n, m] = [Number(match[1]), Number(match[2])];
  return n <= m && m <= 3 ? { n, m } : null;
}

function auditTarget(value) {
  return [...(value ?? '').matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]).find(target => target.includes('audit/')) ?? null;
}

// Hide text a reader never has to type: URLs, link targets and code spans.
export function readableText(text) {
  return text.replace(/`[^`\n]*`/g, ' ').replace(/\]\([^)]*\)/g, '] ').replace(/https?:\/\/\S+/g, ' ');
}

function sentenceCount(text) {
  return text.split(/[.!?]+(?:\s+|$)/).filter(part => part.trim()).length;
}

function headerProblems({ titleMatch, kind, seenValue, seen, auditLink }) {
  return [
    !titleMatch && 'title: first line must be "# I-<digits>: [<Area>] <symptom>"',
    !KINDS.includes(kind) && `kind: must be one of ${KINDS.join(', ')} (got ${kind ?? 'nothing'})`,
    !seen && `seen: must be "N of M" with 0 ≤ N ≤ M ≤ 3 (got ${seenValue ?? 'nothing'})`,
    kind === 'product (confirmed)' && !(seen?.n === 3 && seen?.m === 3) && 'confirmed-gate: product (confirmed) needs Seen 3 of 3',
    kind === 'product (intermittent)' && seen?.n >= 2 && 'intermittent-gate: product (intermittent) must have reproduced fewer than 2 times',
    !auditLink && 'audit: needs an "- Audit:" bullet linking audit/',
  ].filter(Boolean);
}

function stepsProblems(steps, kind) {
  if (!steps) return [];
  return [
    !/^\s*1\.\s/m.test(steps) && 'steps: Steps to reproduce must start with a numbered "1." line',
    kind?.startsWith('product (') && !/issue here/i.test(steps) && 'issue-here: mark the failing step with "Issue here"',
  ].filter(Boolean);
}

function tokenProblems(name, text, rules) {
  const visible = readableText(text);
  return rules.flatMap(([rule, pattern, hint]) => [...new Set(visible.match(pattern) ?? [])]
    .map(token => `${rule}: "${token}" in ${name}; ${hint}`));
}

const GUID = ['guid', /\b[0-9a-f]{32}\b/gi, 'name the object instead of its ID'];
const ALIAS = ['alias', /\b(?:L\d+|CO\d*)-[A-Z]+-?\d+\b/g, 'name the object or step instead of a lane alias'];
const SQUASHED = ['squashed', /\b\d+[a-z]{4,}\b|\b[a-z]{17,}\b/g, 'separate the words with spaces'];

// A developer reproduces from the report alone, so the User line names the
// login and its password instead of a local env var they cannot read.
const ENV_VAR_NAME = /`[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+`/;
const CREDENTIALS_HINT = 'give the login name and password a developer types, e.g. "- User: `ai-admin-1` / password `…` (role)"';

function credentialProblems(environment) {
  if (!environment) return [];
  const user = /^- User:[ \t]*(.*)$/m.exec(environment)?.[1] ?? null;
  if (user === null) return [`credentials: Environment has no "- User:" line; ${CREDENTIALS_HINT}`];
  const usable = !ENV_VAR_NAME.test(user) && /\bpassword\b/i.test(user);
  return usable ? [] : [`credentials: User line "${user}" is not a login a developer can use; ${CREDENTIALS_HINT}`];
}

function bodyProblems(body, kind) {
  const summary = body.Summary ?? '';
  const summaryLong = summary.length > 600 || sentenceCount(readableText(summary)) > 3;
  return [
    ...REQUIRED_SECTIONS.filter(name => !body[name]).map(name => `section:${name}: missing or empty`),
    ...stepsProblems(body['Steps to reproduce'], kind),
    ...credentialProblems(body.Environment),
    ...(summaryLong ? ['summary-length: Summary must be at most 3 sentences and 600 characters'] : []),
    ...['Summary', 'Steps to reproduce'].flatMap(name => tokenProblems(name, body[name] ?? '', [GUID, ALIAS])),
    ...['Summary', 'Steps to reproduce', 'Actual', 'Expected'].flatMap(name => tokenProblems(name, body[name] ?? '', [SQUASHED])),
  ];
}

// When present it must name the filed (or recurring) ticket, which the run check ties to the
// Defect candidates Jira cell. Run-local ids (DC-2, I-02, TC-05) are never keys.
const JIRA_HINT = 'write the filed ticket, e.g. "- Jira: [BCIN-1234](https://strategyagile.atlassian.net/browse/BCIN-1234)", or replace the bullet with a "- Filing:" line until the defect is filed';

function jiraProblems(value, jiraKey) {
  if (value === null || jiraKey) return [];
  return [`jira-key: "- Jira:" bullet "${value}" carries no Jira key; ${JIRA_HINT}`];
}

// Whether a disposition is required depends on the run state, so checkRun owns filing-missing/open.
function filingProblems(jiraValue, filingValue) {
  if (filingValue === null) return [];
  return [
    parseFiling(filingValue)?.state ? null : filingFormatProblem(filingValue),
    jiraValue === null ? null : FILING_BOTH,
  ].filter(Boolean);
}

function sectionTexts(text) {
  return sections(text, 2).reduce((body, { name, text: content }) => (name in body ? body : { ...body, [name]: content }), {});
}

export function lintIssueReport({ text, filePath }) {
  const normalized = text.replace(/\r\n?/g, '\n');
  const titleMatch = /^# (I-\d+): (\[[^\]]+\] \S.*)$/.exec(normalized.split('\n')[0].trim());
  const header = preamble(normalized, 2);
  const kindValue = bullet(header, 'Kind');
  const kind = kindValue === null ? null : plainCell(kindValue);
  const seenValue = bullet(header, 'Seen');
  const seen = parseSeen(seenValue);
  const auditLink = auditTarget(bullet(header, 'Audit'));
  const jiraValue = bullet(header, 'Jira');
  const jiraKey = firstJiraKey(jiraValue);
  const filingValue = bullet(header, 'Filing');
  const nonBlank = normalized.split('\n').filter(line => line.trim()).length;
  return {
    id: titleMatch?.[1] ?? /^I-\d+/.exec(basename(filePath ?? ''))?.[0] ?? null,
    title: titleMatch?.[2].trim() ?? null,
    kind,
    severity: bullet(header, 'Severity \\(proposed\\)') ?? bullet(header, 'Severity'),
    seen,
    cases: (bullet(header, 'Cases') ?? '').match(/\bTC-[\w-]+/g) ?? [],
    auditLink,
    jiraKey,
    filing: parseFiling(filingValue),
    problems: [
      ...headerProblems({ titleMatch, kind, seenValue, seen, auditLink }),
      ...jiraProblems(jiraValue, jiraKey),
      ...filingProblems(jiraValue, filingValue),
      ...bodyProblems(sectionTexts(normalized), kind),
      ...(nonBlank > MAX_LINES ? [`length: ${nonBlank} non-blank lines; keep the report to ${MAX_LINES}`] : []),
    ],
  };
}
