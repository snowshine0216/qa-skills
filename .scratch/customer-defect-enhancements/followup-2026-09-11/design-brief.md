# Plan: Customer Defect Trends follow-up design exploration

## Context (required)

User request, 11 September 2026: redesign the dashboard so report-build release is not mistaken for introducing release; expose missing metric prerequisites; navigate Feature details across releases; connect customer issues to code, applicable tests and learning; discuss interactively and show a prototype before finalizing the follow-up implementation plan.

Current worktree has staged introduction-lineage changes on `codex/cdt-introduction-lineage`. Read [current handoff](../../../docs/handoffs/2026-09-10-customer-defect-enhancements.md). Preserve all existing staged/unstaged work and the running `:4320` service. This is a new planning/prototype iteration, not authorization to accept introduction drafts, recrawl Jira, publish findings or change production UI.

The earlier enhancement plan is approved; its contracts and later cohort/lineage decisions are inputs. Follow-up recommendations that change those decisions require explicit discussion. Do not reset old tickets to unresolved or assume earlier implementation is absent.

## Decisions likely to change (required)

| Decision | Proposed for discussion | Alternative | Reversal cost |
|---|---|---|---|
| Landing question | Customer experience first, with separate released-feature quality | Release quality first; or equal views | Medium: navigation/cohort state |
| Release meaning | Separate report-build grouping, introducing-change release and Jira Feature release; deployment remains independent | One global release filter | High: misleading joins/denominators |
| Evidence display | Accepted, proposed and unknown visible independently | Drafts look like accepted escape outcomes | Medium: filters/drilldowns and aggregate reconciliation |
| Missing metrics | Show measured facts first; missing metrics have prerequisite/next-step cards | Long raw metric-ID table | Low/medium |
| Findings | Distinguish evidence observations, comparative findings and preventive action status | Empty statistical Findings table | Medium: source/proof contracts |
| Prototype host | Isolated read-only replica of `/` using the existing visual context, with three `?variant=` layouts | Inject prototype variants into live dirty production rendering | Low; separate host protects ongoing staged work |

## Assumptions & open questions (required)

The user was asked which question should lead the landing page. No answer has been assumed as final. Explore three structurally different variants: customer overview, cross-release matrix, and investigation workspace. The same safe evidence is used in all variants; no invented release counts, test passes or accepted actions. A prototype option is not a resolved design decision.

Prototype release choices cover full 25.12 inventory plus other lineage-supported releases with explicit inventory-unavailable states. The inspection will determine whether missing metrics are missing data, missing acquisition/projection wiring or intentionally deferred policy.

## Out of scope (required)

Production implementation, mutations on `:4320`, auto-acceptance, live external acquisition, commits/PRs, or finalizing the follow-up plan before user feedback.

## Steps

1. Inspect current manager UI, source contracts and lineage with safe aggregate extraction.
2. Build a disposable multi-file plain HTML/CSS/JS prototype at `prototypes/dashboard-followup/` beneath this directory. Preserve the existing typography and domain language; make three layouts switchable via URL and floating controls.
3. Use Playwright to inspect desktop/mobile and exercise variant, release, evidence and metric controls. Save evidence at primary checkout `output/playwright/customer-defect-trends-followup/2026-09-11/`.
4. Present the runnable prototype and concrete design questions. Capture user decisions; only then draft/finalize staged implementation and acquisition gates from the original plan.

## Verification (required)

### Automated checks (blocking)

Prototype unit tests: none — reversible throwaway layout, with browser interaction checks instead. No production correctness claim.

| Check | Command | Pass criterion |
|---|---|---|
| JS syntax | Run `node --check` individually for every `src/*.mjs` in the prototype directory | Every module exits 0 |

### Eyeball checks (human, evidence pre-captured)

| Check | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|
| Three information hierarchies | Prototype URL on separate local port; `?variant=A/B/C` | Structural differences are visible; report-build and introducing release cannot be confused | Primary output `playwright/customer-defect-trends-followup/2026-09-11/` |
| Release and evidence interaction | Select25.11/25.12; open linked defect and missing-metric detail | No fabricated feature census or test results; accepted/proposed/unknown state explicit | Same evidence family |
| Desktop/mobile | 1440×1000 and390×844 | No horizontal page overflow/clipped actions; matrix may scroll within its own region | Same evidence family |
