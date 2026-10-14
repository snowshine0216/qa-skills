# Decision needed: parsed fixture capabilities at Stage 1 policy freeze

## Context

The approved Stage 1 milestone says a shared prerequisite failure stops matching launches while independent coverage continues. `contracts.md` §1 requires reusing `requires_capabilities`, fixture/object bindings, exact scope and an evidence-backed oracle. `initStage.mjs` prepares the policy for a fresh run when `QA_BROWSER_EXECUTION_POLICY_MODE` is set, and `executionStage.mjs` freezes it before Stage 6.

The real plan parser writes `scenario.requires_capabilities` entries such as `{token:"column-axis",op:"="}`; `buildPrerequisiteBindings` reads only `scenario.requires`. A read-only pure probe using the parser's documented annotation produced one raw capability requirement and one fixture providing it, but froze `requires:[]`. No production resolver currently converts raw tokens and approved fixture bindings into the typed prerequisite schema. The v2 identity/adoption fixes underway address already-typed `requires`; they do not close this gap.

## Decisions likely to change

| Decision | Choice | Alternative | Reversal cost |
|---|---|---|---|
| Stage 1 fresh-run authority | User selected Option A on 2026-09-23: scope selective continuation to approved typed bindings and fail closed on unresolved raw requirements | Silently freeze `requires:[]` or infer a binding from a token | Narrows the Stage 1 milestone and requires an exact adoption/resume contract |
| Oracle for raw token | Never invent a readiness success oracle from the token or fixture display name | Treat token presence or alias as a pass | Reversing a guessed oracle would invalidate blocked/cleared histories and could grant false coverage |

## Assumptions & open questions

- A `requires_capabilities` token is a machine-readable capability declaration, but it lacks the build/account/fixture revision and independent browser oracle required by a typed prerequisite binding. `Fixture: FX_ColumnAxis` is a plan alias; the contract forbids inferring a fixture's runtime identity from its display name.
- Option A is selected. Its executable amendment, independent reviews, and approval are separate from this scope choice; no code is authorized by this note alone.
- The existing G1 workflow exception and SR1–SR6 approvals remain unchanged. This is a newly found Stage 1 requirement gap, not evidence acceptance or a merge decision.

## Out of scope

Treating v3 `required_user_capabilities` account-lane strings as scoped prerequisites, changing fixture-capability grammar, changing Stage 2 exploration, or starting Stage 3 in this closure session.

## Numbered work items (decision candidates)

1. **Option A — typed-binding pilot, fail closed for raw plans.** Before Stage 6, if a fresh opt-in run has raw `requires_capabilities` without an approved typed binding for its exact execution unit, refuse freeze with a typed `PREREQUISITE_BINDINGS_UNRESOLVED` result and do not launch work. This is the smaller change, but independent coverage does not continue for that unresolved run. Amend the Stage 1 milestone/evidence to say the selective-continuation claim applies to runs with approved typed bindings; move raw resolution to a later approved stage. An operator must be given an explicit path to supply typed bindings and resume the run without the automatic preparation overwriting them.
2. **Option B — preserve the original milestone for raw plans.** Design and implement a resolver that joins parsed token/operator/value, the plan's fixture `provides`, exact object/fixture bindings, unit surface/build/account/lease and a sourced oracle into typed `requires`. Where that authority is incomplete, persist an `unverified` affected-domain hold; allow independent units to continue and at most one controlled diagnosis, with no automatic ready/pass from a token. This requires a new schema/consumer contract and broader S1.1/S1.2/S1.3 ownership. Only after a reviewed implementation plan and RED fixtures can it be assigned.

## Planning readiness reviews

Both candidate directions require a versioned implementation-plan index and independent cold/cross-stage reviews after the user selects the scope. The current decision evidence is source-grounded but is not an executable work-item packet.

## Stage closure gate hook

The approved Stage-1-only G1 exception remains in force. Neither option fabricates a QBT gate or relaxes RED/GREEN, independent review, durable evidence, fresh user acceptance, `ship`, or `stage-done`.

## Steps

1. Record Option A (chosen by the user on 2026-09-23).
2. Write the selected exact work-item index and ownership amendment; run the readiness checker and both independent planning reviews.
3. Obtain approval of the executable amendment, delegate code to an implementer, verify the changed Stage 1 candidate, and seek one fresh evidence acceptance before shipping.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|
| A1 | Real parsed-plan authority probe | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/parseQaPlan.nestedSteps.test.mjs skills/qa-browser-test/scripts/test/execution-control/adaptiveDispatchIntegration.test.mjs` | New selected-contract RED/GREEN test and existing parser/adaptive tests pass |
| A2 | Exact binding/admission semantics | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/policyAdoption.test.mjs skills/qa-browser-test/scripts/test/execution-control/scopedAdmission.test.mjs` | No raw requirement silently becomes an empty approved binding; unrelated coverage behavior matches the selected scope |
| A3 | Stage 1 regressions | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/ tools/run-dashboard/tests/liveExecution.test.mjs` | All discovered tests pass |

### Eyeball checks (human, evidence pre-captured)

| # | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| E1 | Unresolved raw requirement and next action | Review the final public CLI/status fixture and browser evidence | The run never looks fully green with a silently empty binding; the limitation or affected hold is legible | Primary Stage 1 repair receipt and screenshot set |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| A raw parsed requirement cannot be silently treated as satisfied | A1, A2, E1 |
| Selective continuation for independent coverage | Option A: scoped to typed-binding runs by a user-approved milestone amendment; Option B: A2, A3, E1 |

No code or stage integration is authorized by this decision note alone.
