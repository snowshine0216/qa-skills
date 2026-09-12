# Evidence acquisition and first pilot

Planning revision: 11 September 2026. Companion to the [follow-up plan](enhancement-plan-draft.md) and the existing [quantitative contract](../quantitative-contract.md). No acquisition, acceptance, publication or prototype changes are performed by this document.

## First usable outcome

A reader can select a customer issue, see the accepted introducing source and its source-release label, inspect the relevant code change, and distinguish recovered historical test evidence from later tests. Each missing relationship names a searched scope, reason and next lookup. Measured facts carry exact members and provenance. This is a useful first outcome even when historical test retention prevents a complete chain; it must not be presented as completed causal proof.

The first pilot is deliberately a case-traceability pilot, not a representative statistical sample. Comparative analysis requires an independently acquired release/change population later.

## Proposed pilot records

| Cases | Captured introducing evidence | What this exercises | Evidence still needed |
|---|---|---|---|
| BCIN-6936, BCIN-6968 | Feature BCIN-9122, source release 25.11; customer report-build 25.12 | Two complaints reuse one source capture but retain separate behavior/applicability judgments | Actual product change/revision and release containment; versioned historical plans and applicable attempts |
| BCDA-9507 | Defect DE332316, source release 25.08, web-dossier PR20507 | Defect-as-introducer; shared mechanism across report builds; code→behavior link | Relevant PR files/revisions, affected artifact/browser configuration, original test identities, causal replay evidence |
| BCDA-8065 | Feature BCDA-6766, source release 25.12 | Same-release source without assuming report-build proves introduction | Relevant change/artifact/plan/attempt chain |
| BCFR-4871 | Reviewed unknown source | No source must remain unknown, with search scope and next action | Behavior/component discovery; no invented Feature or negative test claim |
| BCED-4942 | Other source NDE-iframe, source label 26.02, report-build 25.12 | Conflicting-looking release labels and non-Feature identity | Source-label provenance, introducing versus exposing role, actual version/activation chronology |

BCDA-9507's related records QAC-500, BCDA-8344, BCDA-8580 and BCDA-8020 are discovery leads. QAC-500 is outside the current Trends population; the other three are other report-build cohorts. Preserve their source scope. Shared lineage is not sufficient to merge them into one canonical defect family, count them as pre-release test detections, or infer an actual test execution.

The discovered BCIN-9122 August 2026 planner/browser artifacts target Library 26.09, not historical 25.11. Preserve them as later evidence and a negative historical-applicability fixture. Tool-repository SHA, file mtime and matching Feature key cannot substitute for tested product identity or historical availability.

## Acquisition order and ownership

Ownership below names software responsibilities, not assignments to particular people. All source readers are read-only; assessment and external action approval remain separate.

| Step | Existing owner / reuse | Acquisition output | Completion gate |
|---|---|---|---|
| 1. Freeze context | Trends `source/`, `introduction/`, `refresh/` | Active population receipt; accepted decisions and lineage revision; raw report-build and separate Defect Release labels | Capture denominators and hashes before joins; drafts distinguishable; retain conflicts and missing labels |
| 2. Inventory release sources | Trends `analytics/releaseCohortRead`, configured Jira query, `delivery/` | Full Jira Feature census for 25.12, then 25.11, then 25.08; query, paging, exclusions and completeness receipts | Do not run another live ingest until per-cohort persistence is implemented; source-label-only releases remain browsable without a fabricated census |
| 3. Capture code evidence | Trends PR discovery/harvest plus `delivery/`; GitHub provider | PR identity, base/head/merge revisions where available, files, eligible line counts, timestamps, role evidence, raw capture hash | PR is not automatically delivered; no merged-but-excluded change counted as shipped; preserve missing roles |
| 4. Resolve artifacts | Fix-tracker containment contracts through Trends `investigation/containment` and `delivery/artifact` | Component/source revision or digest, release inclusion, predecessor relationship and relevant dependencies/configuration | Containment, deployment and activation remain distinct; unknown deployment is allowed but blocks claims requiring it |
| 5. Find historical definitions | Trends `evidence/collect`, planner/portal/Confluence/XMind readers | Versioned requirement/scenario/assertion inventory, source locators, trustworthy availability time, search receipts | Retrieve relevant page/attachment content and version, not only a search hit. Current content or a post-cutoff plan cannot certify pre-release coverage |
| 6. Find actual execution | Trends `evidence/execution` and injected execution-store readers; original QA manifests/journals | Plan/scenario/check/attempt references, all result states, product artifact/config/data/upgrade identity and timestamps | Preserve original v2/v3 contracts; original run evidence establishes execution, not the plan or a related Jira ticket |
| 7. Compute applicability | Trends `evidence/applicability`, `analytics/matrix`, `classification/` | Requirement × relevant change × artifact/config cells with supported/gap/unknown status | Exact identity or documented relevant-content equivalence; timing alone is insufficient; no-test/missed-test require historical inventory proof |
| 8. Assemble investigation | Trends `investigation/` consumes CDA and containment evidence | Supported descriptive findings, case mechanisms/proof state, counterevidence, linked gaps, next discriminating check | Accepted source tag is not CDA proof. Findings without mechanism proof remain observations or investigation leads |
| 9. Link prevention | Trends `prevention/` consumes reviewed Gap-miner proposals and approved actions | Finding→approved action→control/check version→faulty/fixed replay→later applicable attempt→outcome observation | A candidate is not approved, an authored test is not executed, and execution is not proven prevention effectiveness |

The initial acquired Feature inventory still follows the approved five-project/QA-owner query. A Jira Feature release cohort is not a complete census of shipped product changes. Changes without Feature tickets, repairs and backports require release/artifact/repository inventory and must be labelled as additional change coverage. Do not silently expand the approved Feature query or claim it covers all code churn.

## Required acquisition receipts

Every source family records `sourceKind`, scope/query, source locator/version, retrieved time, trustworthy historical availability when known, content hash, adapter version, pagination/completeness, retention/access limits, identity status, and the dependent complaint/change IDs. Store product identities separately from tool-checkout provenance.

Each attempt ends with one of: captured; not found in the declared scope; permission denied; unreachable; truncated; historical version unavailable; unsupported format; identity unresolved. Record the exact next source or action and a reason. No data is not measured zero, and an exhausted bounded search is not universal absence.

Cache captures by source identity + version/hash so related defects reuse immutable evidence. Record per-complaint applicability separately. Late-arriving historical sources invalidate dependent absence claims. A correction to lineage invalidates related cohort memberships, metrics and findings without requiring another Jira census fetch.

Use the primary campaign output root and its existing structured snapshot/run layout. Extend the owning domain's documented layout before implementing new sidecars; tests use injected temporary roots. Keep raw restricted captures separate from sanitized metric, model and export inputs.

## Metrics by evidence availability

1. **Existing capture:** source counts, accepted/pending lineage counts, PR capture completeness, captured PR LOC and explicit scope disclosures. Correct misleading derived values first.
2. **Additional repository capture:** activity/spread/repeated churn; delivered and relative churn only when release containment and a compatible predecessor baseline exist.
3. **Historical test integration:** requirement coverage, execution/pass coverage, applicability gaps, revalidation, yield and infrastructure failures. Some require new calculators as well as new source inputs; see [metric worklist](metric-fulfillment.md).
4. **Comparable outcomes:** matched T/C and overlap, mature change-level outcomes, measured delay, and comparative findings. Need resolved attribution, confirmed family/channel data and eligible non-escape units.
5. **Optional external evidence:** instrumentation, compatible exposure, CDA proof and preventive-effectiveness outcomes. Track prerequisites and remain withheld until actually supplied.

Do not schedule these as “make every metric numeric.” Completion means every catalog metric has a tested calculation path, a real acquisition path or an explicit unavailable/deferred outcome, plus honest reader state. Quantitative pilot results may remain sparse.

## Comparative analysis protocol

Reuse the four accepted hypotheses in the quantitative contract: contract-change/validation, late-change/revalidation, upgrade-path coverage and repeated-repair verification. Freeze factor definitions, time cutoff, product/component/surface scope, observation window and eligibility before inspecting comparative outcomes. Outcome-derived hypotheses are exploratory.

For each eligible contrast, publish the four cell counts, exact change members, missing/immature exclusions, within-group outcome proportions and the selected uncertainty method. No eligible denominator means not evaluable. Zero outcome cells may be reported as observed counts, but do not invent finite risk ratios with undisclosed corrections. Preserve supporting and contradictory cases.

Known source release labels and report-build cohorts do not by themselves establish comparable exposure or observation age. Surface/capability mappings need provenance and classification state. Unknown outcomes cannot become non-escape controls; the current two positive resolved Features are not a representative release risk estimate. No fitted prediction model, AI-attribution score or population causal-effect estimate is added by this follow-up.

## Pilot acceptance packet

- All six pilot cases have a source receipt trail and a status/reason at every evidence step; nothing disappears on unknown source or non-Feature introducer.
- Positive data-backed example where retained sources permit it; if none permits historical linkage, report that explicitly with the scoped retrieval receipts. Do not claim the end-to-end evidence chain is complete.
- Two distinct persisted release bundles can be read and switched without cross-contamination; one deliberately uncollected release shows that state.
- Fixtures cover same-release, earlier-release, later-label exception, unknown source, duplicate/shared source, post-cutoff plan, missing artifact, equivalent backport, skipped/failed/rerun attempt and missing exposure.
- Every computed metric reconciles to its source members; every withheld metric names the prerequisite and next acquisition action. No unrelated 25.12 metric relabelled as 25.11.
- The restored investigation prototype stays unchanged during planning. The future backend can be tested independently; a new investigation layout waits for the user's example.
