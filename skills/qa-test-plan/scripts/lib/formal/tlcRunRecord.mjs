// formal-tlc-run/v1: what one run-feature.sh run explored and what broke, and its formal-tlc-run-pointer/v1 line
// for <feature-dir>/formal/runs.jsonl. Pure. Unknown is null, never 0.
//
// A report's breaks split three ways: the deadlock check (NoDeadlock, or CHECK_DEADLOCK when a module names an
// invariant NoDeadlock) goes to `deadlock`; a REACH_* target (an INVARIANT written as "never reaches X", report-editor
// README step 10) goes to `reach`; every other break is a broken rule.
import {
  PURPOSES, TLC_RUN, TLC_RUN_POINTER, countOrNull, isExit, isoOrNull, problemsOf, relativeOrNull, ruleNames, ruleSteps,
} from './schemas.mjs';

const DEADLOCK = new Set(['NoDeadlock', 'CHECK_DEADLOCK']);
const isReach = name => name.startsWith('REACH_');
const iso = ms => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const notDeadlock = name => !DEADLOCK.has(name);

function deadlockOf({ breaks, held }) {
  if (breaks === null) return null;
  if (breaks.some(b => DEADLOCK.has(b.name))) return true;
  return held.some(name => DEADLOCK.has(name)) ? false : null;
}

function rulesOf(report) {
  if (report.breaks === null) return { rulesHeld: null, rulesBroken: null, reach: null, deadlock: null, rulesNotChecked: null };
  const breaks = report.breaks.filter(b => notDeadlock(b.name));
  return {
    rulesHeld: report.held.filter(notDeadlock),
    rulesBroken: breaks.filter(b => !isReach(b.name)),
    reach: breaks.filter(b => isReach(b.name)),
    deadlock: deadlockOf(report),
    rulesNotChecked: report.notChecked.filter(notDeadlock),
  };
}

// The one definition of a feature rule: a broken rule that is not one of the surface's base cfg INVARIANTs
// (baseRules.mjs). Null when either side is unknown, never a guess. The coverage gate (resultsTable.mjs) and the
// scorecard (harness-scorecard metrics/formal.mjs) both read it from the record.
export function featureRulesOf(rulesBroken, baseRules) {
  if (!Array.isArray(rulesBroken) || !Array.isArray(baseRules)) return null;
  const base = new Set(baseRules);
  return rulesBroken.filter(rule => !base.has(rule.name));
}

// tlcOut: parseTlcOut's result; report: parseReport's result; clocks in epoch ms (null when unknown);
// baseRules: the base cfg's INVARIANT names, or null when the base cfg could not be read.
export function buildTlcRun({ surface, module, cfg, purpose, featureDir, startedAtMs, endedAtMs, exit, tlcOut, report, baseRules = null }) {
  const known = Number.isFinite(startedAtMs) && Number.isFinite(endedAtMs);
  const rules = rulesOf(report);
  return Object.freeze({
    schema: TLC_RUN,
    surface, module, cfg, purpose, featureDir: featureDir ?? null,
    startedAt: iso(startedAtMs), endedAt: iso(endedAtMs), wallMs: known ? endedAtMs - startedAtMs : null, exit,
    statesGenerated: tlcOut.statesGenerated, distinctStates: tlcOut.distinctStates, depth: tlcOut.depth,
    countsReason: tlcOut.reason,
    ...rules,
    featureRulesBroken: featureRulesOf(rules.rulesBroken, baseRules),
  });
}

const FEATURE_RULES = 'featureRulesBroken must list rules with steps, or be null';

const text = value => typeof value === 'string' && value.trim() !== '';

export function validateTlcRun(record) {
  return problemsOf([
    [record?.schema === TLC_RUN, `schema must be ${TLC_RUN}`],
    [text(record.surface) && text(record.module) && text(record.cfg), 'surface, module and cfg must be named'],
    [PURPOSES.includes(record.purpose), 'purpose must be check, able-to-fail or base'],
    [relativeOrNull(record.featureDir), 'featureDir must be relative or null'],
    [isoOrNull(record.startedAt) && isoOrNull(record.endedAt), 'startedAt and endedAt must be ISO times or null'],
    [countOrNull(record.wallMs), 'wallMs must be a count or null'],
    [isExit(record.exit), 'exit must be an integer or null'],
    [countOrNull(record.statesGenerated), 'statesGenerated must be a count or null'],
    [countOrNull(record.distinctStates), 'distinctStates must be a count or null'],
    [countOrNull(record.depth), 'depth must be a count or null'],
    [ruleNames(record.rulesHeld) && ruleNames(record.rulesNotChecked), 'rulesHeld and rulesNotChecked must list rule names'],
    [ruleSteps(record.rulesBroken), 'rulesBroken has a bad entry'],
    [ruleSteps(record.reach), 'reach has a bad entry'],
    [[true, false, null].includes(record.deadlock), 'deadlock must be true, false or null'],
    [record.featureRulesBroken !== undefined && ruleSteps(record.featureRulesBroken), FEATURE_RULES],
  ]);
}

// The runs.jsonl line: where the run is (relative to the main checkout, or null) and what the coverage check needs.
export function tlcRunPointer(record, run) {
  const { purpose, module, cfg, endedAt, exit, rulesBroken, featureRulesBroken, reach, deadlock } = record;
  return Object.freeze({
    schema: TLC_RUN_POINTER, run: run ?? null, purpose, module, cfg, endedAt, exit, rulesBroken, featureRulesBroken, reach, deadlock,
  });
}

export function validateTlcRunPointer(pointer) {
  return problemsOf([
    [pointer?.schema === TLC_RUN_POINTER, `schema must be ${TLC_RUN_POINTER}`],
    [relativeOrNull(pointer.run), 'run must be relative or null'],
    [PURPOSES.includes(pointer.purpose), 'purpose must be check, able-to-fail or base'],
    [isoOrNull(pointer.endedAt) && isExit(pointer.exit), 'endedAt and exit must be an ISO time and an integer, or null'],
    [ruleSteps(pointer.rulesBroken) && ruleSteps(pointer.reach), 'rulesBroken and reach must list rules with steps'],
    [[true, false, null].includes(pointer.deadlock), 'deadlock must be true, false or null'],
    // Additive: a line written before the field existed has none.
    [pointer.featureRulesBroken === undefined || ruleSteps(pointer.featureRulesBroken), FEATURE_RULES],
  ]);
}
