### Checkpoint 1 — Requirements Traceability

- What to verify: Verify every important test maps to an explicit requirement or acceptance criterion.
- Why it matters: AI can generate code and tests that agree with each other while both are wrong.
- How to run it: Maintain a simple matrix: requirement ID → test cases → execution status → defects. Reject orphan tests and untested requirements.
- Release blocker: Block release if any high-priority requirement has no validating test or expected outcome is ambiguous.

### Checkpoint 2 — Black-Box Behavior Validation

- What to verify: Verify the system behaves correctly from the user and API consumer perspective.
- Why it matters: This breaks confirmation bias from implementation-aware tests.
- How to run it: Run UI, API, negative-path, accessibility, and cross-browser/device checks without relying on internal implementation details.
- Release blocker: Block release if core user journeys fail, outputs contradict requirements, or accessibility regressions hit critical paths.

### Checkpoint 3 — Integration Validation

- What to verify: Verify upstream/downstream systems still work with the change.
- Why it matters: Most enterprise failures happen between systems, not inside one codebase.
- How to run it: Test real auth flows, schemas, retries, timeouts, event ordering, and downstream acceptance using integrated environments.
- Release blocker: Block release if schema mismatches, auth expiry bugs, race conditions, or downstream rejections are unresolved.

### Checkpoint 4 — Environment Fidelity

- What to verify: Verify behavior in the right environment layers: dev, QA/SIT, UAT, staging.
- Why it matters: Local Docker confidence is not production confidence.
- How to run it: Run the change through lower environments with realistic network, identity, infra, config, and data volume conditions.
- Release blocker: Block release if the feature only works locally or depends on mocks that hide real environment risk.

### Checkpoint 5 — Regression Impact

- What to verify: Verify the change did not break adjacent workflows or other apps.
- Why it matters: Independent teams can each “pass” while the combined ecosystem fails.
- How to run it: Run smoke, targeted regression, and cross-application impact tests based on what changed and who consumes it.
- Release blocker: Block release if critical business flows outside the immediate feature regress.

### Checkpoint 6 — Non-Functional Quality

- What to verify: Verify performance, security, reliability, scalability, compliance, and accessibility.
- Why it matters: A functionally correct system can still be unshippable.
- How to run it: Run performance thresholds, security review, load checks, failure recovery checks, compliance checks, and accessibility audits.
- Release blocker: Block release if latency, data exposure, reliability gaps, or compliance violations exceed agreed limits.

### Checkpoint 7 — Test Data Quality

- What to verify: Verify test data is realistic enough to expose real-world failures.
- Why it matters: Happy-path seed data creates happy-path illusions.
- How to run it: Use boundary values, invalid data, nulls, production-like volume, masked realistic records, and cross-system-consistent entities.
- Release blocker: Block release if the feature has only been tested on toy data or data does not represent actual failure cases.

### Checkpoint 8 — Exploratory Testing

- What to verify: Verify the system survives unscripted, human-curious misuse.
- Why it matters: AI is weak at inventing weird but realistic human behavior.
- How to run it: Run time-boxed exploratory sessions around interruptions, concurrency, unusual navigation, edge inputs, and recovery behavior.
- Release blocker: Block release if exploratory sessions reveal reproducible critical failures not covered by scripted tests.

### Checkpoint 9 — Auditability

- What to verify: Verify you can prove what was tested and what remains at risk.
- Why it matters: In enterprise settings, evidence matters as much as intent.
- How to run it: Produce a release test summary with scope, pass/fail status, open defects, waivers, and residual risk owners.
- Release blocker: Block release if no one can answer “was this tested?” with evidence.

### Checkpoint 10 — AI Hallucination Check

- What to verify: Verify the AI did not invent requirements, behaviors, dependencies, or assertions.
- Why it matters: AI often fills gaps with plausible nonsense.
- How to run it: Review generated tests, mocks, imports, packages, and assumptions against actual requirements and architecture.
- Release blocker: Block release if any generated dependency, endpoint, behavior, or assertion cannot be traced to reality.

### Checkpoint 11 — Mutation Testing

- What to verify: Verify tests actually catch defects rather than merely executing code.
- Why it matters: Coverage is easy to game; mutation resistance is harder to fake.
- How to run it: Inject small code changes and rerun the suite. Track mutation score for AI-generated or AI-heavy modules.
- Release blocker: Block release if critical modules show weak mutation scores or obvious mutant defects survive.

### Checkpoint 12 — Contract Testing

- What to verify: Verify provider and consumer systems still agree on API contracts.
- Why it matters: Mocks are assumptions; contracts are enforceable agreements.
- How to run it: Validate schemas, enums, semantics, status behavior, and response expectations in CI between providers and consumers.
- Release blocker: Block release if a producer change would silently break a downstream consumer.

### Checkpoint 13 — Chaos and Resilience

- What to verify: Verify the system degrades safely under failure.
- Why it matters: Production will eventually break in ways your happy-path tests never simulate.
- How to run it: Run controlled failure experiments: kill dependencies, add latency, force retries, constrain memory, break DNS, or overload queues.
- Release blocker: Block release if the system loses data silently, deadlocks, fails unclearly, or cannot recover within defined bounds.

### Checkpoint 14 — Shift-Right Monitoring

- What to verify: Verify production rollout is observable and reversible.
- Why it matters: Some failures only appear under real users, data, and scale.
- How to run it: Use canaries, feature flags, synthetic checks, RUM, logs, metrics, traces, and post-deploy smoke tests. Tie rollout to SLO/error budget thresholds.
- Release blocker: Block broad rollout if observability is missing or rollback/kill-switch controls are not ready.

### Checkpoint 15 — Final Release Gate

- What to verify: Verify all checkpoint outcomes are summarized in one go/no-go decision.
- Why it matters: A checklist only matters if it drives shipping decisions.
- How to run it: Hold a release gate review with engineering, QA, and owner sign-off. Explicitly list blockers, accepted risks, mitigation, and rollback plan.
- Release blocker: Block release if sign-off depends on “we’ll watch production” instead of pre-agreed thresholds and recovery plans.

### Checkpoint 16 — i18n Dialog Coverage

- What to verify: Verify all user-facing dialog content is covered by i18n entries and no hardcoded strings appear in affected dialogs.
- Why it matters: Missing i18n entries produce empty or broken dialogs in non-English locales, which are often not caught in English-only testing environments.
- How to run it: Enumerate new or modified dialogs; cross-check each user-visible string against the active i18n key catalog; confirm locale files for all shipped languages include the new keys.
- Release blocker: Block release if any dialog string in a shipped locale is missing or hardcoded.

### Checkpoint 17 — Standard QA Checklist Coverage

- What to verify: Verify the plan includes all required standard QA checklist sections (Platform, Upgrade, UI Responsive when the feature has UI, and Pendo) as defined in `references/standard-qa-checklist.md`.
- Why it matters: Standard testing areas — platform compatibility, upgrade paths, responsive UI, and analytics tracking — must be covered on every release regardless of whether source evidence explicitly calls them out. QA teams always verify these areas.
- How to run it: Check that `Platform`, `Upgrade`, and `Pendo` top-layer stub sections exist for `user_facing` features. Check that `UI Responsive` exists when the feature has a UI component. Verify each section has at minimum the required sub-items from `standard-qa-checklist.md`.
- Release blocker: Block release if any always-required standard checklist section is absent for a `user_facing` feature.

---

## Template: `## Checkpoint Summary` table

Copy this format when writing the Phase 5b `## Checkpoint Summary` section.
The validator parses rows by position, so the 5 columns must appear in this exact order:

`<group> | Checkpoint <N> | <status> | <evidence> | <required action or "none">`

- Every `Checkpoint 1` through `Checkpoint 17` must appear as a row (exact label match).
- One additional row labeled `supporting_context_and_gap_readiness` is required.
- Evidence must be a non-empty artifact reference (literal `none` is rejected for evidence).
- Required action may be `none` only when status is not `fail`.

Example (abbreviated — real tables include all 17 checkpoints plus the supporting row):

```
- Foundational | Checkpoint 1 | pass | coverage_ledger_<feature>.md | none
- Foundational | Checkpoint 2 | pass | review_notes_<feature>.md | none
- Integration | Checkpoint 3 | pass | review_notes_<feature>.md | none
- Risk Containment | Checkpoint 7 | fail | review_notes_<feature>.md | Add explicit error-recovery scenario for <area>
- …
- Standard Coverage | Checkpoint 17 | pass | review_notes_<feature>.md | none
- Supporting | supporting_context_and_gap_readiness | pass | review_notes_<feature>.md | none
```