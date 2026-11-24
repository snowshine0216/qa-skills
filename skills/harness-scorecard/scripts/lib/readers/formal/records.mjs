// The formal records the tools write (SPEC-formal-records §1, §3, §5) → row facts. Pure. Unknown stays
// null, never 0; a record that breaks its schema returns { problems } and no facts, so the reader
// quarantines it instead of guessing.
import { scrubText } from '../../../../../qa-test-plan/scripts/lib/formal/scrub.mjs'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isCount = (v) => Number.isSafeInteger(v) && v >= 0
const countOrNull = (v) => v === null || isCount(v)
const textOrNull = (v) => v === null || (typeof v === 'string' && v.trim() !== '')
const instantOrNull = (v) => v === null || (typeof v === 'string' && !Number.isNaN(Date.parse(v)))
const nullable = (v) => (v === undefined ? null : v)

const PURPOSES = ['check', 'able-to-fail', 'base']
export const TRIAGES = Object.freeze(['real', 'noise', 'tool', 'lead', 'untriaged'])

// <feature-dir> → the plan folder: the segment after output/qa-test-plan/ (the plan root), else the last one.
// Never a path.
export const folderOfFeatureDir = (featureDir) => {
  if (typeof featureDir !== 'string' || !featureDir.trim()) return null
  const parts = featureDir.split(/[\\/]/).filter(Boolean)
  const at = parts.findIndex((part, i) => part === 'output' && parts[i + 1] === 'qa-test-plan')
  return (at >= 0 ? parts[at + 2] : parts.at(-1)) ?? null
}

const isNamedSteps = (list) => Array.isArray(list) && list.every((x) => isObject(x) && typeof x.name === 'string' && x.name && countOrNull(nullable(x.steps)))
const namedSteps = (list) => list.map((x) => ({ name: x.name, steps: nullable(x.steps) }))

// [field, test, message]: one check per field; a failed check is one problem line.
const problemsOf = (record, checks) => checks.filter(([field, ok]) => !ok(nullable(record[field]), record)).map(([field, , message]) => `${field}: ${message}`)
const counts = (fields) => fields.map((f) => [f, countOrNull, 'not a count or null'])
const instants = (fields) => fields.map((f) => [f, instantOrNull, 'not an instant or null'])

const checked = (record, schema, checks, build) => {
  if (!isObject(record)) return { problems: ['record: not an object'] }
  if (record.schema !== schema) return { problems: [`schema: expected ${schema}`] }
  const problems = problemsOf(record, checks)
  return problems.length ? { problems } : { facts: build(record) }
}

const TLC_CHECKS = [
  ['module', (v) => typeof v === 'string' && v !== '', 'required'],
  ['surface', textOrNull, 'not text or null'],
  ['cfg', textOrNull, 'not text or null'],
  ['purpose', (v) => PURPOSES.includes(v), 'not check, able-to-fail or base'],
  ['featureDir', textOrNull, 'not text or null'],
  ...instants(['startedAt', 'endedAt']),
  ...counts(['wallMs', 'statesGenerated', 'distinctStates', 'depth']),
  ['exit', (v) => v === null || Number.isSafeInteger(v), 'not an integer or null'],
  ['rulesHeld', (v) => v === null || (Array.isArray(v) && v.every((x) => typeof x === 'string')), 'not a list of names'],
  ['rulesBroken', (v) => v === null || isNamedSteps(v), 'not [{ name, steps }]'],
  ['reach', (v) => v === null || isNamedSteps(v), 'not [{ name, steps }]'],
  ['deadlock', (v) => v === null || typeof v === 'boolean', 'not true, false or null'],
  ['countsReason', textOrNull, 'not text or null'],
  ['rulesNotChecked', (v) => v === null || (Array.isArray(v) && v.every((x) => typeof x === 'string')), 'not a list of names'],
  // Additive (formal-tlc-run/v1): the broken rules that are not base cfg INVARIANTs; absent in older records.
  ['featureRulesBroken', (v) => v === null || isNamedSteps(v), 'not [{ name, steps }] or null'],
]

export const tlcRunFacts = (record) => checked(record, 'formal-tlc-run/v1', TLC_CHECKS, (r) => ({
  kind: 'tlc-run', surface: nullable(r.surface), module: r.module, cfg: nullable(r.cfg), purpose: r.purpose, folder: folderOfFeatureDir(r.featureDir),
  startedAt: nullable(r.startedAt), endedAt: nullable(r.endedAt), wallMs: nullable(r.wallMs), exit: nullable(r.exit),
  statesGenerated: nullable(r.statesGenerated), distinctStates: nullable(r.distinctStates), depth: nullable(r.depth),
  rulesHeld: r.rulesHeld ?? null, rulesBroken: r.rulesBroken ? namedSteps(r.rulesBroken) : null, reach: r.reach ? namedSteps(r.reach) : null, deadlock: nullable(r.deadlock),
  countsReason: nullable(r.countsReason), rulesNotChecked: r.rulesNotChecked ?? null,
  featureRulesBroken: r.featureRulesBroken ? namedSteps(r.featureRulesBroken) : null,
}))

const COVERAGE_CHECKS = [
  ['at', instantOrNull, 'not an instant or null'],
  ...counts(['wallMs', 'graphStates', 'arrows', 'covered', 'notTested', 'unmapped']),
  ['covered', (v, r) => v === null || !isCount(r.arrows) || v <= r.arrows, 'more than arrows'],
  ['casesUsed', (v) => v === null || (Array.isArray(v) && v.every((x) => typeof x === 'string')), 'not a list of case ids'],
  ['exit', (v) => v === null || Number.isSafeInteger(v), 'not an integer or null'],
]

export const coverageFacts = (record, folder) => checked(record, 'formal-coverage/v1', COVERAGE_CHECKS, (r) => ({
  kind: 'coverage', folder, at: nullable(r.at), wallMs: nullable(r.wallMs), graphStates: nullable(r.graphStates),
  arrows: nullable(r.arrows), covered: nullable(r.covered), notTested: nullable(r.notTested), unmapped: nullable(r.unmapped),
  casesUsed: Array.isArray(r.casesUsed) ? r.casesUsed.length : null, exit: nullable(r.exit),
}))

// onsets: how many times the property started failing in the run (a count, or null when unknown).
const isViolation = (v) => isObject(v) && typeof v.property === 'string' && v.property !== '' && typeof v.userVisible === 'boolean' && countOrNull(nullable(v.onsets))
const isReplay = (v) => v === null || (isObject(v) && isCount(v.attempts) && isCount(v.reproduced) && v.reproduced <= v.attempts)

const PBT_CHECKS = [
  ['surface', textOrNull, 'not text or null'],
  ['target', textOrNull, 'not text or null'],
  ['featureKey', textOrNull, 'not text or null'],
  ...instants(['startedAt', 'endedAt']),
  ...counts(['wallMs']),
  ['stop', textOrNull, 'not text or null'],
  ['actions', (v) => isObject(v) && countOrNull(nullable(v.clicks)) && countOrNull(nullable(v.inputs)), 'not { clicks, inputs }'],
  ['violations', (v) => Array.isArray(v) && v.every(isViolation), 'not [{ property, userVisible, onsets, triage }]'],
  ['violations', (v) => !Array.isArray(v) || v.every((x) => TRIAGES.includes(x?.triage)), 'triage not real, noise, tool, lead or untriaged'],
  ['replay', isReplay, 'not { attempts, reproduced } or null'],
  ['verdict', (v) => v === null || TRIAGES.includes(v), 'not real, noise, tool, lead or untriaged'],
]

const violationFacts = (v) => ({ property: v.property, userVisible: v.userVisible, onsets: nullable(v.onsets), triage: v.triage })

// stop and target are free text: scrubbed again with the producer's own scrubText (second line of defence).
export const pbtFacts = (record, run) => checked(record, 'formal-pbt-run/v1', PBT_CHECKS, (r) => ({
  kind: 'pbt-run', run, surface: nullable(r.surface), target: scrubText(nullable(r.target)), featureKey: nullable(r.featureKey),
  startedAt: nullable(r.startedAt), endedAt: nullable(r.endedAt), wallMs: nullable(r.wallMs), stop: scrubText(nullable(r.stop)),
  clicks: nullable(r.actions.clicks), inputs: nullable(r.actions.inputs), violations: r.violations.map(violationFacts),
  replay: r.replay ? { attempts: r.replay.attempts, reproduced: r.replay.reproduced } : null, verdict: nullable(r.verdict),
}))

// A runs.jsonl line (formal-tlc-run-pointer/v1) → what the plan needs: which run (to merge with run.json rows),
// purpose, end, exit, the broken rules and the feature rules among them (null in a line older than that field).
const POINTER_CHECKS = [
  ['run', textOrNull, 'not text or null'],
  ['purpose', (v) => PURPOSES.includes(v), 'not check, able-to-fail or base'],
  ['endedAt', instantOrNull, 'not an instant or null'],
  ['rulesBroken', (v) => v === null || isNamedSteps(v), 'not [{ name, steps }]'],
  ['featureRulesBroken', (v) => v === null || isNamedSteps(v), 'not [{ name, steps }] or null'],
]

const namesOrNull = (list) => (list ? list.map((b) => b.name) : null)

export const pointerFacts = (record) => checked(record, 'formal-tlc-run-pointer/v1', POINTER_CHECKS, (r) => ({
  run: nullable(r.run), module: typeof r.module === 'string' ? r.module : null, purpose: r.purpose, endedAt: nullable(r.endedAt), exit: nullable(r.exit),
  rulesBroken: namesOrNull(r.rulesBroken), featureRulesBroken: namesOrNull(r.featureRulesBroken),
}))
