# Spec: `rule-engine` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`.

## Objective

Make every decision that doesn't need judgment without an LLM call, and check the LLM's judgment
afterwards. Two pure stages:

- **L2 `decide(cases, registry, history, pack) → { decided, pending }`.** Terminal rules classify a
  case outright. Non-terminal rules attach a prior and send the case to the judge.
- **L4 `guard(case, judged, pack) → Decision`.** Post-judgment checks that can only move a call
  towards `POSSIBLE PROD` or `NOT ASSESSED`, each one recorded.

Rules are data in a versioned pack, so tuning a rule is a reviewed JSON change. The scorecard
measures each rule's precision (breakdown `rule`), which is the evidence for making a prior
terminal or a terminal rule a prior. Nothing changes the pack by itself.

## Inputs

| Input | Where it comes from | Shape |
|---|---|---|
| `cases` | adapter `extract` | `Case[]` with `signals`, retry consistency, `signature` |
| `registry` | `<data root>/automation-review/registry/known-issues.json` | entries below |
| `history` | `review-run` precomputes it per `caseKey` (the I/O happens there, not here) | last 5 calls, hand results, outcomes, `specChangedSince` and `productVersionSince` facts |
| `pack` | `skills/automation-review/rules/<adapter>.json` | below |
| `asOf` | the run's clock | date, for windows and expiry |

## Rule pack (`qa-review-rules/v1`)

```json
{ "apiVersion": "qa-review-rules/v1", "adapter": "wdio-jenkins",
  "params": { "handWindowDays": 3, "carryForwardMaxDays": 14, "duplicateWindowDays": 7 },
  "rules": [
    { "id": "R-NA-JOB", "family": "not-assessed", "when": { "jobState": ["not-built", "disabled"] },
      "then": { "class": "NOT ASSESSED", "terminal": true, "note": "Job {jobState}; no completed build." } },
    { "id": "R-NA-CONSOLE", "family": "not-assessed", "when": { "unresolvedAny": ["console"] },
      "then": { "class": "NOT ASSESSED", "terminal": true, "note": "Console unreadable: {unresolved.console}." } },
    { "id": "R-ENV-TRIGGER", "family": "env", "when": { "signalsAny": ["trigger-failed", "npm-install-failed"] },
      "then": { "class": "ENV", "terminal": true, "note": "Pipeline failure: {signal.evidence}." } },
    { "id": "R-ENV-NETWORK", "family": "env",
      "when": { "signalsAny": ["network"], "signalsNone": ["assertion-data", "screenshot-mismatch"], "retry": ["consistent"] },
      "then": { "class": "ENV", "terminal": true, "note": "Base URL unreachable on every attempt." } },
    { "id": "R-SEL-INVALID", "family": "prior", "when": { "signalsAny": ["invalid-selector"] },
      "then": { "prior": "SCRIPT", "terminal": false } },
    { "id": "R-FLAKY", "family": "prior", "when": { "retry": ["flaky"] },
      "then": { "prior": "SCRIPT", "terminal": false } },
    { "id": "R-SERVER-ERR", "family": "prior", "when": { "signalsAny": ["error-dialog", "api-5xx"], "retry": ["consistent"] },
      "then": { "prior": "POSSIBLE PROD", "terminal": false } },
    { "id": "R-DATA-STABLE", "family": "prior", "when": { "signalsAny": ["assertion-data"], "retry": ["consistent"] },
      "then": { "prior": "POSSIBLE PROD", "terminal": false } }
  ] }
```

- **Closed predicate vocabulary:** `jobState`, `signalsAny`, `signalsAll`, `signalsNone`, `retry`,
  `unresolvedAny`, `messageMatches` (a regex of at most 200 characters, compiled once and run on
  the bounded excerpt only), `specMatches`, `tcIn`. An unknown key makes the pack invalid, and the
  run stops with exit 1 before any case is decided.
- **Note templates** use `{field}` from a fixed variable list. A note with a variable left unfilled
  fails the contract's placeholder check.
- **Added during T6 (2026-11-18):** `R-NA-MULTIJOB` (a MultiJob parent whose failures are its children's,
  NOT ASSESSED, note lists the children); `R-ENV-TRIGGER` also covers a MultiJob that cannot trigger a
  child (a job-level ENV case; every real occurrence so far is a disabled or missing child, which the
  Grok pages also called Infra / pipeline).
- **Element not found has no rule on purpose:** "missing elements aren't automatically script
  bugs". Spectre mismatches always go to the judge.
- Every V1 terminal rule is listed above. Adding one needs your approval (CAPABILITY-MAP §7).

## Evaluation order (L2)

| Order | Family | Built-in or pack | Terminal | `decidedBy` |
|---|---|---|---|---|
| 1 | not-assessed | pack | yes | `rule:<id>` |
| 2 | known issue | built-in, registry | yes → `KNOWN (<ref>)` | `rule:R-KNOWN` |
| 3 | recent hand result | built-in, `history.hand` within `handWindowDays` | `FAIL PRODUCT` with a key or a registry ref → `KNOWN (<ref>)`; `FAIL PRODUCT` without either → `POSSIBLE PROD`, `handTo: null` (already checked); any other verdict → no decision, shown in the Hand check column | `rule:R-HAND` |
| 4 | carry-forward | built-in, `history` | yes | `rule:R-CARRY` (copies the earlier class) |
| 4b | duplicate of a recent failure | built-in, `history.calls` within `duplicateWindowDays` | yes, from the earlier call's result (below); `handTo: null`, never a QA-test packet | `rule:R-DUP` |
| 5 | env | pack | yes | `rule:<id>` |
| 6 | priors | pack | no → `pending` with `prior` and `rulesFired` | — |

The first terminal match wins. When priors disagree (SCRIPT and POSSIBLE PROD both fire), the case
goes to the judge with `prior: null` and both rule ids in `rulesFired`.

**Carry-forward** reuses an earlier decision only when all of these hold: the same `caseKey` and
`signature`; the earlier call was settled by your answer or a conclusive hand verdict; the product
version is unchanged; `specChangedSince` is empty for the spec and its helpers; and the earlier
call is no older than `carryForwardMaxDays`. Otherwise the case goes to the judge with the history
attached.

**Duplicate (R-DUP, added 2026-11-23, SPEC-duplicates-and-login D1)** runs after R-HAND and R-CARRY
(they win when they decide) and before env. Its subject is the latest earlier call of the same
`caseKey` with a result of its own (a Jira key, an owner settlement or decision, or a hand result);
later calls without one (an R-HAND, R-CARRY or R-DUP call) are skipped. It matches when all hold: the
subject was reviewed at most `duplicateWindowDays` (7) days before the review date; the same
`signature` (both non-null); `specChangedSince` is `[]` (null = unknown blocks); no clearance on the
subject or a later call. Library and iServer builds are ignored. The subject's result decides: a Jira
key (its `jira-linked` outcome, the hand result's key, a KNOWN ref) → `KNOWN (<key>)`; settled or
decided by the owner → the owner's class and ref; hand `FAIL PRODUCT` without a key → `POSSIBLE PROD`
(already checked); hand `FAIL SCRIPT` → `SCRIPT`; PASS, BLOCKED, INCONCLUSIVE → no decision. Note:
`Duplicate of <runId> (<reviewDate>, <class>): same signature <sig>, <what decided it>; hand repro skipped.`
The `run` JSON line lists `duplicates: [{ caseId, tcId, of, ofDate, decided, jira? }]` (`[]` when none).

A rule `POSSIBLE PROD` decision (R-HAND, R-DUP) carries the STR the contract asks for in its prose
(`rules/ruleProse.mjs`): `Open <open URL> as {{login}}`, the spec actions numbered, `<n>. Expect <expected>`.

## Known-issue registry

```json
{ "apiVersion": "qa-review-registry/v1", "entries": [
  { "id": "K-0001", "status": "active",
    "match": { "caseKeys": ["wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10"], "signature": "3fa1c2d9" },
    "reason": "wont-fix", "jira": null,
    "note": "Error-presentation difference (Notification vs Server Error); owner: confirmed issue, won't fix.",
    "addedBy": "owner", "addedAt": "2026-11-16", "reviewBy": "2027-02-16" } ] }
```

- A match needs the TC (`caseKeys`, or `job` + `tcIds`) **and** the failure (`signature` or
  `messageMatches`). `"anyFailure": true` is allowed but shown on the card, because it hides new
  failures of that TC.
- Only `active` entries match. An entry past its `reviewBy` date stops matching and is listed under
  "Expired known issues" in the report, so it's reviewed, not trusted forever.
- `reason` ∈ `jira` (ref = the Jira key), `wont-fix`, `acceptable`, `baseline-refresh-suite`
  (ref = `K-…`).
- **Seeding at cutover:** `run.sh known seed --from <grok summary.json>` reads the KNOWN rows of the
  last Grok summaries (e.g. 11-16 ReportEditor: BCIN-7840_10 won't fix, BCIN-6585_02 acceptable)
  and writes them as `status: "proposed"`. Each one matches only after
  `run.sh known activate K-000n`. Accepted exceptions carry over without trusting the old pages
  blindly.

## Guardrails (L4)

`guard` receives the judge's validated output. Each guardrail that fires appends
`{ id, from, to, reason }` and sets `decidedBy: 'guardrail:<id>'`.

| Id | Condition | Result |
|---|---|---|
| G1 | judge says `IMAGE`, but baseline, test or diff is missing, or `productCorrect !== true` (a high-confidence requirement added after the first live run was removed on 2026-11-19 by the owner's relaxed policy: added UI with everything working is IMAGE) | `POSSIBLE PROD`, doubt noted |
| G2 | judge confidence `low`, or the judge names `POSSIBLE PROD` as its alternative on a non-IMAGE call (an IMAGE call may name it to record doubt about an added element; owner 2026-11-19) | `POSSIBLE PROD` (the standing "if unsure" rule) |
| G3 | judge says `SCRIPT` with an `element-not-found` signal and no `scriptReason` ∈ {`selector-changed`, `flaky-retries`, `element-visible`, `hand-pass`} | `POSSIBLE PROD` |
| G4 | judge output fails the schema after one repair attempt | `NOT ASSESSED`, note "judge output invalid" |
| G5 | judge says `KNOWN` (only rules may decide KNOWN) | the judge's `alternative` class, or `POSSIBLE PROD` if none. Its suggested ref goes into the notes as "possibly KNOWN (<ref>): add to registry?" |

The judge may also say `ENV` or `SCRIPT` on a case whose prior was `POSSIBLE PROD`. That is allowed
(the judge sees more than the rule), but `couldBeProduct: true` stays on the decision, so the card
flags it and the Fix handoff carries the doubt.

## Project structure

```
skills/automation-review/scripts/lib/rules/
  pack.mjs        loadPack validation, closed vocabulary                    (pure)
  predicates.mjs  one function per predicate key                           (pure)
  known.mjs       registry validation, match, expiry, seed proposal        (pure)
  hand.mjs        hand-window lookup over history                          (pure)
  carry.mjs       carry-forward eligibility                                (pure)
  decide.mjs      L2 ordered evaluation → { decided, pending }             (pure)
  guard.mjs       L4 guardrails G1–G5                                      (pure)
  notes.mjs       note template fill + leftover check                      (pure)
skills/automation-review/rules/wdio-jenkins.json
skills/automation-review/scripts/test/rules/*.test.mjs
```

## Testing strategy

Vitest, test-first, pure functions only, so no mocks.
- One table test per pack rule (fires / doesn't fire), per predicate, per guardrail, and per
  registry rule (TC-only entry doesn't match, expired entry doesn't match, `proposed` doesn't
  match).
- **Order tests:** a case matching both a known entry and an env rule is KNOWN; disagreeing priors
  give `prior: null` with both ids.
- **Determinism property:** `decide` on a shuffled case list gives the same decisions per caseId.
- **Answer-key slice:** the sanitized 11-16 ReportEditor cases with the seeded registry. Its two
  KNOWN rows decide by rule; NOT ASSESSED jobs (ContextualLinking notbuilt, Formatting disabled)
  decide by rule; the rest are pending.

## Boundaries

- Always: pure; every decision names its rule; packs are validated before use.
- Ask first: a new terminal rule; changing `handWindowDays`, `carryForwardMaxDays` or `duplicateWindowDays`.
- Never: change a decision silently; let the LLM decide KNOWN; run a pack regex on unbounded input.

## Success criteria

1. On the answer-key slice, rule-decided cases match the Grok page's KNOWN and NOT ASSESSED rows
   exactly, with zero LLM calls for them.
2. Every guardrail has a test where it fires and one where it doesn't, and no guardrail ever moves
   a call away from `POSSIBLE PROD`.
3. An invalid pack (unknown predicate, regex over 200 characters, duplicate rule id) stops the run
   before any decision, with exit 1 and a message naming the rule.
4. `rulesFired` and `decidedBy` are present on every decision, so the scorecard can split
   precision by layer and by rule.

## Open questions

None blocking. Default chosen: `R-SEL-INVALID` is a **prior**, not terminal, in V1. It can become
terminal once its measured precision earns it (you decide).
