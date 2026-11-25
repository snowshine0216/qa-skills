// formal-decisions/v1: the decision table of an assumption sweep (assumption-sweep.mjs). Pure.
// Each combination of switch answers lists the rules TLC found broken, split three ways: a REACH_* target (meant to
// break: the shortest path to a combination), a base rule (an INVARIANT of the surface's base cfg) or a feature
// rule (every other broken invariant, as tlcRunRecord.mjs featureRulesOf reads it). A reach target that no longer
// breaks is unreachable under those answers: a signal too. vsDefault compares a combination with the default one:
// rules newly broken or no longer broken, reach targets newly unreachable, and shortest paths that changed length.
export const DECISIONS_SCHEMA = 'formal-decisions/v1';

const isReach = name => name.startsWith('REACH_');

export function classifyBreaks({ breaks, deadlock, invariants, baseRules }) {
  const base = new Set(baseRules);
  const broken = new Set(breaks.map(b => b.name));
  return {
    featureRulesBroken: breaks.filter(b => !isReach(b.name) && !base.has(b.name)),
    baseRulesBroken: breaks.filter(b => !isReach(b.name) && base.has(b.name)),
    reach: breaks.filter(b => isReach(b.name)),
    reachUnreachable: invariants.filter(name => isReach(name) && !broken.has(name)),
    deadlock: deadlock === null || deadlock === undefined ? null : { steps: deadlock },
  };
}

const brokenNames = c => [...c.featureRulesBroken, ...c.baseRulesBroken].map(b => b.name)
  .concat(c.deadlock ? ['deadlock'] : []);
const minus = (left, right) => left.filter(name => !right.includes(name));
const allBreaks = c => [...c.featureRulesBroken, ...c.baseRulesBroken, ...c.reach];

// The breaks in both combinations whose shortest path has another length.
function pathChanged(combination, base) {
  const before = new Map(allBreaks(base).map(b => [b.name, b.steps]));
  return allBreaks(combination).filter(b => before.has(b.name) && before.get(b.name) !== b.steps)
    .map(b => ({ name: b.name, from: before.get(b.name), to: b.steps }));
}

function vsDefault(combination, base) {
  return {
    newlyBroken: minus(brokenNames(combination), brokenNames(base)),
    noLongerBroken: minus(brokenNames(base), brokenNames(combination)),
    newlyUnreachable: minus(combination.reachUnreachable, base.reachUnreachable),
    pathChanged: pathChanged(combination, base),
  };
}

const answersOf = (switches, assignment) => Object.fromEntries(switches.map(s => [s.id, assignment[s.name]]));
const sameAs = (assignment, defaults) => Object.keys(defaults).every(name => assignment[name] === defaults[name]);

function combinationOf(result, context) {
  const { switches, defaults, invariants, baseRules } = context;
  return {
    answers: answersOf(switches, result.assignment),
    isDefault: sameAs(result.assignment, defaults),
    ...classifyBreaks({ breaks: result.breaks, deadlock: result.deadlock, invariants, baseRules }),
    tlcRuns: result.tlcRuns, distinctStates: result.distinctStates, wallMs: result.wallMs,
  };
}

// results: one per combination, the default first ({ assignment, breaks, deadlock, tlcRuns, distinctStates, wallMs }).
export function decisionsRecord({ at, module, cfg, switches, defaults, only, invariants, baseRules, sweepDir, results }) {
  const combos = results.map(result => combinationOf(result, { switches, defaults, invariants, baseRules }));
  const base = combos.find(c => c.isDefault) ?? combos[0];
  return Object.freeze({
    schema: DECISIONS_SCHEMA, at, module, cfg, only: only ?? null, sweepDir: sweepDir ?? null,
    switches: switches.map(s => ({ ...s, default: defaults[s.name], swept: !only || only.includes(s.id) })),
    combinations: combos.map(c => ({ ...c, vsDefault: vsDefault(c, base) })),
  });
}

export const changes = c => Object.values(c.vsDefault).some(list => list.length > 0);

// The combination whose answers equal the default except for question id (null when the sweep has none).
export function flipOf(record, id) {
  const base = record.combinations.find(c => c.isDefault);
  if (!base) return null;
  return record.combinations.find(c => Object.entries(c.answers)
    .every(([q, value]) => (q === id ? value !== base.answers[q] : value === base.answers[q]))) ?? null;
}

// The swept switches whose answer alone (the others at the default) changes no rule result.
export function flatSwitches(record) {
  return record.switches.filter(s => s.swept).filter(s => {
    const flip = flipOf(record, s.id);
    return flip !== null && !changes(flip);
  }).map(s => s.id);
}

export function decisionsSummary(record, { wallMs, files }) {
  return {
    ok: true, module: record.module, swept: record.switches.filter(s => s.swept).map(s => s.id),
    combinations: record.combinations.length, changed: record.combinations.filter(changes).length, wallMs, files,
  };
}
