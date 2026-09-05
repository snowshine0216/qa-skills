# Where does RCA and regression classification already live on disk?

Ticket: `.scratch/customer-defect-trends/issues/03-where-rca-and-regression-already-live.md`

Counts were taken on 2026-09-04 from this worktree’s skill/schema files and from the primary checkout data root `/Users/xuyin/Documents/Repository/qa-skills/output/` (plus sibling `knowledge/`). The worktree has no `output/customer-defect-analysis/` or `output/rca/`. `~/.qa-skills/output/rca` is absent.

No customer text, ticket descriptions, or excerpt bodies are quoted below. Issue keys are identifiers.

## Customer Defect Analysis (CDA)

**Code.** `skills/customer-defect-analysis/`. Inspect requires `analysis/causation.json` plus readable projection `analysis/root-cause.md` (`skills/customer-defect-analysis/SKILL.md` lines 30–32, 73–75).

**Live path.** `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-analysis/<ISSUE_KEY>/analysis/`.

**Ledger schema (first-class regression + RCA).** `classifyEvidence` writes independent `scopeDomain` and `changeStatus` (`skills/customer-defect-analysis/scripts/lib/causation/classification.mjs` 6–20, 66–70):

- `scopeDomain`: `product-code` | `upgrade-migration` | `environment-config` | `unsupported-capability` | `unresolved`
- `changeStatus`: `proven-regression` | `suspected-regression` | `no-regression-evidence` | `unresolved`

`causalStatus` is a separate axis (`skills/customer-defect-analysis/scripts/lib/causation/ledger-contract.mjs` 1–6): `established` | `proximal-mechanism` | `unproven` | `unresolved`.

Required ledger arrays (`ledger-contract.mjs` 27–35): `observedFacts`, `inferences`, `unknowns`, `hypotheses`, `discriminatingTests`, `mechanismChain`, `candidateChanges`. `schemaVersion` must be `1` for the validator (`ledger-validation.mjs` 153–158). `proven-regression` additionally requires `equivalenceMatrix` with `good` / `bad` / `same` (`references/inspect.md` 196–213; `proof-validation.mjs` 12–25). Candidate role `introducing` requires `changeStatus` `proven-regression` (`proof-validation.mjs` 121–122).

Readable projections: `analysis/root-cause.md` and generated Jira section `renderCausalEvidenceSection` in `analysis/jira-comment.md`.

**Counts (live CDA tree, 12 issue directories).**

| Key | `causation.json` | `root-cause.md` | `jira-comment.md` |
|---|---|---|---|
| BCDA-11170 | no | yes | no |
| BCDA-11213 | no | no | no |
| BCDA-11406 | no | no | no |
| BCDA-11425 | yes | yes | yes |
| BCDA-11448 | yes | yes | yes |
| BCDA-11454 | yes | yes | yes |
| BCDA-11455 | yes | yes | yes |
| BCDA-11479 | yes | no | yes |
| BCIN-9489 | no | no | no |
| BCIN-9684 | no | yes | yes |
| BCVE-10019 | no | no | no |
| BCVE-10283 | yes | yes | yes |

- Keys with a ledger (`causation.json`): **6 / 12**
- `root-cause.md`: **7** (two without a ledger: BCDA-11170, BCIN-9684)
- `changeStatus` on the 6 ledgers: `no-regression-evidence` 3, `suspected-regression` 1, `unresolved` 1, `proven-regression` 1
- `scopeDomain`: `product-code` 4, `unresolved` 2
- `causalStatus`: `established` 2, `unproven` 2, `proximal-mechanism` 1, `unresolved` 1
- `schemaVersion`: `1` on 5 ledgers; BCDA-11479 is `2` and adds `failureLayer` / `failureLayerEvidence` (not in the v1 contract)
- Only BCVE-10283 has `equivalenceMatrix` and `changeStatus: proven-regression`

**`proven-regression` besides this tree.** Primary-output string hits: only BCVE-10283 `causation.json`, `root-cause.md`, and `jira-comment.md`. Not present in triage closed records, strategy-knowledge articles, or rca output.

Sibling eval trees (not the live CDA skill tree):

- `output/customer-defect-analysis-evals/`: 7 `causation.json`; `changeStatus` `no-regression-evidence` 5, `unresolved` 2; **0** `proven-regression`
- `output/skill-evals/`: 2 `causation.json`; both `no-regression-evidence`

Repo occurrences of the token `proven-regression` otherwise: CDA classification/validation/tests/evals, `references/classify.md`, `docs/superpowers/plans/2026-08-26-causal-rca-hardening.md`, `CONTEXT.md`. Those are code/docs, not persisted run ledgers.

**Sanitized?** No. The ledger is free-text statements plus evidence locators. Several keys keep unsanitized ticket notes / `jira-raw.json` / `comments-plain.txt`. Network dumps `analysis/network/captures.json` redact keys matching authorization / cookie / password / token / secret to `[REDACTED]` (`references/inspect.md` 85–102). That is capture-key redaction, not a sanitized closed-knowledge record.

## rca skill

**Code.** `skills/rca/SKILL.md` 35–56; `skills/rca/scripts/run.mjs` 29–42. Writes `output/rca/<ISSUE_KEY>/` with `rca.md`, `context.json` (raw fetched Jira/GitHub), `run.json`.

**RCA field.** Document structure is eight markdown sections: Incident Summary, References, What Happened, Five Whys, Why It Was Not Discovered Earlier, Corrective Actions, Preventive Actions, Automation Status. No `changeStatus`, `scopeDomain`, `causalStatus`, or `lessons.rootCause`.

**Regression field?** Not first-class. Prompt section 8 is prose: whether an automated test covers “the regression” (`skills/rca/scripts/lib/build-rca-prompt.mjs` 7–42).

**Live counts.**

- `/Users/xuyin/Documents/Repository/qa-skills/output/rca`: **absent**
- `rca.md` under primary `output/`: **0**
- `output/rca-orchestrator/2026-03-29/rca/`: empty directory (no files)
- `~/.qa-skills/output/rca`: absent

**Sanitized?** No live artifacts. Contract would persist unsanitized `context.json`.

## Stage 5 closed-defect records

**Contract.** `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md` 39–68. Implementation: `skills/customer-defect-triage/scripts/lib/knowledge/record.mjs` 7–13, 21–34; persistence paths `scripts/lib/knowledge/paths.mjs` 8–32: `issues/{issueKey}/closures/{closureRevision}/closed_defect_record.json` plus `closed-defect.md`.

Record fields: `schemaVersion` (1), `issueKey`, `lifecycleGeneration`, `closureRevision`, `closedAt`, `jira` (`status`, `resolution`, `primaryOwnerAccountId`), `triage` (`reproductionState`, `informationState`), `lessons` (`rootCause`, `workaround`, `fix`, `acceptedOwnershipFacts`), `provenance`, `knowledgeReadiness`, `supersededByReopen`.

`lessons.rootCause` items: `evidenceId`, `excerpt`, `authorKind`, `environment`, `sourceKind` (`lessons.mjs` 8–15). Built from observation `outcome === root_cause_identified` (`lessons.mjs` 3–5, 30–35). Excerpt cap 240 plus secret scan (`excerpts.mjs` 4, 14–17). Design: “No closed record contains raw customer content, credentials, or private connection details.”

**Regression field?** No. Closed records have no `changeStatus` / `proven-regression`. Stage 5 gate compiled drafts use wiki frontmatter `tags: [regression]` (tag string, not CDA enum).

**Live inventory.** Canonical production path `output/customer-defect-triage/issues/` is **absent**. No `closed_defect_record.json` outside `gates/stage-5/`.

**Gate replay only** (`output/customer-defect-triage/gates/stage-5/`), report `knowledge-sync-report.json`: `operationalCount` 3, `rawCount` 3, `draftCount` 2, `rejectedCount` 1, `supersededCount` 1.

| Identity | `lessons.rootCause` length | `knowledgeReadiness.status` |
|---|---|---|
| BCDA-10880 gen 1 | 1 | `ready` |
| BCDA-10880 gen 2 | 1 | `ready` |
| BCDA-10881 gen 1 | 0 | `incomplete` (`missing-reusable-lesson`) |

File count: **6** `closed_defect_record.json` (3 identities duplicated under `gates/stage-5/issues/` and `gates/stage-5/knowledge/raw/customer-defect-triage/`). Non-empty `lessons.rootCause`: **4 files / 2 unique records**. Events: `knowledge-events.jsonl` only under those two gate issue dirs.

Compiled drafts (gate, not `knowledge/`): `gates/stage-5/knowledge/operational/closed-defect-bcda-10880-BCDA-10880.md` and `...-2.md`; `source: customer-defect-triage/BCDA-10880`; `status: draft`; `tags: [regression]`.

**Sanitized?** Contract yes (bounded excerpts, secret scan, fail-closed validator `skills/strategy-knowledge/scripts/lib/ingest/customerDefectRecordValidator.mjs`). These bytes are fixture-replay artifacts, not a live closure population.

## strategy-knowledge operational/raw articles from closed Customer Defects

**Contract.** Collect source `customer-defect-triage` copies `closed_defect_record.json` + `closed-defect.md` into `knowledge/raw/customer-defect-triage/<issueKey>/<closureRevision>/` (`skills/strategy-knowledge/SKILL.md` 179–184).

**Live `knowledge/` (primary checkout and this worktree).**

- `knowledge/raw/customer-defect-triage/`: **absent**
- `knowledge/raw/` present sources: `qa-plan-orchestrator`, `qa-browser-test`, `defects-analysis`, `_promote` — not `customer-defect-triage`
- `knowledge/domain/` (13 md-like) and `knowledge/operational/` (9 md-like): **0** articles with `source:` `customer-defect-triage/...`
- Source-prefix histogram (domain+operational): `qa-plan-orchestrator`, `qa-browser-test`, `legacy-capability-research`, `manual` — no closed-defect ingest
- One domain article `source` string mentions key BCDA-10101 as a `qa-browser-test` scenario; that is not a CDA ledger or Stage 5 closed record

The only customer-defect-triage compiled articles on disk are the two Stage 5 gate drafts listed above, under `output/customer-defect-triage/gates/stage-5/knowledge/operational/`, not under `knowledge/operational/`.

**Regression / RCA fields on wiki articles?** Frontmatter `source`, `tags`, `status`. No `changeStatus`. Gate drafts tagged `regression`. Body is compiled from sanitized closed summaries (`summary.mjs` 6–24), which list `Root cause` excerpts when `lessons.rootCause` is non-empty.

## Triage observation outcomes `root_cause_identified`

**Contract.** `OBSERVATION_OUTCOMES` includes `root_cause_identified` (`skills/customer-defect-triage/scripts/lib/observation/schema.mjs` 7–11). Observation item keys: `evidenceId`, `authorKind`, `sourceKind`, `createdAt`, `environment`, `outcome`, `confidence`, `excerpt` (max 240) (`schema.mjs` 22–24, 67–71). Result schema id `customer-defect-triage/observation-result/v1`. Sanitizer version `customer-defect-triage/observation-sanitizer/v1` (`schema.mjs` 5–6, 73–81).

**Live `observation-result/v1` documents:** **0**. Schema id appears in `runtime/version-bundles/promoted*.json` (registry), not as result files.

**Where `root_cause_identified` exists on disk under triage output:**

1. Stage 2 **golden A4** evaluations, attempts v2–v7: `gates/stage-2/attempts/v{2-7}/automated/A4/evaluation.json`. Each file’s nested `actual` observations include **1** `root_cause_identified` (issue BCDA-10880) among fixture outcomes (`confirmed` 6, `root_cause_identified` 1, `environment_blocked` 1, `not_reproduced` 2, `information_requested` 1). Also in matching `eyeball/E1/chronological-evidence.md`.
2. Repo test fixtures (not output): `skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json`, `closure-timeline.json`, Stage 2 fixtures.

**Current sealed Stage 2 A4** `gates/stage-2/automated/A4/evaluation.json`: 6 fixture keys (BCDA-10880, BCDA-10891, BCFR-5851, BCDA-10742, BCDA-10700, BCDA-10877); compares `reproductionState` / `informationState` / `evidenceRefs` only; **does not** contain `root_cause_identified`.

**Real E2 `validated-result.json` (5 copies, all issue BCDA-10700):** schema `customer-defect-triage/real-e2-validated-result/v{2,4,5,6,7}`. 16 observations each; item keys `confidence`, `evidenceId`, `outcome`; **all** `outcome: inconclusive` (not in v1 `OBSERVATION_OUTCOMES`); no `excerpt`; **0** `root_cause_identified`.

**Sanitized-observation-evidence** (7 copies under Stage 2 A2): schema fields `authorKind`, `createdAt`, `environment`, `evidenceId`, `sourceKind` — **no** `outcome` field.

**Ad-hoc subject run (not observation-result schema).** `output/customer-defect-triage/BCDA-11474/runs/20260903-inhouse-reproduction/ledger/observations.json` top keys: `issue`, `environment`, `project`, `dataset`, `reproduction`, `control`, `classification`, `regressionInvestigation`. `classification` has `scopeDomain`, `changeStatus`, `causalStatus`, `qualification`. Observed enums: `scopeDomain: product-code`, `changeStatus: regression` (**not** in CDA `CHANGE_STATUSES`), `causalStatus: confirmed` (**not** in CDA `CAUSAL_STATUSES`). Unsanitized free text present. This is not `causation.json` and not `observation-result/v1`.

`output/customer-defect-triage/BCIN-9765/runs/20260904-inhouse-repro/reports/root_cause_investigation.md` exists as prose; no ledger fields counted above.

Board ingest `runs/` (~864 `state.json` / `phase-manifest.json` dirs) has no observation-result or `causation.json`.

**Sanitized?** Observation contract yes. Golden A4 / chronological evidence still carry fixture excerpts. Real E2 results have no excerpts. BCDA-11474 ledger is not the sanitizer schema.

## Summary table

| Store | Path | Count | Regression field? | RCA field? | Sanitized? |
|---|---|---|---|---|---|
| CDA live | `output/customer-defect-analysis/<KEY>/analysis/` | 12 keys; **6** `causation.json`; **7** `root-cause.md`; **1** `proven-regression` | Yes: `changeStatus` | Yes: `causalStatus` + `root-cause.md` | No (network key-redact only) |
| CDA evals | `output/customer-defect-analysis-evals/`, `output/skill-evals/` | 9 `causation.json`; 0 `proven-regression` | Yes: `changeStatus` | Yes: `causalStatus` | Eval workspaces, not a sanitized inventory |
| rca skill | `output/rca/<KEY>/` | Tree **absent**; **0** `rca.md` | No (prose §8 only) | Yes, if written: 8-section `rca.md` | N/A; `context.json` would be raw |
| Stage 5 closures | `output/customer-defect-triage/gates/stage-5/` only; live `issues/` **absent** | **3** unique records (**6** files); **2** unique with non-empty `lessons.rootCause` | No on record; wiki `tags: [regression]` on 2 gate drafts | Yes: `lessons.rootCause` | Yes by contract (fixture replay) |
| strategy-knowledge | `knowledge/raw/customer-defect-triage/` **absent**; `knowledge/domain`+`operational` | **0** CD-triage-sourced articles | No CDA enum | No `lessons.rootCause` in articles | N/A |
| Triage observations | `observation-result/v1` **0** live docs; golden A4 + E2 + 1 ad-hoc ledger | Golden: 1 `root_cause_identified` per v2–v7 A4 file; E2: 16× `inconclusive`; ad-hoc: 1 file | Ad-hoc `classification.changeStatus` (`regression`, non-CDA enum) | Contract `outcome`; E2 uses `inconclusive`; ad-hoc `causalStatus` | Contract yes; ad-hoc no |

## What does not exist

- Live `output/rca/` and any `rca.md`
- Live operational closure inventory at `output/customer-defect-triage/issues/`
- `knowledge/raw/customer-defect-triage/` and any reviewed/draft article in `knowledge/` sourced from closed Customer Defect records
- Any `customer-defect-triage/observation-result/v1` result document on the primary checkout
- `proven-regression` persisted outside the CDA live tree (except CDA code/tests/docs and the same BCVE-10283 readable projections)
- Worktree copies of CDA or rca output
- A first-class regression field on Stage 5 closed records, rca documents, observation-result items, or strategy-knowledge articles (gate wiki tag `regression` is the only non-CDA structured label seen)
