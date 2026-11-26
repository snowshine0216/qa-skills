// validateCase: one failed TC (or one job-level case) of a review run. Pure.
import { caseEvidenceErrors } from './caseEvidence.mjs';
import { JOB_LEVEL_CLASSES } from './classes.mjs';
import { decisionErrors } from './decision.mjs';
import { isRedacted, isResolved, validateField } from './field.mjs';
import { isJobLevelTcId, isValidRunId, isValidTcId, parseCaseKey } from './ids.mjs';
import { proseErrors } from './prose.mjs';
import { check, checkHeader, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';
import { guidErrors, placeholderErrors } from './walk.mjs';

export const CASE_FIELD_PATHS = Object.freeze([
  'title', 'spec',
  'account.user', 'account.password', 'account.ciUser', 'account.webServerUser',
  'baseUrl', 'project.name', 'project.guid', 'object.name', 'object.guid', 'openUrl',
  'server.libraryVersion', 'server.iServerVersion', 'testRepo.repo', 'testRepo.commit',
  'actions', 'expected', 'actual',
]);

const at = (obj, path) => path.split('.').reduce((v, key) => (isObject(v) ? v[key] : undefined), obj);

const fieldErrors = (c) => CASE_FIELD_PATHS.flatMap((path) => validateField(at(c, path), path));

const passwordErrors = (c) => {
  const pw = c.account?.password;
  if (!isObject(pw) || isRedacted(pw)) return [];
  return check(pw.secret === true, 'account.password', 'must be marked secret: true');
};

const optionalText = (o, key) => (o[key] === undefined ? [] : check(isNonEmptyString(o[key]), key, 'must be a non-empty string when present'));

const identityErrors = (c) => {
  const jobLevel = isJobLevelTcId(c.tcId, c.job);
  const key = parseCaseKey(c.caseKey);
  const keyOk = key !== null && c.caseKey === `${key.adapter}:${c.job}:${c.tcId}`;
  const prefix = typeof c.caseId === 'string' && typeof c.caseKey === 'string' && c.caseId.endsWith(`:${c.caseKey}`)
    ? c.caseId.slice(0, -(c.caseKey.length + 1))
    : null;
  return [
    ...check(isNonEmptyString(c.job), 'job', 'must be a non-empty string'),
    ...check(isNonEmptyString(c.source), 'source', 'must be a non-empty string'),
    // SPEC D1: optional (runs before the pipeline profiles have neither): the view the job was read from and its pipeline.
    ...optionalText(c, 'view'),
    ...optionalText(c, 'pipeline'),
    ...check(isValidTcId(c.tcId) || jobLevel, 'tcId', 'must be a full TC id (no shorthand) or <job>#job'),
    ...check(keyOk, 'caseKey', 'must be <adapter>:<job>:<tcId>'),
    ...check(isValidRunId(prefix), 'caseId', 'must be <runId>:<caseKey>'),
  ];
};

const allResolved = (...fields) => fields.every(isResolved);

// openUrl is derived from baseUrl + project.guid + object.guid. Two
// exceptions are recorded as source spec:… (the helper call): a create-new path
// (no object; it still needs baseUrl and project.guid, conservative reading) and
// a custom app path `…app/config/<GUID>` (the app id is object.guid; the URL
// names no project, so it needs baseUrl and object.guid: SPEC-hand-check F1).
const CUSTOM_APP_PATH = /app\/config\/[0-9A-F]{32}$/i;

const specSourcedErrors = (c, baseUrl, projectGuid) => {
  if (CUSTOM_APP_PATH.test(String(c.openUrl.value))) {
    return check(allResolved(baseUrl, c.object?.guid), 'openUrl', 'a custom app path needs baseUrl and object.guid resolved');
  }
  return check(allResolved(baseUrl, projectGuid), 'openUrl', 'a create-new path needs baseUrl and project.guid resolved');
};

// A library-home open path (SPEC-hand-check F1h decisions 3 and b): the script opens the object by
// name from the Library home, or stays there, so the URL is the Library home itself and names no
// project or object.
const libraryHomeErrors = (c, baseUrl) =>
  check(isResolved(baseUrl) && c.openUrl.value === `${baseUrl.value}app`, 'openUrl', 'a library-home open URL must be baseUrl + "app"');

/** The open path of a script that stays on the Library home and opens no object (F1h decision b). */
export const STAYS_HOME_SOURCE = 'library-home (script stays on the Library home)';
const NOT_NEEDED_WHEN_STAYING = Object.freeze(['project.name', 'project.guid', 'object.name', 'object.guid']);

/** Field paths the case's open path does not need (not reported as unresolved): [] for any other path. */
export const fieldsNotNeeded = (c) => (c?.openUrl?.source === STAYS_HOME_SOURCE ? [...NOT_NEEDED_WHEN_STAYING] : []);

const openUrlErrors = (c) => {
  if (!isResolved(c.openUrl)) return [];
  const source = String(c.openUrl.source);
  const { baseUrl } = c;
  const projectGuid = c.project?.guid;
  if (source.startsWith('spec:')) return specSourcedErrors(c, baseUrl, projectGuid);
  if (source.startsWith('library-home ')) return libraryHomeErrors(c, baseUrl);
  if (!source.startsWith('derived:')) return ['openUrl.source: must be derived: or spec: (create-new path), or library-home'];
  return check(allResolved(baseUrl, projectGuid, c.object?.guid), 'openUrl',
    'resolved only when baseUrl, project.guid and object.guid are resolved');
};

const jobLevelErrors = (c) => {
  if (!isJobLevelTcId(c.tcId, c.job) || !isObject(c.decision)) return [];
  return check(JOB_LEVEL_CLASSES.includes(c.decision.class), 'decision.class', 'a job-level case must be NOT ASSESSED or ENV');
};

// Raw console-derived text (rendered escaped later) is exempt from the
// placeholder rule: `at <Jasmine>` and `UserContext.<anonymous>` are real frames.
// The rule covers what the review PRODUCES: Fields, prose, decision, evidence.
export const RAW_CONSOLE_KEYS = Object.freeze(['excerpt', 'attempts', 'signals']);

// A Field sourced from a console line is quoted console text too (e.g. `actual`), so it is exempt.
const isConsoleField = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.source === 'string' && v.source.startsWith('console:');

const withoutConsoleFields = (v) => {
  if (isConsoleField(v)) return null;
  if (Array.isArray(v)) return v.map(withoutConsoleFields);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, child]) => [k, withoutConsoleFields(child)]));
};

const producedValues = (c) =>
  withoutConsoleFields(Object.fromEntries(Object.entries(c).filter(([key]) => !RAW_CONSOLE_KEYS.includes(key))));

const attachmentErrors = (c) => [
  ...(c.decision === null ? [] : decisionErrors(c.decision, 'decision')),
  ...jobLevelErrors(c),
  ...(c.prose === null ? [] : proseErrors(c.prose, c, 'prose')),
  ...check(c.hand === null || isObject(c.hand), 'hand', 'must be an object or null'),
];

export const validateCase = (c) => {
  if (!isObject(c)) return notAnObject('case');
  return result([
    ...checkHeader(c, 'Case'),
    ...identityErrors(c),
    ...fieldErrors(c),
    ...passwordErrors(c),
    ...guidErrors(c),
    ...openUrlErrors(c),
    ...caseEvidenceErrors(c),
    ...attachmentErrors(c),
    ...placeholderErrors(producedValues(c)),
  ]);
};
