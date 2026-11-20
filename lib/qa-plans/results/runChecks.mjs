import { firstJiraKey } from '../../jira/jiraKey.mjs';
import { JIRA_LINE, SETTLED_LINES } from './filing.mjs';
import { lintIssueReport } from './issueReport.mjs';
import { BLOCKER_PATH, ISSUE_PATH, linkTargets } from './runLinks.mjs';

const RESULTS_FILE = 'test-results.md';
const FAIL_KINDS = ['product (confirmed)', 'product (suspected)'];
const problem = (text, file = RESULTS_FILE) => ({ file, problem: text });

function indexProblems(index) {
  if (!index) return [problem('read-this-first: missing ## Read this first section')];
  return [
    !index.beforeSummary && 'read-this-first: ## Read this first must come before ## Summary',
    !index.issuesFound && 'read-this-first: missing ### Issues found',
    !index.blockedByCause && 'read-this-first: missing ### Blocked by cause',
  ].filter(Boolean).map(text => problem(text));
}

function linkProblems(files) {
  return Object.entries(files).flatMap(([path, file]) => {
    if (file.outside) return [problem(`link-outside: ${path} resolves outside the run folder`)];
    if (file.missing) return [problem(`broken-link: ${path} does not exist`)];
    return [];
  });
}

function failProblems(row, { reports, index }) {
  const path = linkTargets(row.finding).find(target => reports[target]);
  if (!path) return [problem(`fail-link: ${row.case} must link an existing findings/issues/I-*.md report`)];
  const { kind, seen } = reports[path];
  return [
    !(FAIL_KINDS.includes(kind) && seen?.n >= 2)
      && `fail-repro: ${row.case} links ${path} (${kind ?? 'no kind'}, Seen ${seen ? `${seen.n} of ${seen.m}` : 'unknown'}); a fail needs a product (confirmed) or product (suspected) issue seen at least 2 times`,
    index?.issuesFound && !index.issuesFound.includes(path) && `issues-found: ${path} (${row.case}) is not listed under ### Issues found`,
  ].filter(Boolean).map(text => problem(text));
}

function blockedProblems(row, { files, index }) {
  const path = linkTargets(row.finding).find(target => BLOCKER_PATH.test(target) && files[target]?.text !== undefined);
  if (!path) return [problem(`blocked-link: ${row.case} must link an existing findings/blockers/B-*.md file`)];
  if (index?.blockedByCause && !index.blockedByCause.includes(path)) {
    return [problem(`blocked-by-cause: ${path} (${row.case}) is not listed under ### Blocked by cause`)];
  }
  return [];
}

function resultProblems(row, context) {
  if (row.result === 'fail') return failProblems(row, context);
  if (row.result === 'blocked') return blockedProblems(row, context);
  if (row.result === 'not run' && !row.finding.trim()) return [problem(`not-run-reason: ${row.case} needs a reason in Finding`)];
  return [];
}

function findingProblems(row, { reports }) {
  return linkTargets(row.finding).filter(target => reports[target] && reports[target].kind !== row.kind)
    .map(target => problem(`kind-mismatch: Findings row for ${target} says ${row.kind} but the report says ${reports[target].kind ?? 'nothing'}`));
}

function candidateProblems(row, { reports }) {
  const confirmed = linkTargets(row.finding).some(target => reports[target]?.kind === 'product (confirmed)');
  return confirmed ? [] : [problem(`defect-candidate: ${row.id} must link an issue report with kind product (confirmed)`)];
}

// A filed defect is named in two places: the candidates row's Jira cell and the reader issue's
// "- Jira:" bullet. Both must carry the same key so the issue is tied to its ticket.
function jiraProblems(row, { reports }) {
  const path = linkTargets(row.finding).find(target => reports[target]);
  if (!path) return [];
  const issueKey = reports[path].jiraKey;
  const cellKey = firstJiraKey(row.jira);
  if (issueKey && issueKey !== cellKey) {
    return [problem(`jira-mismatch: ${path} says Jira ${issueKey} but Defect candidates ${row.id} Jira cell says ${cellKey ?? 'nothing'}; make them name the same filed ticket`, path)];
  }
  if (!issueKey && cellKey) {
    return [problem(`jira-missing: Defect candidates ${row.id} is filed as ${cellKey} but ${path} has no "- Jira:" bullet; add "- Jira: [${cellKey}](https://strategyagile.atlassian.net/browse/${cellKey})" after "- Audit:"`, path)];
  }
  return [];
}

// A finished or paused run has settled every product issue: filed (or recurring) in "- Jira:",
// or a "- Filing:" decision other than open.
const SETTLED_STATUSES = ['finished', 'paused'];

function filingProblems(path, report, status) {
  if (!SETTLED_STATUSES.includes(status) || !report.kind?.startsWith('product (')) return [];
  if (!report.jiraKey && !report.filing) {
    return [problem(`filing-missing: ${path} is a ${report.kind} issue with no "- Jira:" or "- Filing:" bullet and the run is ${status}; after "- Audit:" add ${JIRA_LINE} when it is filed or recurs ticket KEY, otherwise ${SETTLED_LINES}`, path)];
  }
  if (report.filing?.state === 'open') {
    return [problem(`filing-open: ${path} still says "- Filing: open" but the run is ${status}; settle it and replace it with ${JIRA_LINE} or ${SETTLED_LINES}`, path)];
  }
  return [];
}

function blockerFormatProblems(path, text) {
  const normalized = text.replace(/\r\n?/g, '\n');
  return [
    !/^# B-\d+: \S/.test(normalized.split('\n')[0]) && 'blocker-format: first line must be "# B-<digits>: <cause>"',
    !/^- Cases:[ \t]*\S/m.test(normalized) && 'blocker-format: needs a "- Cases:" bullet',
    !/^- Unblock:[ \t]*\S/m.test(normalized) && 'blocker-format: needs a "- Unblock:" bullet',
  ].filter(Boolean).map(text => problem(text, path));
}

function readable(files, pattern) {
  return Object.entries(files).filter(([path, file]) => pattern.test(path) && file.text !== undefined);
}

// files: run-relative path -> { text } | { missing: true } | { outside: true }
export function checkRun({ run, index, files }) {
  const reports = Object.fromEntries(readable(files, ISSUE_PATH).map(([path, file]) => [path, lintIssueReport({ text: file.text, filePath: path })]));
  const context = { files, reports, index };
  return [
    ...indexProblems(index),
    ...linkProblems(files),
    ...Object.entries(reports).flatMap(([path, report]) => report.problems.map(text => problem(text, path))),
    ...Object.entries(reports).flatMap(([path, report]) => filingProblems(path, report, run.runState?.status)),
    ...readable(files, BLOCKER_PATH).flatMap(([path, file]) => blockerFormatProblems(path, file.text)),
    ...run.results.flatMap(row => resultProblems(row, context)),
    ...run.findings.flatMap(row => findingProblems(row, context)),
    ...run.defectCandidates.flatMap(row => candidateProblems(row, context)),
    ...run.defectCandidates.flatMap(row => jiraProblems(row, context)),
  ];
}
