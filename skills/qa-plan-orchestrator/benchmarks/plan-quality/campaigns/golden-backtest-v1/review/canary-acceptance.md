# Stage 3 canary acceptance dossier

## Decision

**REJECT measured rollout.** The bounded frozen-design projection remediation
worked: the existing unscored `BCVE-6124 / unified / trial 1 / attempt 1`
canary passed Phase 0, emitted native relay manifests, and advanced through
Phase 5a into Phase 5b. It still did not reach `QPO_TRIAL_COMPLETE`. Phase 5b
returned the plan to Phase 5a after Phase 5a had exhausted its public five-round
ceiling, and QPO halted with `Phase phase5a exceeded max attempts (5)`.

The Stage 3 milestone and gates A1–A3 therefore remain unsatisfied. No measured
attempt is authorized.

## Approved scope and input binding

| Coordinate | Bound value |
| --- | --- |
| Campaign / role | `golden-backtest-v1` / configured canary (`unscored`) |
| Attempt | `BCVE-6124 / unified / trial 1 / attempt 1` |
| Locked QPO commit | `813ad29ccbd4034040e2710e371dcdc00ff02128` |
| Backtest-only remediation commit | `435254b4` |
| Approved input-lock digest | `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` |
| Approved corpus-tree digest | `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf` |
| Approved trial-1 manifest | `dbb73223ce601286509632659642a4e5d6b44f4a3378bdd43a5e7f347eda597d` |
| Attempt materialized manifest | `df78572c1faae07c61a1d52f826d2d6bf0aac4480d086cee6a64bd1b8977e699` |

The operator approved the input-lock and corpus-tree digests before the canary,
then rejected the first Phase 0 result and approved bounded frozen-design
projection remediation. The operator explicitly required the remediation to be
backtest-only: ordinary/live QPO must continue using the supplied Confluence URL
or its persisted live design map.

## Frozen-design remediation result

The production backtest runtime now reads only the manifest-declared frozen
`context/confluence.json`, revalidates containment, regular-file status, byte
size, and SHA-256, validates its HTTP(S) source URL, and publishes an
attempt-local immutable design-map shard plus receipt. Only
`FQPO_DESIGN_MAP_DIR` is added to the backtest invocation environment. The live
QPO entrypoint and live URL behavior were not changed.

The same paused attempt resumed under canonical operator-decision receipts. It
passed the former `HALT_DESIGN_LINK_UNCONFIRMED` gate and emitted the unchanged
public relay manifests for spine resolution, coverage mapping, subcategory and
top-category drafting, Phase 5a review/refactor, and Phase 5b review. This proves
that the original evidence was present but its design-decision projection was
missing; the bounded adapter fix made that evidence locatable by pinned QPO.

| Artifact | SHA-256 |
| --- | --- |
| attempt-local design map | `231ee2810c90284f9801ef9e1526aa46168ddc2b9511ae6375c68eecee62545b` |
| design-map receipt | `87a2ab6373743ef1423cf5c19c8a0418a443db9f95c5fe86b0d325e1cb97a7bb` |
| `campaign-state.json` | `a638ca9157db044fb4a0ccd517ca9869af214517bc932e20d667a272cca664f7` |
| `events.jsonl` | `1893cac992010f1b5ff29b2ff992338eb2d27ffc50da30d6bc1bca79f57ae028` |
| attempt `task.json` | `0eb74146cd4090495b5b55d23227e1d8bb84848f43f60998e7f21259c1083c63` |
| attempt `run.json` | `1c4c727d388d4cbee24b4cf1151af8438dfb6f62254fa1c066213fbe1cb1589d` |
| attempt `trace.jsonl` | `a3779b7eb09ec2648d8c1a5005edc24d10be6c9045e59b3b7b477b31bc57bf7b` |

## Terminal failure

Phase 5a required five normal reviewer/refactor rounds to satisfy context-audit,
risk-traceability, executable-language, and coverage-preservation validators.
The fifth round passed and QPO advanced to Phase 5b. Phase 5b then returned
`return phase5a`; the next public resume failed before a new manifest could be
dispatched:

```text
Phase phase5a exceeded max attempts (5). This usually means the resume loop has diverged.
```

Campaign state remains `qpo_paused`, `terminal: false`. Fixing or overriding
the review-round ceiling is outside the approved frozen-design projection
scope, so no further mutation or retry was made.

## Stage 3 verification

| Gate | Result | Evidence |
| --- | --- | --- |
| Input integrity | **PASS** | Public input-only verification returned `INPUTS_VALID` after remediation and after the terminal halt. |
| Remediation regression suite | **PASS** | Five focused Vitest files passed: 129/129 tests. |
| A1 — exact validity | **NOT RUN / BLOCKED** | The recovery contract forbids exact evaluation without a terminal QPO receipt. No semantic judge was opened. |
| A2 — terminal validity | **FAIL** | Scoped `verify` exited 1 with `CAMPAIGN_CLI: trusted trial verification failed`; no `QPO_TRIAL_COMPLETE` exists. |
| A3 — remains unscored | **FAIL-CLOSED / UNSCORED** | Scoped `report` exited 1 with `CAMPAIGN_REPORT: no reportable evaluation receipts in requested scope`; no evaluation receipt exists. |

Only `BCVE-6124 / unified / trial 1 / attempt 1` exists. Attempt 2 and every
BCFR/BCED trial directory remain absent. No measured attempt was started.

## Acceptance request

`CANARY-ACCEPTANCE: REJECT`

Keep Stage 4 blocked. A new scope decision is required before changing review
round limits or recovery behavior. The frozen-design projection fix should be
retained because it is backtest-only, regression-tested, and demonstrably
cleared the original Phase 0 failure.
