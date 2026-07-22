// Pure partition of parsed test_progress scenarios into the executable set and the
// genuinely-empty set — the Stage-6 dispatch eligibility rule, extracted so it is
// unit-testable without the runExecution subprocess.
//
// A non-skipped unit is EXECUTABLE if it carries ANY of:
//   - `steps`        (v1 units)
//   - `checks`       (v2 check-bearing units — Iterates)
//   - `setup_steps`  (v2 setup-only units)
// The last term is the fix for #1 (BCIN-8171): before it, a v2 unit with `setup_steps`
// but no `Iterates:` checks resolved to steps=[] & checks=[] and was silently dropped,
// so a run declared "execution complete" after only the check-bearing units (37 of 59
// units excluded on that run). Adding `setup_steps` is additive — v1 units never carry
// `checks`/`setup_steps` (only `buildScenarioV2` sets them), so a v1 document's
// executable set is byte-identical.
//
// A non-skipped unit carrying NONE of the three is returned in `empty` so the caller can
// warn loudly (naming the ids) rather than dropping it without a trace. `skipped` units
// are intentional and appear in neither set.
export function partitionExecutableScenarios(scenarios) {
  const nonSkipped = (scenarios || []).filter((s) => s.status !== 'skipped')
  const isExecutable = (s) =>
    (s.steps || []).length > 0
    || (s.checks || []).length > 0
    || (s.setup_steps || []).length > 0
  return {
    executable: nonSkipped.filter(isExecutable),
    empty: nonSkipped.filter((s) => !isExecutable(s)),
  }
}
