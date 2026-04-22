**Purpose:** Placeholder for the future benchmark adapter that wires strategy-test into the shared eval harness. **No code in v1** — adapter lands when the first consumer (`strategy-browser-test`) needs it.
**Related:** [../SKILL.md](../SKILL.md), [../../../lib/eval-harness/index.mjs](../../../lib/eval-harness/index.mjs), [../../../skills/qa-browser-test/benchmarks/adapter.mjs](../../../skills/qa-browser-test/benchmarks/adapter.mjs)

## Target wiring

- **Shared harness:** [../../../lib/eval-harness/index.mjs](../../../lib/eval-harness/index.mjs)
- **Reference adapter pattern:** [../../../skills/qa-browser-test/benchmarks/adapter.mjs](../../../skills/qa-browser-test/benchmarks/adapter.mjs)

## Intended shape (not committed to yet)

- **Per-role fixture cases** — one JSON fixture per surface (`library`, `webstation`, `bi-web`) containing a minimal scenario (e.g. "attach → login → navigate to app home → verify banner selector present").
- **Artifact checks per interaction skill** — a screenshot / DOM-hash assertion tied to each interaction-skills topic (iframes, dropdowns, dialogs, uploads, session-handling) so regressions in the underlying site are caught at the skill-content layer.
- **Eval harness integration** — the adapter exports a runner compatible with `lib/eval-harness/runCase.mjs`. Same module shape as `qa-browser-test/benchmarks/adapter.mjs`.

## Why not v1

1. No consumer yet — `strategy-browser-test` is the intended first caller and is not yet implemented.
2. Benchmark fixtures need actual cases, which only emerge once a consumer runs scenarios end-to-end.
3. Premature abstraction here would lock in a shape before we know what the consumer needs.

## When to build this

As soon as `strategy-browser-test` (or any other consumer) starts producing multi-run results and someone wants to track regressions. At that point:

1. Copy `skills/qa-browser-test/benchmarks/adapter.mjs` as a starting point.
2. Write fixture cases for the 5 BCIN-2681-style scenarios already seeded across the skill tree.
3. Plug into the existing `lib/eval-harness` runner.

## TODO

- [ ] Write adapter.mjs.
- [ ] Author per-role fixture cases (library/webstation/bi-web).
- [ ] Author artifact-check fixtures per interaction skill.
- [ ] Wire into a CI target.
