// Able to fail (SPEC-formal-records §4, SPEC-scorecard-formal-tab §2). Pure. One definition, shared with
// qa-test-plan's coverage gate (lib/formal/resultsTable.mjs featureRuleNames): a plan is able to fail when an
// able-to-fail run broke a feature rule, i.e. the run's featureRulesBroken (written by write-tlc-run.mjs: the broken
// rules that are not base cfg INVARIANTs) is not empty. A record older than that field falls back to the gate's own
// rule: its broken rules minus the base cfg INVARIANTs of its surface (surface rows, facts.baseRules). With no base
// rules to read, the outcome is pending, never a guess.

const names = (list) => (list ?? []).map((x) => (typeof x === 'string' ? x : x.name))

// surface rows → Map(surface id → Set of base rule names), for the surfaces whose base cfg was read.
export const baseRulesBySurface = (surfaceRows) => new Map(surfaceRows
  .filter((r) => Array.isArray(r.facts.baseRules)).map((r) => [r.facts.id, new Set(r.facts.baseRules)]))

// A run with no surface (a runs.jsonl pointer) takes the union of every known surface's base rules.
const baseRulesFor = (bases, surface) => {
  if (surface) return bases.get(surface) ?? null
  return bases.size ? new Set([...bases.values()].flatMap((set) => [...set])) : null
}

// → the feature rule names a run broke, or null when that is unknown.
export const featureRulesOfRun = (run, bases) => {
  if (Array.isArray(run.featureRulesBroken)) return names(run.featureRulesBroken)
  if (!Array.isArray(run.rulesBroken)) return null
  const base = baseRulesFor(bases, run.surface)
  return base ? names(run.rulesBroken).filter((name) => !base.has(name)) : null
}

// The same run seen twice: by its run.json path, else (a pointer with no path) by module, purpose and end.
const sameRun = (facts, pointer) => (pointer.run
  ? facts.run === pointer.run
  : facts.module === pointer.module && facts.purpose === pointer.purpose && facts.endedAt === pointer.endedAt)

const pointerRun = (p) => ({ run: p.run ?? null, module: p.module ?? null, purpose: p.purpose, endedAt: p.endedAt ?? null, surface: null, rulesBroken: p.rulesBroken ?? null, featureRulesBroken: p.featureRulesBroken ?? null })

// The plan's runs: its run.json rows, plus each runs.jsonl pointer with no run.json row read (a run in a custom out
// dir). run.json wins on the same run.
export const planRuns = (folder, tlcRows, indexedRuns = []) => {
  const read = tlcRows.filter((r) => r.facts.folder === folder).map((r) => r.facts)
  return [...read, ...indexedRuns.filter((p) => !read.some((f) => sameRun(f, p))).map(pointerRun)]
}

const codeOf = (atf, perRun, rules) => {
  if (!atf.length) return 'no-able-to-fail-run'
  if (rules.length) return 'broke-feature-rule'
  if (perRun.some((x) => x === null)) return 'base-rules-unknown'
  return atf.some((r) => names(r.rulesBroken).length) ? 'broke-only-base-rules' : 'broke-nothing'
}

const HITS = Object.freeze({ 'broke-feature-rule': true, 'base-rules-unknown': null })

// → { hit (true | false | null pending), code, rules (the feature rules broken) }.
export const ableToFailOf = ({ folder, tlcRows, indexedRuns = [], bases = new Map() }) => {
  const atf = planRuns(folder, tlcRows, indexedRuns).filter((r) => r.purpose === 'able-to-fail')
  const perRun = atf.map((r) => featureRulesOfRun(r, bases))
  const rules = [...new Set(perRun.flatMap((x) => x ?? []))]
  const code = codeOf(atf, perRun, rules)
  return { hit: code in HITS ? HITS[code] : false, code, rules }
}
