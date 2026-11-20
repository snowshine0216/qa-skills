// The value rules of the two action outcomes (SPEC-actions "Facts, one writer each"). Pure.
//   jira-linked  { jira, url, mode: filed | linked-existing, commented, approval, evidence: [paths] }
//                Writer: run.sh file (F4). Clarified in F3: the key stays in `value.jira` (the field the
//                reserved shape and its readers already use), `approval` is the approvedAt of the
//                Approval { for: 'jira' } the filing acted on.
//   fix-opened   { pr, branch, repo: 'web-dossier', specs: [...], ciBuild?, proposals: [{ kind, flag?, summary }],
//                draft: true }. Writer: run.sh fix-record (F5).
import { check, isIsoUtc, isNonEmptyString, isObject } from './validate.mjs';

export const JIRA_LINK_MODES = Object.freeze(['filed', 'linked-existing']);
export const FIX_REPO = 'web-dossier';

const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/;
const GITHUB_PR = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;

export const isJiraKey = (v) => typeof v === 'string' && JIRA_KEY.test(v) && !/prod/i.test(v);
export const isGithubPr = (v) => typeof v === 'string' && GITHUB_PR.test(v);

const isUrl = (v, scheme) => {
  if (typeof v !== 'string' || !scheme.test(v)) return false;
  try {
    return Boolean(new URL(v).host);
  } catch {
    return false;
  }
};
const isHttpsUrl = (v) => isUrl(v, /^https:\/\//);
const isHttpUrl = (v) => isUrl(v, /^https?:\/\//);

const isPathList = (v, min) => Array.isArray(v) && v.length >= min && v.every(isNonEmptyString);
const optional = (v, ok, path, message) => (v === undefined ? [] : check(ok(v), path, message));

const urlNamesKey = (v) => isHttpsUrl(v.url) && isJiraKey(v.jira) && new URL(v.url).pathname.endsWith(`/browse/${v.jira}`);

export const jiraLinkedErrors = (v) => [
  ...check(isJiraKey(v.jira), 'value.jira', 'must be a Jira key (BCIN-1234)'),
  ...check(urlNamesKey(v), 'value.url', 'must be the https …/browse/<key> URL of value.jira'),
  ...check(JIRA_LINK_MODES.includes(v.mode), 'value.mode', `must be one of ${JIRA_LINK_MODES.join(', ')}`),
  ...check(typeof v.commented === 'boolean', 'value.commented', 'must be a boolean'),
  ...check(isIsoUtc(v.approval), 'value.approval', 'must be the approvedAt (ISO-8601 UTC) of the jira Approval'),
  ...check(isPathList(v.evidence, 0), 'value.evidence', 'must be a list of run-folder paths'),
];

const proposalErrors = (p, i) => {
  const at = `value.proposals[${i}]`;
  if (!isObject(p)) return [`${at}: must be { kind, flag?, summary }`];
  return [
    ...check(isNonEmptyString(p.kind), `${at}.kind`, 'must be a non-empty string'),
    ...optional(p.flag, isNonEmptyString, `${at}.flag`, 'must be a non-empty string when present'),
    ...check(isNonEmptyString(p.summary), `${at}.summary`, 'must be a non-empty string'),
  ];
};

const proposalsErrors = (list) => (Array.isArray(list) ? list.flatMap(proposalErrors) : ['value.proposals: must be an array']);

export const fixOpenedErrors = (v) => [
  ...check(isGithubPr(v.pr), 'value.pr', 'must be a GitHub pull request URL (https://github.com/<owner>/<repo>/pull/<n>)'),
  ...check(isNonEmptyString(v.branch), 'value.branch', 'must be the pushed branch'),
  ...check(v.repo === FIX_REPO, 'value.repo', `must be "${FIX_REPO}"`),
  ...check(isPathList(v.specs, 1), 'value.specs', 'must be a non-empty list of spec paths'),
  ...optional(v.ciBuild, isHttpUrl, 'value.ciBuild', 'must be the CI build URL (http(s)) when present'),
  ...proposalsErrors(v.proposals),
  ...check(v.draft === true, 'value.draft', 'must be true (draft PRs only)'),
];
