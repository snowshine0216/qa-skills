// Task 7 (docs/2026-07-17-capability-evidence-acquisition/plan.md): pins
// eval:capability-article's gate table against a committed baseline.json so
// the two known-RED gates (unsupported_confirmed, misplaced_unconfirmed —
// authorship debt in the flagship article, RED ON PURPOSE, never fixed by
// this suite) cannot silently get worse, and so a currently-PASSING gate
// flipping to FAIL is called out explicitly rather than blending into the
// pre-existing FAIL rows.
//
// Why exit code alone cannot do this job: the suite is ALREADY exit-1
// because of the two known-red gates. 18 -> 19 on unsupported_confirmed, or
// a genuine PASS -> FAIL regression on provenance_spoof_rejected, would both
// still print "GATE FAILURE" and exit 1 -- identical to the known, accepted
// baseline. A human or CI skimming the exit code would never notice. This
// module is the diff that makes that visible: it is a DIRECTION-aware
// comparison (a "min" gate like unsupported_confirmed regresses when its
// value goes UP; a "max" gate like fact_recall regresses when its value goes
// DOWN), never a bare not-equal check, because "the article got 2 values
// re-grounded, count dropped 18 -> 16" must never be reported as a
// regression.
//
// Deliberately NOT qa-plan-v2/.fixture-baseline.json's schema. That file is
// a SOURCE-HASH staleness guard (did fixture-GENERATING scripts drift), not
// a scored-VALUE pin -- mirroring it here would not stop 18 becoming 19,
// which is the actual goal (see the controller addendum to this task).

// Every gate this suite currently produces, and which direction is
// "better". A gate this map does not know about is refused rather than
// silently skipped (see the 'unknown-direction' regression kind below) --
// guessing a polarity wrong would make a real regression invisible, which is
// worse than not comparing it at all.
export const GATE_DIRECTIONS = {
  fact_recall: 'max',
  unsupported_confirmed: 'min',
  misplaced_unconfirmed: 'min',
  article_selection_precision: 'max',
  article_selection_recall: 'max',
  article_fixture_verdicts: 'min',
  fuse_guard_roles: 'min',
  provenance_spoof_rejected: 'min',
}

const FACT_COUNT_FIELDS = ['total', 'confirmed', 'unconfirmed', 'dimensions']

// Pure: does `current` regress relative to `base` for one gate, given its
// direction ('max' = higher is better, 'min' = lower is better). Returns
// null (no finding) or a {kind, row} finding.
//
// Round 2 (Minor 1): this compares the VERDICT (`ok`) as well as the value.
// It previously read `value` alone while baseline.json pinned `ok` too --
// so `ok` was a decorative field, and the single most likely way this RED
// gets "fixed" wrongly (loosen a threshold until 18 passes, changing no
// value at all) sailed through as "0 regression(s)" AND a green overall run.
// A pin that cannot catch the most probable misuse is the exact
// cannot-fail-by-construction shape this module exists to prevent.
//
// The rule: an `ok` flip is only ever EXPLAINED by `value` moving. A flip
// with a STATIC value means the goalposts moved -- a threshold edit, or a
// scorer's verdict logic changing -- never that the article itself got
// better or worse. So it is flagged in BOTH directions (like factCounts
// drift): a pinned verdict may only change via a deliberate re-capture. A
// flip that IS explained by a value change needs no separate finding --
// worsened/improved below already reports it, once.
function compareOneGate(gateName, current, base, direction) {
  const currentValue = current.value
  const baselineValue = base.value
  const worsened = direction === 'max' ? currentValue < baselineValue : currentValue > baselineValue
  const improved = direction === 'max' ? currentValue > baselineValue : currentValue < baselineValue
  if (worsened) return { kind: 'worsened', row: { gate: gateName, kind: 'worsened', baselineValue, currentValue } }
  if (improved) return { kind: 'improved', row: { gate: gateName, kind: 'improved', baselineValue, currentValue } }
  if (Boolean(current.ok) !== Boolean(base.ok)) {
    return {
      kind: 'worsened',
      row: {
        gate: gateName, kind: 'ok-flipped-without-value-change', baselineValue, currentValue,
        detail: `verdict ok: ${Boolean(base.ok)} -> ${Boolean(current.ok)} while value stayed ${JSON.stringify(currentValue)} `
          + `(threshold ${JSON.stringify(base.threshold)} -> ${JSON.stringify(current.threshold)}) — the goalposts moved, not the article`,
      },
    }
  }
  return null
}

// Pure: gate-by-gate diff. `currentGates`/`baseline.gates` are both
// {gateName: {ok, value, threshold}} maps -- the SAME shape run-eval.mjs's
// own `gateResults` already has, so callers never need to reshape anything.
function diffGates(currentGates, baselineGates) {
  const regressions = []
  const improvements = []
  const names = new Set([...Object.keys(currentGates || {}), ...Object.keys(baselineGates || {})])

  for (const gateName of names) {
    const inCurrent = Object.prototype.hasOwnProperty.call(currentGates || {}, gateName)
    const inBaseline = Object.prototype.hasOwnProperty.call(baselineGates || {}, gateName)

    if (!inBaseline) {
      regressions.push({ gate: gateName, kind: 'missing-in-baseline', baselineValue: null, currentValue: currentGates[gateName].value })
      continue
    }
    if (!inCurrent) {
      regressions.push({ gate: gateName, kind: 'missing-in-current', baselineValue: baselineGates[gateName].value, currentValue: null })
      continue
    }

    const direction = GATE_DIRECTIONS[gateName]
    if (direction !== 'max' && direction !== 'min') {
      regressions.push({ gate: gateName, kind: 'unknown-direction', baselineValue: baselineGates[gateName].value, currentValue: currentGates[gateName].value })
      continue
    }

    const finding = compareOneGate(gateName, currentGates[gateName], baselineGates[gateName], direction)
    if (finding?.kind === 'worsened') regressions.push(finding.row)
    else if (finding?.kind === 'improved') improvements.push(finding.row)
  }

  return { regressions, improvements }
}

// Pure: the fact manifest's own shape (total/confirmed/unconfirmed/dimensions)
// is the DENOMINATOR every gate value is measured against. A silent change
// there (a fixture edit, a fact added/removed) can shift a gate's value
// without the article changing at all -- flagged distinctly so it is never
// mistaken for the article getting worse or better.
function diffFactCounts(current, baseline) {
  const changed = FACT_COUNT_FIELDS.filter((f) => (current || {})[f] !== (baseline || {})[f])
  if (changed.length === 0) return null
  const detail = changed.map((f) => `${f}: ${baseline?.[f]} -> ${current?.[f]}`).join(', ')
  return { gate: 'factCounts', kind: 'fact-counts-drifted', baselineValue: null, currentValue: null, detail }
}

// I/O-free: the ONE comparison run-eval.mjs calls. `baseline` is the parsed
// contents of baseline.json (schema: { schema_version, gates, factCounts }).
export function diffBaseline({ currentGates, currentFactCounts, baseline }) {
  const { regressions: gateRegressions, improvements } = diffGates(currentGates, baseline?.gates)
  const factDrift = diffFactCounts(currentFactCounts, baseline?.factCounts)
  const regressions = factDrift ? [...gateRegressions, factDrift] : gateRegressions
  return { ok: regressions.length === 0, regressions, improvements }
}
