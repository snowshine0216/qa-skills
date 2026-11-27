// qa-test-explore-run/v1: the summary.json of one qa-test-explore invocation, its validator, the safety stop rule
// and the confirmed candidates. Pure.
import { countOrNull, isCount, isExit, isoOrNull, problemsOf, relativeOrNull } from '../../../qa-test-plan/scripts/lib/formal/schemas.mjs';

export const RUN_SCHEMA = 'qa-test-explore-run/v1';
export const GATES = Object.freeze(['pass', 'allowed-bypass']);
export const KNOWN_KINDS = Object.freeze(['defect', 'noise', 'tool']);
export const STATUSES = Object.freeze(['ok', 'invalid', 'stopped']);
export const CONFIRMED = 'CONFIRMED (auto-reduced)';
export const LABELS = Object.freeze([CONFIRMED, 'NOT_CONFIRMED (auto-reduced)', 'NOT_CONFIRMED (window)', 'INCONCLUSIVE']);

const copyList = list => (list ?? []).map(item => ({ ...item }));

export function buildRecord(parts) {
  return Object.freeze({
    schema: RUN_SCHEMA, runId: parts.runId, key: parts.key ?? null,
    startedAt: parts.startedAt ?? null, endedAt: parts.endedAt ?? null,
    inputs: { ...parts.inputs }, account: { ...parts.account, bypass: [...(parts.account?.bypass ?? [])] },
    profile: { ...parts.profile }, save: parts.save,
    runs: copyList(parts.runs), classes: copyList(parts.classes), replays: copyList(parts.replays), deferred: copyList(parts.deferred),
    liveMinutes: parts.liveMinutes, agentCostUsd: parts.agentCostUsd ?? null,
    safety: { ...parts.safety }, status: parts.status, stopReason: parts.stopReason ?? null,
    postflightErrors: [...(parts.postflightErrors ?? [])],
  });
}

// The safety checks in order: field, clean test, failure sentence. A null (unknown) value is a failure.
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;
const SAFETY_CHECKS = Object.freeze([
  ['changedOutsideRunFolder', v => v === 0, v => `${plural(v, 'object')} changed outside the run folder`],
  ['inventoryIdentical', v => v === true, () => 'inventory outside the run folder changed'],
  ['runFolderDeleted', v => v === true, () => 'run folder not deleted'],
  ['sessionsLeft', v => v === 0, v => `${plural(v, 'session')} left open`],
  ['chromeLeft', v => v === false, () => 'Chrome left running'],
  ['passwordHits', v => v === 0, v => plural(v, 'password hit')],
]);

export function stopReasonOf(safety) {
  const failed = SAFETY_CHECKS.find(([field, clean]) => !clean(safety?.[field]));
  if (!failed) return null;
  const [field, , sentence] = failed;
  const value = safety?.[field];
  return value === null || value === undefined ? `not checked: ${field}` : sentence(value);
}

const text = v => typeof v === 'string' && v.trim() !== '';
const textOrNull = v => v === null || typeof v === 'string';
const hex32 = v => typeof v === 'string' && /^[0-9A-Fa-f]{32}$/.test(v);
const minutes = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const boolOrNull = v => v === null || typeof v === 'boolean';
const list = v => (Array.isArray(v) ? v : []);
const allGood = (v, good) => Array.isArray(v) && v.every(good);

const goodAccount = a => text(a?.prefix) && GATES.includes(a.gate) && allGood(a.bypass, isCount);
const goodRun = r => isCount(r?.n) && hex32(r.objectId) && (r.copyId === null || hex32(r.copyId)) && minutes(r.minutes)
  && relativeOrNull(r.outDir) && isExit(r.exit) && textOrNull(r.stop) && isCount(r.classes);
const goodKnown = k => k === null || (text(k?.id) && KNOWN_KINDS.includes(k.kind) && textOrNull(k.ref));
const goodClass = c => text(c?.id) && text(c.property) && textOrNull(c.item) && isCount(c.run) && isCount(c.first) && goodKnown(c.known);
const goodReplay = r => text(r?.classId) && LABELS.includes(r.label) && relativeOrNull(r.outDir) && minutes(r.minutes)
  && (r.reason === undefined || textOrNull(r.reason));
const goodDeferred = d => text(d?.classId) && text(d.reason);
const goodSafety = s => GATES.includes(s?.gate) && countOrNull(s.changedOutsideRunFolder) && boolOrNull(s.inventoryIdentical)
  && boolOrNull(s.runFolderDeleted) && countOrNull(s.sessionsLeft) && boolOrNull(s.chromeLeft)
  && countOrNull(s.passwordHits) && isCount(s.emptyPasswordAccounts);

function fieldChecks(r) {
  const inputs = r?.inputs ?? {};
  return [
    [r?.schema === RUN_SCHEMA, `schema must be ${RUN_SCHEMA}`],
    [text(r?.runId), 'runId must be text'],
    [r?.key === null || text(r?.key), 'key must be text or null'],
    [isoOrNull(r?.startedAt) && isoOrNull(r?.endedAt), 'startedAt and endedAt must be ISO UTC times or null'],
    [['run', 'flags'].includes(inputs.source), 'inputs.source must be run or flags'],
    [relativeOrNull(inputs.runDir), 'inputs.runDir must be a relative path or null'],
    [text(inputs.envId), 'inputs.envId must be text'],
    [textOrNull(inputs.envUrl) && textOrNull(inputs.build), 'inputs.envUrl and inputs.build must be text or null'],
    [inputs.projectId === null || hex32(inputs.projectId), 'inputs.projectId must be a 32-hex id or null'],
    [goodAccount(r?.account), 'account must be { prefix, gate: pass|allowed-bypass, bypass: [privilege numbers] }'],
    [r?.profile?.surface === 'report-editor' && text(r?.profile?.version), 'profile must be { surface: report-editor, version }'],
    [typeof r?.save === 'boolean', 'save must be true or false'],
    [allGood(r?.runs, goodRun), 'runs has a bad entry'],
    [allGood(r?.classes, goodClass), 'classes has a bad entry'],
    [allGood(r?.replays, goodReplay), 'replays has a bad entry'],
    [allGood(r?.deferred, goodDeferred), 'deferred has a bad entry'],
    [minutes(r?.liveMinutes), 'liveMinutes must be a number >= 0'],
    [r?.agentCostUsd === null || minutes(r?.agentCostUsd), 'agentCostUsd must be a number >= 0 or null'],
    [goodSafety(r?.safety), 'safety has a bad field'],
    [STATUSES.includes(r?.status), 'status must be ok, invalid or stopped'],
    [textOrNull(r?.stopReason), 'stopReason must be text or null'],
    // Optional: records written before the field existed leave it out.
    [r?.postflightErrors === undefined || allGood(r.postflightErrors, text), 'postflightErrors must be a list of text'],
  ];
}

function classChecks(r) {
  const byId = new Map(list(r?.classes).map(c => [c?.id, c]));
  const exists = (kind, id) => [byId.has(id), `${kind} classId ${id} is not a class`];
  const unknown = id => [!byId.has(id) || byId.get(id)?.known === null, `replay of known class ${id}`];
  return [
    ...list(r?.replays).flatMap(rp => [exists('replay', rp?.classId), unknown(rp?.classId)]),
    ...list(r?.deferred).map(d => exists('deferred', d?.classId)),
  ];
}

function statusChecks(r) {
  const reason = stopReasonOf(r?.safety);
  return [
    [r?.safety?.gate === r?.account?.gate, 'safety.gate must equal account.gate'],
    [r?.status !== 'stopped' || text(r?.stopReason), 'status stopped needs a stopReason'],
    [r?.status !== 'ok' || reason === null, `status ok needs clean safety: ${reason}`],
  ];
}

export const validateRecord = record => problemsOf([...fieldChecks(record), ...classChecks(record), ...statusChecks(record)]);

// The replays the gate confirmed, each with its class's property and item: the owner's triage list.
export function candidatesOf(record) {
  const byId = new Map(list(record?.classes).map(c => [c.id, c]));
  return list(record?.replays)
    .filter(r => r.label === CONFIRMED)
    .map(r => ({ ...r, property: byId.get(r.classId)?.property ?? null, item: byId.get(r.classId)?.item ?? null }));
}
