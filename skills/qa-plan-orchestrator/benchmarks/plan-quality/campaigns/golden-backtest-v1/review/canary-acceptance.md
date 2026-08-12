# Stage 3 canary acceptance dossier

## Decision

**REJECT measured rollout.** The single configured unscored canary
`BCVE-6124 / unified / trial 1 / attempt 1` did not reach
`QPO_TRIAL_COMPLETE`. It halted fail-closed in Phase 0 with
`HALT_DESIGN_LINK_UNCONFIRMED`, so the Stage 3 milestone and automated gates
A1–A3 are not satisfied. No measured attempt is authorized.

## Approved scope and input binding

| Coordinate | Bound value |
| --- | --- |
| Campaign / role | `golden-backtest-v1` / configured canary (`unscored`) |
| Attempt | `BCVE-6124 / unified / trial 1 / attempt 1` |
| Canary execution head | `c6660a8c0e0be0944e68cda4e748c08570a0ab2d` |
| Canary execution tree | `0ba28b9a261017bba3c9f8e45bcd8553de652cfc` |
| Locked QPO commit | `813ad29ccbd4034040e2710e371dcdc00ff02128` |
| Approved input-lock digest | `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` |
| Approved corpus-tree digest | `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf` |
| Approved trial-1 manifest | `dbb73223ce601286509632659642a4e5d6b44f4a3378bdd43a5e7f347eda597d` |
| Attempt materialized manifest | `df78572c1faae07c61a1d52f826d2d6bf0aac4480d086cee6a64bd1b8977e699` |
| Materialization receipt | `477401d27e082e065a4049ae12bc3ae80f2ad2b4faa9531580966966ac074b1a` |
| Parent runtime receipt | `c351310bac1f3a15f8f21f5312f9b674ee358286644a1267599cf5f3cc67451c` |

The operator approved the input-lock and corpus-tree digests before the canary.
The public input flow then returned `INPUTS_PREPARED` and `INPUTS_VALID`.

## Public CLI result

The production runner required an absolute attempt-local parent runtime receipt;
the short README example omits that flag. The first invocation was rejected
before attempt creation. After supplying the exact-coordinate parent receipt,
the unchanged public `run` command created attempt 1 and QPO halted in Phase 0:

```text
HALT_DESIGN_LINK_UNCONFIRMED
PHASE: phase0
FEATURE: BCVE-6124
```

Campaign state records the attempt as `qpo_paused`, `terminal: false`. Its
durable hashes are:

| Artifact | SHA-256 |
| --- | --- |
| `campaign-state.json` | `8df17fa4091dc010e812936e2935df723a3ff668e92e6b8bf3175004aa0efb12` |
| `events.jsonl` | `3661223f6c1cc16198e1b241cda4250ce191b889f9887a442b73c4ad4d177fb1` |
| attempt `task.json` | `8b41d216dbd30c2b4b1b2c83820d1250bebf14f8aa8ca434b1080a8626724be8` |
| attempt `run.json` | `1ba33378bf8df7abe88532673e538aa608790e05f377a254f1273282ae09cb01` |
| attempt `trace.jsonl` | `4c74b86277734340cdb4fe1051bffa4576c734b277b5c78b7ffe0f456205529d` |

## Root-cause evidence

The authorized case capture request contains the approved Confluence design URL
`https://microstrategy.atlassian.net/wiki/spaces/EE/pages/5954437310/26.09+-+Google+Maps`
(request SHA-256
`c8f8d80b36963130498e291abcb689f7923cf07cb06afcfbbae47102a8b8343c`).
The approved manifest correctly marks the Confluence family `frozen` and carries
the materialized design artifacts, but it carries neither the authorized design
URL nor another Phase 0 design-decision field. Consequently the attempt's
`task.json` has both `seed_confluence_url: null` and `design_decision: null`.

This is a contract gap between the approved unified package and the pinned QPO
Phase 0 gate. Repairing it requires an explicit harness/input-contract change;
editing the immutable attempt or selecting `--no-design` would invalidate the
approved evidence and is prohibited.

## Stage 3 verification

| Gate | Result | Evidence |
| --- | --- | --- |
| A1 — exact validity | **NOT RUN / BLOCKED** | The recovery contract forbids evaluation without a terminal QPO receipt. No answer evaluator or semantic judge was opened. |
| A2 — terminal validity | **FAIL** | Scoped `verify` exited 1 with `CAMPAIGN_CLI: trusted trial verification failed`; terminal stage rows: `0/14`; no `QPO_TRIAL_COMPLETE`. |
| A3 — remains unscored | **FAIL-CLOSED / UNSCORED** | Scoped `report` exited 1 with `CAMPAIGN_REPORT: no reportable evaluation receipts in requested scope`; the evaluation directory is absent, so the canary contributes to no denominator. |

No QPO spawn manifest was emitted, no child agent was dispatched, and no exact or
semantic evaluation receipt exists. `BCVE-6124` attempt 2 and every BCFR/BCED
trial directory remain absent. No measured attempt was started.

## Acceptance request

`CANARY-ACCEPTANCE: REJECT`

Keep Stage 4 blocked. Before any resume or new attempt, approve a bounded
remediation that projects the already authorized design decision through the
portable input/public invocation contract, verifies it with a failing-first
regression, and determines whether the same paused identity can be resumed under
the operator-decision-receipt recovery rule without changing approved bytes.
