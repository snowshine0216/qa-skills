# Stage 3 Task 4 Report

## Status

Implementation complete; final verification and headed browser evidence are
recorded below.

## Implementation

- Reworked Evaluations around a focused lifecycle dossier that distinguishes
  the governed definition, inactive draft revisions, persisted replay evidence,
  and promotion review state without a Summary tab or Golden cases.
- Added complete inactive-draft editing with read-only identity for governed
  cases, suite-derived dataset, common fields, objective gates, Advanced JSON,
  expected-empty handling, inline validation, and deterministic focus.
- Added separate real-API governed and draft replay controls. Persisted cards
  retain definition origin, suite, digest, run ID, outcome, pass count, and fail
  count; saving never starts a replay.
- Promotion remains disabled until a matching completed draft replay exists.
  Passing and failing evaluator outcomes both qualify. Approval renders
  `pending apply` and explicitly states that guarded apply tooling is not yet
  installed; no apply command or governed mutation is exposed.
- Isolated lifecycle rendering and control in focused modules, added promotion
  read routes and client methods, and loaded drafts, replays, and promotions as
  first-class dashboard state.
- Protected stale replay completion, API failure, keyboard/focus ownership,
  exact close behavior, and desktop/mobile overflow in both themes.
- Review fix round 1 binds each terminal review action to its exact promotion,
  draft, and expected promotion digest. Unknown, cross-draft, and stale bindings
  fail visibly without issuing a decision write.
- Every save, replay, promotion, and decision refresh revalidates its captured
  modal instance after each asynchronous boundary and before its final commit or
  scheduled focus, so a closed or replacement modal remains untouched.

## TDD evidence

Static contract/fixture/oracle RED:

```text
12 passed, 4 failed
evaluation-lifecycle rendered empty because no lifecycle renderer existed.
```

Browser RED:

```text
PW-EVAL-008 failed because Save inactive draft did not exist.
PW-EVAL-010 was interrupted after the first lifecycle failure.
```

Promotion route RED:

```text
GET /api/evaluation-promotions returned 404 instead of 200.
```

Full-suite compatibility RED:

```text
5 failed, 18,191 passed, 12 skipped
The expected-empty consumer suite still instantiated the scope-reduced support
controller. Its migration then exposed Advanced JSON validation precedence.
```

Reporter completeness RED:

```text
786 browser tests passed, but the custom reporter returned status 1 because
PW-EVAL-015 through PW-EVAL-019 were outside the governed evidence ID registry.
The registry now covers 85 contracts and 765 required matrix pairs.
```

Headed visual review RED:

```text
The governed JSON compound action rendered its label and exact path without
enough visual separation. A static oracle first captured the required compound
control contract, then the control received responsive inline spacing.
```

Review fix round 1 RED:

```text
The two-promotion harness selected promotion-other instead of the visible
promotion-visible packet. Four deferred controller tests then showed save
reopening a closed modal, replay and decision refreshes patching replacement
modals, and promotion refresh reopening an empty modal.
```

## Verification

- Exact lifecycle static command: 3 files, 16 tests passed.
- Lifecycle consumer/server command: 2 files, 31 tests passed.
- Expected-empty compatibility: 5 tests passed.
- Evidence reporter and lifecycle contract slice: 5 files, 25 tests passed.
- Exact full browser matrix: 786 tests passed across compatibility and MX-01
  through MX-09.
- Post-spacing browser slice: 9 tests passed across MX-01, MX-04, and MX-05,
  covering the lifecycle dossier, exact JSON action, and 390px overflow.
- Review fix static/controller/consumer/server slice: 8 files, 64 tests passed.
- Review fix all-MX lifecycle browser slice: 54 tests passed across MX-01
  through MX-09, covering save, replay, promotion decision, error focus,
  mobile overflow, and replacement-modal ownership.
- `git diff --check`: exit 0.
- Review fix full `npm test`: exit 0; 1,533 Vitest files passed, 1 skipped; 18,204
  Vitest tests passed, 12 skipped; 12 isolation tests, 153 Bats tests, and 13
  cleanup-policy tests passed.
- Headed Playwright CLI walkthrough: desktop and 390x844 mobile lifecycle and
  editor states verified in both themes with zero console errors or warnings,
  deterministic Escape focus restoration, and no page or modal horizontal
  overflow. Six screenshots are stored under
  `output/playwright/knowledge-dashboard-workflow/stage-3/`.
- Review fix round 1 has no visual change, so the six approved Stage 3 CLI
  screenshots were neither altered nor recopied.

## Self-review

- New production modules are 76 and 185 lines. Pure parsing, normalization,
  eligibility, and rendering helpers remain separate from API, timer, focus,
  and state effects.
- The UI calls only the persisted replay and promotion APIs; it never fabricates
  evidence or infers an active governed definition from an approved packet.
- New-case drafts start from neutral suite templates and governed edits preserve
  untouched evaluator fields. Malformed Advanced JSON fails at its own field
  before dependent validation.
- No Golden Plans UI, apply command, background apply job, or governed evaluation
  JSON mutation is included.
