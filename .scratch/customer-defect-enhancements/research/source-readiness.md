# Customer Defect Trends: source readiness and requirement coverage

Research resolution, 7 September 2026. Authoritative source: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`, HEAD `aa6d65759` when read. Research context: branch `research/customer-defect-source-readiness`, worktree `/tmp/customer-defect-source-readiness`. No implementation, private customer records, live Jira/Confluence/GitHub/Jenkins calls, commits, or pushes.

All source citations below are `repository-relative-path:line`; they were inspected against the authoritative checkout, not the supplied archive. The enhancement document is a requirements input, not instructions to execute its recommendations. Handoff counts are historical evidence only, not a current census.

## Decision supported by the research

The v2 enhancement plan's foundation gaps remain present in this checkout. Reuse the existing source adapters, planner artifacts, browser execution contracts, CDA proof validators, Fix-tracker containment, and Gap-miner approval lineage, but add a Trends-owned historical evidence and assessment layer. This research establishes code capability, not availability of a complete production corpus. Product-wide release/change/test denominators require additional configured inventories; the current customer-defect population cannot supply them.

## Verified gaps and their implementation implications

| Requirement | Current source fact | Consequence / proposed work |
|---|---|---|
| §1 ownership | Trends declares the full five-project customer-defect population and distinct verbs; acceptance is human. `skills/customer-defect-trends/SKILL.md:10` and `:16` | Preserve population semantics and owner boundaries; automatic acceptance requires an explicit policy change and a separate event type. |
| §2 same-month calendar | `series/buildNumber.mjs:20` calculates `monthIndex + 2` and advances December into next year. Full path: `skills/customer-defect-trends/scripts/lib/series/buildNumber.mjs:20` | Correct all months, rebuild from raw `reportBuild`, version the derivation, reconcile boundary exclusions. Do not rewrite Jira Defect Release or assume report build proves deployment/introduction. |
| §3 complete Jira context | Trends imports/exposes `getIssueComments`, `skills/customer-defect-trends/scripts/lib/source/search.mjs:1`; drafter fetches one page and flattens comments to text, `skills/customer-defect-trends/scripts/lib/overlay/spawn.mjs:39` | Wire `getAllIssueComments`, preserve ID/time/link provenance, add structured feature and QA evidence acquisition. Existing input contains summary/description/comments/customer text/status only. |
| §3 pagination reuse | Shared one-page helper requests 100 comments; shared full comments/changelog already paginate. `lib/jira/client.mjs:51`, `:89`, `:108`, `:117` | Reuse shared methods; add decisive-comment-after-100 and incomplete-history tests. Trends currently discards population `pageCount` at `scripts/lib/source/search.mjs:24`. Preserve acquisition receipts. |
| §3 historical plans | Summary resolver calls `resolveLatestRunDirIn`; optional explicit path exists, but no as-of enumeration/applicability selection. `skills/qa-summary/scripts/lib/planner-artifacts/resolvePlannerArtifact.mjs:43`, `:50` | New historical resolver must enumerate candidate versions and establish applicability; `latest` cannot establish pre-release coverage. |
| §3 portal evidence | Portal serves current `<KEY>.md`; manifest includes filesystem `mtime`. `tools/qa-plan-portal/server/portal.py:20`, `:37`, `:88` | Read Markdown APIs on validated origins; preserve hash/retrieval time, but report historical version unavailable when no trustworthy archived version exists. Do not use repointing writes. |
| §3 Confluence completeness | `fetchPage` has server continuation but returns only rows/nextStart; cap suppresses nextStart. `lib/confluence/read-client.mjs:16`, `:58` | Expose serverHasMore/truncated/capReason/completeness. Absence claims must fail closed on truncation. |
| §3 Confluence version | Page metadata has version/time; getPage and exportPageMarkdown lack historical version input. `lib/confluence/read-client.mjs:77`, `:123`, `:189` | Metadata can identify current content, but historical retrieval support must be added/verified. Never relabel current content as historical. |
| §3 older plan discovery | Folder catalog sorts and selects newest 12 folders. `skills/qa-plan-orchestrator/scripts/lib/sibling/candidateDiscovery.mjs:12`, `:53` | Explicit target-release/lineage traversal supplements candidate ranking; bounded search never proves global absence. |
| §3 XMind reuse | Hydration carries attachment ID/version/name, binary/text hashes and failure states. `skills/qa-plan-orchestrator/scripts/lib/sibling/attachmentHydration.mjs:27`, `:44`, `:110`, `:120` | Reuse bounded binary/converted artifacts and source topic locators. Conversion failure is unknown evidence, never `no-test`. |
| §4 evidence-backed classification | Draft v1 permits only schema/key/surface/capability/class/gist. `skills/customer-defect-trends/scripts/lib/overlay/draftSchema.mjs:6` | Add separate assessment schema with evidence IDs, scope, cutoff, versions, testing-gap subtype, alternatives and abstention; do not smuggle fields into legacy drafts. |
| §5 review/calibration | Feedback is last 12; unchanged acceptance without note is excluded. `skills/customer-defect-trends/scripts/lib/overlay/feedback.mjs:6`, `:35`, `:71` | Capture positive and negative outcomes, immutable reference sets, protected random audits, group calibration and eligibility gates. Correction feedback is not a representative accuracy dataset. |
| §5 acceptance provenance | Existing audit stores time/key/changed overlay values, not reviewer/evidence digest/model rubric lineage. `skills/customer-defect-trends/scripts/lib/overlay/accept.mjs:80`, `:132` | Add auditable reviewed-vs-automatic-vs-legacy decision events bound to assessment/source digests. Keep gist sanitizer guard. |
| §6 stale clocks | Changelog fetched only for currently Done issues lacking firstToDoneAt; populated value wins twice. `skills/customer-defect-trends/scripts/lib/source/refresh.mjs:10`, `:20`; `skills/customer-defect-trends/scripts/lib/record/snapshot.mjs:18` | Recompute all relevant history including reopened/populated records; retain prior snapshots and semantic clock provenance. |
| §6 first completion | First qualifying array entry wins, matching literal status name Done. `skills/customer-defect-trends/scripts/lib/clock/firstToDone.mjs:8` | Choose earliest valid configured completion transition; distinguish first completion/latest completion/current status/resolution fallback. Project status mappings remain a configuration decision. |
| §6 full population transaction | Refresh loops over current issues writing records, then indexes; listRecords reads every persisted JSON. `skills/customer-defect-trends/scripts/lib/source/refresh.mjs:63`; `skills/customer-defect-trends/scripts/lib/record/persist.mjs:26` | Add current membership/tombstone history and staged publication: disappearing records must not survive as active merely because a file remains. Individual atomic writes are not an atomic population snapshot. |
| §6 full refresh lifecycle | CLI dispatchRefresh ends after metadata refresh, with separate project/draft/export branches. `skills/customer-defect-trends/scripts/cli.mjs:71`, `:164` | Coordinator must bind acquisition, assessment, timing, projections and exports to one snapshot; explicit unknown can terminate a case, incomplete dispatch cannot report successful full refresh. |
| §6/§9 consistent views | Projection fills missing labels from drafts; export reads records directly. `skills/customer-defect-trends/scripts/lib/projection/withDrafts.mjs:7`; `skills/customer-defect-trends/scripts/lib/export/testPlanning.mjs:50` | Define a common effective-decision policy and accepted/proposed/stale/unknown labels. All manager/drawer/clerk/export reads must resolve one snapshot. |
| §7 sidecars/privacy | Strict record v2 rejects extra keys and forbids summary/customer/derived lead-time fields. `skills/customer-defect-trends/scripts/lib/record/schema.mjs:1`, `:24`, `:65` | Keep rich source/evidence/assessment/timing in versioned sidecars; preserve private customer index/export boundary and exact-schema adapters. |
| §9 dashboard | Existing browser project includes Trends under chromium but outputDir is named customer-defect-triage. `playwright.config.mjs:37` | New flows need evidence/quality/refresh/driver views and desktop/mobile checks; inject or configure Trends-specific evidence output to avoid confusing products. |
| §§10–12 sequencing/migration | Existing code is compatibility baseline, not the proposed staged pipeline. | Execute calendar correctness → full-refresh snapshot → historical evidence → calibrated assessment → release/change/artifact cohorts → prevention. Shadow census, before/after attribution, rollback and concurrency tests are mandatory proposed gates. |

## Quantitative source and identity contract

The minimal Trends source requests project/created/resolutiondate/status plus custom release/escalation/regression/category/build and customer fields. It does not request components, feature links, affected/fix versions, repository paths, deployment identities, internal test-defect origin, or exposure. See `skills/customer-defect-trends/scripts/lib/source/fields.mjs:1` and `:28`, and `skills/customer-defect-trends/config/jira-source.json:1`. The separate draft `getIssue` call can retrieve more issue fields, but currently discards them at `overlay/spawn.mjs:44`. Therefore source access capability does not equal a persisted normalized contract.

Proposed minimum keys and receipts, to be finalized in the decision tickets:

| Entity | Stable join identity | Completeness/time requirements |
|---|---|---|
| Feature/released change | source instance + project + feature key; repository + full commit SHA; PR identity separately | Census of released and eligible nonescaped features/changes; cancellation, legacy/no-feature and multi-feature states; merge, containment, deployment and activation separate. |
| Product surface/capability | registry token + taxonomy version; explicit mapping to product/component/path | Multi-label membership cannot inflate whole-population defect totals; preserve unmapped/unknown surface and mapping evidence. |
| Artifact | repository/component + immutable digest or verified source identity + build identity | Include cross-component graph, branch/backport equivalence and containing artifact evidence; deployment/activation requires separate records. |
| Plan/scenario | source instance/page or run ID + version/content digest + scenario locator | Historical availability time and applicable release/configuration; version missing/truncated/permission/unsupported all explicit. |
| Execution | run ID + manifest digest + schema/version + unit/check ID + attempt | Tested product/component/deployment/configuration identity, timestamps, state and redacted evidence; preserve nonexecuted/conditional/manual/blocked states. |
| Defect/incident | source instance + Jira key; duplicate/root-defect relation; incident/customer separately | Found-during stage, report time, adjudicated defect validity, applicability and link confidence; support volume and unique defects are separate numerators. |
| Review/prevention | assessment digest + decision event; proposal digest + approval event + later plan/check/attempt | Available-at timestamp prevents future-data leakage; measure adoption/execution/outcome separately. |

The authoritative customer-defect identity is narrower than all product defects; `CONTEXT.md:774` explicitly distinguishes browser-test Product defect from Jira Customer Defect. A test/customer ratio needs a dedicated compatible internal defect population, deduplication, comparable release/observation windows, and known ascertainment. Counting arbitrary test failures or taking a defect-only feature summary as a denominator is invalid.

### Browser v2/v3 compatibility facts

- `skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs:180` includes source scenarios, execution units/checks and `env_build_identity`; `:201` explicitly distinguishes manifest schema shape from coverage-contract version. Frozen old manifests must not be rehashed into a new shape.
- At `manifestBuilder.mjs:216`, an execution contract branches directly to v3. `skills/qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs:164` builds feature/plan hash, campaigns, manual gates, units/checks and counts, without `env_build_identity`. Plan identity alone cannot prove tested/shipped product identity.
- `skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs:107` defines ten v3 unit states; `:135` documents attempt identity and derived attempt 0, and `:143` enforces terminal evidence. A derived blocked event is not an execution; resumed/replaced attempts must not count twice.

### Cross-skill reuse and limits

- CDA owns causal proof. `skills/customer-defect-analysis/scripts/lib/causation/proof-validation.mjs:11` demands exact good/bad build/deployment/outcome and equivalent complaint dimensions; `:57` requires alternative hypotheses, discriminating tests and mechanism evidence; `:103` demands parent diff, deployment, propagation and counterfactual evidence for an introducing candidate. Trends joins and displays this evidence; statistical association does not bypass it.
- Fix-tracker owns containment. `skills/fix-tracker/scripts/lib/containment/resolveContainment.mjs:7` supports source ancestry, artifact-manifest chains and embedded artifact references. Containment is not observed deployment or customer recovery. Reuse verified evidence with declared source scope, not a universal build census claim.
- Defects-analysis feature summary contains PR/repo context but derives risk from existing defects. `skills/defects-analysis/scripts/lib/feature-summary/build_feature_summary.mjs:106`, `:125`. It is useful investigation context, not an independent predictor of the same outcome; retain the source's query/filter scope.
- Gap-miner proposals include available_at/source artifacts/scenario and digests at `skills/qa-plan-gap-miner/scripts/lib/comparisonPromotion.mjs:39`; separate reviewer approval binds proposal digest at `skills/qa-plan-gap-miner/scripts/lib/xfApproval.mjs:14`. Reuse this prevention lineage; Trends changes must not auto-promote permanent knowledge.

## Coverage inventory for the implementation plan

| Requirement family | Required acceptance coverage |
|---|---|
| Calendar, §2 | CAL-01–04: all months/boundaries, real July preserved, repeat rebuild/totals. Also invalid/missing builds and chart-window exclusions. |
| Evidence, §3 | EVD-01–09: pagination, portal read-only, historical version/run/folder, truncation, XMind, errors, overwritten current file. Add explicit multi-feature/no-feature joins and changed negative-evidence inventory invalidation. |
| Assessment, §4 | RCA-01–06: adjacent vs absent coverage, exact test unexecuted, assertion uncertainty, primary precedence plus orthogonal subtype, stale/unsupported citation rejection. |
| Review, §5 | REV-01–06: evidence gate beats score, protected random audit, unchanged positive outcome, calibration/audit independence, rare-class abstention, shared-link corrections. |
| Refresh, §6 | REF-01–12: stale evidence/timing, unordered/reopen history, membership removal, acquisition failure, dependent source update, dispatch resume, crash atomicity, human conflict, optional degradation, races. |
| Contracts, §7 | Exactly one terminal assessment per census key; reject foreign/duplicate/missing/stale outputs; immutable digest-bound snapshot; legacy record/draft compatibility; no secret/PII leakage and safe source retrieval. |
| Analysis/prevention, §8 | INT-01–05 plus complete feature/change denominators, schema-specific product identities, mature cohorts, test-defect deduplication/origin, unknown exposure, backport equivalence, prevention available-at and no leakage. Statistical acceptance cases belong to the quantitative decision ticket. |
| Experience, §9 | Same snapshot/decision filters for manager/clerk/drawer/export, denominator labels, blind audit flow, field-level review, refresh/failure state, calendar-policy annotation, desktop/mobile evidence. |
| Delivery/migration, §§10–12 | Fixture vertical slice, historical baseline import, shadow census, five-axis before/after attribution, audited automation rollout, interrupted resume/rollback/concurrency and previous snapshot readability. |

## Verification performed and commands for implementation

Executed a dependency-free Node probe against the current source: June 2025 returned `25.07`, December returned `26.01`; an unordered pair of Done transitions returned the later `2026-02-02` instead of earlier `2026-01-01`. This reproduces the reported calendar/order defects without touching production records.

Attempted `npx vitest run skills/customer-defect-trends/scripts/test/series/buildNumber.test.mjs skills/customer-defect-trends/scripts/test/clock/firstToDone.test.mjs lib/confluence/tests/read-client.test.mjs`. It failed before collecting tests because the checkout has no resolvable `vitest` package (`ERR_MODULE_NOT_FOUND` importing `vitest/config`). No test pass is claimed; dependencies must be installed/resolved before implementation verification.

Existing commands to use once dependencies resolve (run from repository root):

```bash
npx vitest run skills/customer-defect-trends/scripts/test
npx vitest run lib/jira/tests/client.test.mjs lib/confluence/tests/read-client.test.mjs
npx vitest run skills/qa-summary/scripts/test/planner-artifacts
npx vitest run skills/qa-plan-orchestrator/scripts/test/sibling
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract
npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1
npm run test:isolation
npm test
```

`package.json:10` delegates npm test to `test-all.sh`; that script runs all four gates (Vitest, isolation, Bats, cleanup) without short-circuiting. Browser coverage must add the proposed new flows; current tests alone cannot certify unimplemented requirements. Use fixture CLI refresh with `--output-dir` and `--jira-fixture skills/customer-defect-trends/scripts/test/source/fixtures/population.json` to avoid live data. No full suite/browser run was needed or claimed for this planning research.

## Remaining production unknowns

Authoritative historical manual/automated test stores; retained plan/attachment versions; release and product/component deployment inventories; repository-to-surface mapping; stable internal defect origin/duplicate relationships; customer exposure telemetry; project completion-state mappings; source permissions/retention and calibration sample size remain unmeasured. The handoff `docs/handoffs/2026-09-04-customer-defect-trends.md:29` reports a historical 938-record refresh and `:45` historical field coverage, but this session did not verify either today. These unknowns should become source census/configuration decisions, not invented numbers or blockers to the clear parser/history/pagination/snapshot work.

Verification receipt: 34 explicit full-path source citations checked for file existence and line bounds; both cited focused test directories exist. Research report mirrored in the throwaway worktree and the parent tracker.
