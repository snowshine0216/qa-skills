# BCIN-8194 dynamic boilerplate v5 pilot analysis

## Outcome

`v5-pilot-1` passed the entry gate for repeats. It retained substantially more of the v4 control than the earlier dynamic arm while respecting the four-call ceiling and keeping every completed call token-measured.

Official scoring remains **unscored** because the BCIN-8194 golden obligations have not been human-approved. The semantic result below is an analyst-only comparison to the v4 control plan.

## Bound identities

| Field | Value |
|---|---|
| Feature | BCIN-8194 |
| Source run | `20260804T150842Z-d00df121` |
| Source SHA-256 | `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0` |
| Template SHA-256 | `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2` |
| Workflow | `adaptive-coverage-boilerplate-v2` |
| Run directory | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/dynamic-template-v5-v5-pilot-1` |

All six intake families were frozen from the same source pack: Jira, Confluence, GitHub/PR, Figma, wiki, and XF retrieval.

## Harness and runtime result

| Metric | Result |
|---|---:|
| Calls | 4 / 4 |
| Wall time | 32m 4.811s |
| Input tokens | 2,955 estimated |
| Output tokens | 29,205 estimated |
| Total tokens | 32,160 estimated |
| Unmeasured calls | 0 |
| Reserved / ran stages | 5 / 5 |
| Final completeness | pass, 0 violations |
| Deterministic blocking gaps | 0 |
| Deterministic quality | 1.0 |

The router selected all four bounded calls: analyze, draft, review, and refactor. Draft validation found serialization defects in source-family naming and Journey chain cells; review and refactor cleared them without dropping any scenarios or risks.

## Candidate breadth

| Priority | Scenarios |
|---|---:|
| P0 | 13 |
| P1 | 31 |
| P2 | 8 |
| P3 | 0 |
| **Total** | **52** |

The final plan retained all 19 analyzed risks and disposed all nine coverage lenses as `covered`. It includes distinct EndToEnd, Functional, Regression / Known Risks, Security, Accessibility, Performance / Resilience, Platform, Upgrade, and UI Responsive material plus a five-journey synthesis table. The Pendo/analytics decision is kept explicit rather than silently assumed.

## Semantic comparison to the 53-scenario control

| Verdict | v5 pilot | v4 dynamic |
|---|---:|---:|
| Full | 31 | 12 |
| Partial | 17 | 24 |
| Missing | 3 | 13 |
| Skipped | 2 | 4 |
| Weighted retention | **77.45%** | **48.98%** |

Weighted retention uses `(full + 0.5 × partial) / non-skipped`. Relative to the earlier dynamic arm, v5 improves retention by 28.47 percentage points and reduces missing control scenarios by 10. It passes the approved pilot target of no more than 8 missing scenarios and at least 60% weighted retention.

## Limitations carried forward

- The XF reservoir was empty, so no historical cross-functional patterns could be independently applied.
- Jira supplied no linked internal defects for this candidate.
- Concrete Pendo event names, feature-flag mechanics, and some iOS details were absent from the frozen sources; the plan therefore requires explicit release-time decisions rather than inventing values.
- The four-call route was fully consumed. A repeat that needs more than one refactor cannot recover within the approved budget.
- This is one stochastic pilot; the three approved repeats are required before any responsibility-level phase-obsolescence recommendation.
