# May this experiment change the recorded v5 harness?

Type: grilling
Status: resolved
Blocked by:

## Question

What of the recorded Dynamic-template-v5 harness may change so it can consume golden-backtest-v1 Frozen evidence?

Today `prepare` is pinned to BCIN-8194 and to source SHA `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`. It cannot ingest plan-quality frozen inputs as-is. Decide the change budget: (1) input adapter only, router / boilerplate / four-call ceiling stay pinned; (2) adapter plus family-set changes so extra plan-quality families are visible; (3) prompts or gates may be retuned to chase the Plan-quality score. A later replay that quietly retunes v5 is not a test of the recorded workflow.

## Answer

Adapter only. The recorded generator stays pinned. Replay may add an outside Input adapter and may wrap or parameterize identity pins; it may not overwrite the recorded `prepare` defaults.

Pinned for this replay:

- Router: analyze → draft → conditional review/refactor
- Four-call ceiling
- Coverage-boilerplate SHA `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`
- Analyze, draft, review, and refactor prompts
- Required six families; no family-level N/A; ablation-v4 matchers stay as recorded
- Extra plan-quality families stay dropped
- Recorded `prepare` defaults: `FEATURE = BCIN-8194`, source SHA `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`, same boilerplate SHA. The original `prepare` path still refuses a non-BCIN-8194 snapshot

Allowed:

- An outside Input adapter that projects Frozen evidence onto a six-family snapshot
- A wrapper or parameterized path whose defaults remain those pins, so BCVE-6124 / BCFR-4963 / BCED-5432 snapshots can be consumed without mutating the published BCIN-8194 contract

Out of budget: family-set changes; prompt, gate, or router retune to chase the Plan-quality score; overwriting recorded defaults in place. [How may the adapter satisfy v5 XF and BCFR Figma without recapture?](09-xf-and-bcfr-figma-placeholders.md) may only decide placeholders, not a family-level N/A or a dropped family.

Cost bar calls will always pass (4 ≤ case maxima 13–19). Estimated tokens decide the Cost bar in practice.

## Comments

- 2026-08-17: [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) treats calls as one half of the Cost bar. If the four-call ceiling stays pinned, calls always beat golden-backtest-v1 maxima (13–19) and estimated tokens decide the Cost bar in practice.
- 2026-08-17: claimed. Grilling opened on the change budget for the recorded Dynamic-template-v5 harness. Facts: `prepareExperiment` pins `FEATURE = BCIN-8194`, source SHA `494820dc…ebe00d0`, template SHA `7900a598…1f8e3a2`; a golden-backtest snapshot is refused today. Router is analyze → draft → conditional review/refactor, `MAX_CALLS = 4`. Six families required, no family-level N/A. Coverage boilerplate is generic (`<FEATURE_ID>`), not BCIN-8194 prose. Extra plan-quality families (deep_research, supplemental, google_maps, design_contracts, catalogs, `context/figma/frames/`, knowledge snapshot) already drop. [How may the adapter satisfy v5 XF and BCFR Figma without recapture?](09-xf-and-bcfr-figma-placeholders.md) stays blocked until this ticket locks.
- 2026-08-17: operator agreed. Q1 = adapter only (recorded generator pinned; identity pins may be wrapped or parameterized). Q2 = recorded `prepare` still refuses a non-BCIN-8194 snapshot; replay uses a wrapper or parameterized path. Glossary: Input adapter. Resolved.
