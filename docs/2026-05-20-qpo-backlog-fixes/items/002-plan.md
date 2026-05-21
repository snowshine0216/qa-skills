# Item 002 — Implementation plan

## Files touched

- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs` — add canonical-layer enumeration with per-layer rationale + stub-when-no-evidence rule.
- `skills/qa-plan-orchestrator/references/phase4b-contract.md` — mirror.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` — clarify fixture-name allowance at leaf depth.
- `skills/qa-plan-orchestrator/references/phase4a-contract.md` — mirror.
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — extend `hasCamelCaseImplementationToken` (or add a sibling helper) with the fixture-name allowlist regex.
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — add fixture-name allowlist tests.
- `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` — regenerate.

## Steps

1. **qaPlanValidators.mjs**:
   - Add a module-level constant `FIXTURE_NAME_PATTERN = /^[A-Z]{2,}(_[A-Za-z0-9]+)+$/` documenting the fixture-name convention used in Pre-Requisites and Pre-Requisites-referenced leaf steps.
   - In `hasCamelCaseImplementationToken`, after stripping leading/trailing punctuation from a token, skip the token when it matches `FIXTURE_NAME_PATTERN` (in addition to the existing `CAMEL_CASE_PRODUCT_NAME_ALLOWLIST` check).
2. **phase4b.mjs**:
   - Replace the existing one-line canonical-layer enumeration with a multi-line block where each layer has a one-line rationale and stub guidance. Example:
     - `EndToEnd` — end-to-end user journeys with happy/interruption/recovery variants. When no E2E flow is evident, link to `## Journey Synthesis Table` N/A rows.
     - `Compatibility` — version-range / platform / browser combinations. When no specific evidence is present, emit a one-line stub scenario for the release version and reference `references/standard-qa-checklist.md`.
     - ...etc for each of the ten canonical layers.
   - Add a sentence right after the enumeration: "Omission is a hard validator failure — emit a stub or an explicit `## Out of Scope / Assumptions` rationale; never silently drop the layer."
3. **phase4b-contract.md**:
   - Add a "Canonical Top-Layer Enumeration" section mirroring the per-layer rationale.
   - Add a "Stub-When-No-Evidence" subsection documenting the stub format.
4. **phase4a.mjs + phase4a-contract.md**:
   - Add a sentence to the camelCase heuristic paragraph saying: "Fixture-name tokens matching `^[A-Z]{2,}(_[A-Za-z0-9]+)+$` (e.g. `FX_MultiPageDashboard`, `USR_DashboardDesigner`, `ENV_LibraryWeb2607`) are permitted at leaf depth. Use them verbatim when they appear in `## Pre-Requisites` rows so the dead-fixture sweep keeps the row."
5. **Tests**:
   - In `qaPlanValidators.test.mjs` add a describe block testing `validateExecutableSteps`:
     - rejects camelCase tokens like `responsiveBehavior`, `VirtualGroup` at leaf depth (regression);
     - accepts fixture-pattern tokens like `FX_MultiPageDashboard`, `USR_DashboardDesigner`, `PV_RemoveControl_Single`, `ENV_LibraryWeb2607` at leaf depth.
6. **Snapshot**: regenerate phaseDescriptions snapshot.

## Verification

- `npm test` exits 0.
- Manual: confirm `FX_MultiPageDashboard` no longer fails the validator at leaf depth.

## Adversarial check

Construct a leaf step like `- Open FX_MultiPageDashboard and verify the embedded toolbar loads`. Confirm `validateExecutableSteps` passes (would have failed before via camelCase heuristic).
