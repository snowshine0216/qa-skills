// validatePacket (HandoffPacket) and validateApproval (Approval). Pure.
// Clarified in T15: a packet may carry its `runId` (then every caseId must belong to it), and
// an approval may carry `cluster` (an explicit `--cluster` approval records it on each caseId).
// A packet is public: no field may carry `secret: true`.
// SPEC-hand-check F1 shape (b): a qa-test packet may carry `setup` / `cleanup` steps, the script's
// own REST setup ({ recipe, args, source }) that hand-setup.sh runs from its closed registry.
import { isKnownSource } from './field.mjs';
import { parseCaseKey, parseRunId } from './ids.mjs';
import { proseErrors } from './prose.mjs';
import { secretPaths } from './redact.mjs';
import { check, checkEnum, checkHeader, isIsoUtc, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';

export const HANDOFF_TARGETS = Object.freeze(['qa-test', 'diagnose', 'fix', 'jira']);
export const GATE_REQUIREMENTS = Object.freeze(['hand-product', 'owner-approval']);
// SPEC-actions F3: `fix` approves one case for a script fix (session D in approved-draft mode).
export const APPROVAL_FOR = Object.freeze(['diagnose', 'jira', 'hand-action', 'fix']);
export const FIX_MODES = Object.freeze(['plan-only', 'approved-draft']);

// caseId = <profile>:<date>[-n]:<adapter>:<job>:<tcId>; the runId is its first two parts.
export const runIdOfCaseId = (id) => {
  if (typeof id !== 'string') return null;
  const parts = id.split(':');
  const run = parts.slice(0, 2).join(':');
  if (parts.length < 5 || !parseRunId(run) || !parseCaseKey(parts.slice(2).join(':'))) return null;
  return run;
};

const isStringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

const caseIdsErrors = (p) => {
  if (!Array.isArray(p.caseIds) || p.caseIds.length === 0) return ['caseIds: must be a non-empty array'];
  const shape = p.caseIds.flatMap((id, i) => check(runIdOfCaseId(id) !== null, `caseIds[${i}]`, 'must be a caseId'));
  const unique = check(new Set(p.caseIds).size === p.caseIds.length, 'caseIds', 'must not repeat a caseId');
  const runs = typeof p.runId === 'string'
    ? p.caseIds.flatMap((id, i) => check(runIdOfCaseId(id) === null || runIdOfCaseId(id) === p.runId, `caseIds[${i}]`, `must belong to run ${p.runId}`))
    : [];
  return [...shape, ...unique, ...runs];
};

const gateErrors = (gate) => {
  if (!isObject(gate)) return ['gate: must be { required, satisfied }'];
  const listed = (key) => (isStringList(gate[key]) ? gate[key].flatMap((g, i) => checkEnum(g, GATE_REQUIREMENTS, `gate.${key}[${i}]`)) : [`gate.${key}: must be an array`]);
  const subset = isStringList(gate.required) && isStringList(gate.satisfied)
    ? check(gate.satisfied.every((g) => gate.required.includes(g)), 'gate.satisfied', 'must be a subset of gate.required')
    : [];
  return [...listed('required'), ...listed('satisfied'), ...subset];
};

const permissionErrors = (list) => {
  if (!Array.isArray(list)) return ['needsPermission: must be an array'];
  return list.flatMap((n, i) => {
    const path = `needsPermission[${i}]`;
    if (!isObject(n)) return [`${path}: must be { step, action }`];
    return [
      ...check(Number.isInteger(n.step) && n.step > 0, `${path}.step`, 'must be a positive integer'),
      ...check(isNonEmptyString(n.action), `${path}.action`, 'must be a non-empty string'),
    ];
  });
};

const stepErrors = (list, key) => {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return [`${key}: must be an array of { recipe, args, source } when present`];
  return list.flatMap((step, i) => {
    const path = `${key}[${i}]`;
    if (!isObject(step)) return [`${path}: must be { recipe, args, source }`];
    return [
      ...check(isNonEmptyString(step.recipe), `${path}.recipe`, 'must be a non-empty string'),
      ...check(isObject(step.args), `${path}.args`, 'must be an object'),
      ...check(isKnownSource(step.source), `${path}.source`, 'must be a known source (spec:…)'),
    ];
  });
};

const modeErrors = (p) => (p.target === 'fix'
  ? checkEnum(p.mode, FIX_MODES, 'mode')
  : check(p.mode === null, 'mode', 'must be null unless target is fix'));

const packetErrors = (p) => [
  ...checkHeader(p, 'HandoffPacket'),
  ...check(p.runId === undefined || parseRunId(p.runId) !== null, 'runId', 'must be a runId when present'),
  ...checkEnum(p.target, HANDOFF_TARGETS, 'target'),
  ...caseIdsErrors(p),
  ...check(Array.isArray(p.caseIds) && p.caseIds.includes(p.representative), 'representative', 'must be one of caseIds'),
  ...gateErrors(p.gate),
  ...check(isStringList(p.allowedActions), 'allowedActions', 'must be an array of strings'),
  ...permissionErrors(p.needsPermission),
  ...modeErrors(p),
  ...stepErrors(p.setup, 'setup'),
  ...stepErrors(p.cleanup, 'cleanup'),
  ...proseErrors(p.body, null, 'body'),
  ...check(isIsoUtc(p.createdAt), 'createdAt', 'must be ISO-8601 UTC'),
  ...secretPaths(p).map((path) => `(public): ${path} is secret; a packet must be the public form`),
];

export const validatePacket = (p) => (isObject(p) ? result(packetErrors(p)) : notAnObject('packet'));

const approvalErrors = (a) => [
  ...checkHeader(a, 'Approval'),
  ...check(runIdOfCaseId(a.caseId) !== null, 'caseId', 'must be a caseId'),
  ...checkEnum(a.for, APPROVAL_FOR, 'for'),
  ...check(isNonEmptyString(a.note), 'note', "must be the owner's own words"),
  ...check(isIsoUtc(a.approvedAt), 'approvedAt', 'must be ISO-8601 UTC'),
  ...check(a.by === 'owner', 'by', 'must be "owner"'),
  ...check(a.cluster === undefined || isNonEmptyString(a.cluster), 'cluster', 'must be a non-empty string when present'),
  ...check(a.minutes === undefined || (typeof a.minutes === 'number' && Number.isFinite(a.minutes) && a.minutes >= 0), 'minutes', 'must be a non-negative number when present'),
];

export const validateApproval = (a) => (isObject(a) ? result(approvalErrors(a)) : notAnObject('approval'));
