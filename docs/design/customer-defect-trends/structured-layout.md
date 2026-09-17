# Customer Defect Trends Structured Layout

Read this document before adding or moving customer-defect-trends code, tests, fixtures, or persisted artifacts.

## Rules

- Flat production and test collections are forbidden. Put domain logic below `scripts/lib/<domain>/` and mirror it below `scripts/test/<domain>/`.
- Keep a file directly under `scripts/` only when an external literal-path contract requires an entrypoint (`run.sh`, `cli.mjs`). Entrypoints parse and dispatch; domain logic stays in a domain subtree.
- Production artifacts use the primary checkout via `resolveMainRepoRoot` + `resolveAuthoritativeOutputPath`: `<primary>/output/customer-defect-trends`.
- Never write under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` (Customer Defect Triage’s only production root).
- Never write under `/Users/xuyin/.qa-skills`, `~/.qa-skills`, or a managed worktree’s `output/` tree unless that worktree **is** the primary checkout.
- Tests inject `--output-dir` or a temporary directory. They do not mint the production root.

## Code layout

```text
skills/customer-defect-trends/
├── SKILL.md
├── config/
│   ├── jira-source.json
│   ├── delivery-surface-starter.json
│   ├── rca-class.json
│   ├── evidence-source.json
│   ├── delivery-source.json
│   └── release-cohort.json
├── static/
│   ├── index.html
│   ├── overlay.html
│   ├── theme.css
│   ├── components.css
│   ├── overlay.css
│   ├── overlay-evidence.css
│   ├── metrics.css
│   ├── prevention.css
│   ├── responsive.css
│   ├── app.js
│   ├── manager-events.mjs
│   ├── overlay-app.js
│   ├── api.js
│   ├── overlay-api.js
│   ├── state.mjs
│   ├── overlay-state.mjs
│   ├── escape.mjs
│   ├── render-shell.mjs
│   ├── render-strip.mjs
│   ├── render-rank.mjs
│   ├── render-release.mjs
│   ├── release-controls.mjs
│   ├── render-rca.mjs
│   ├── render-drawer.mjs
│   ├── render-health.mjs
│   ├── render-metrics.mjs
│   ├── render-feature-details.mjs
│   ├── render-findings.mjs
│   ├── render-members.mjs
│   ├── render-prevention.mjs
│   ├── render-overlay-queue.mjs
│   ├── render-overlay-form.mjs
│   ├── render-overlay-panels.mjs
│   ├── render-overlay-shell.mjs
│   ├── charts/{bar,lead-mark,trend,trend-model,trend-delivery}.mjs
│   └── fonts/
└── scripts/
    ├── run.sh
    ├── cli.mjs
    ├── lib/
    │   ├── runtime/{outputRoot,cliDispatch,ingestCohort,introductions}.mjs
    │   ├── source/{jql,fields,search,fixture,refresh,receipts}.mjs
    │   ├── clock/{firstToDone,leadTime,changelog,mapping,parse,timing,timingSchema}.mjs
    │   ├── refresh/{pointer,store,lock,membership,status,digest,previous,optional,stageWrite,resume,start,coordinator,resolve,evidenceWrite,assess,analyticsWrite,caseEvidence}.mjs
    │   ├── series/{defectRelease,buildNumber}.mjs
    │   ├── record/{schema,persist,snapshot}.mjs
    │   ├── projection/{strip,rank,release,rca,split,membership,project,write,withDrafts,health,quantitative,deliveryCalendar,features}.mjs
    │   ├── http/{constants,security,listen,static,reads,overlayReads,overlayReview,writes,router,server,serve,issueDetail,pin,metrics,investigation,prevention,origins,originContext,originSources,originSanitize,publishedReaders,cases,caseContext}.mjs
    │   ├── sanitize/{credentials,pii,gist,draftSource}.mjs
    │   ├── overlay/{accept,registries,queue,draftSchema,spawn,spawnTask,rcaLabels,feedback}.mjs
    │   ├── introduction/{schema,draftSchema,spawn,spawnLoad,spawnTask,accept,stamps,display,source,lineage}.mjs
    │   ├── customer/{parse,index,preview,membership,rank}.mjs
    │   ├── export/testPlanning.mjs
    │   ├── evidence/{schema,identity,completeness,applicability,portal,planner,confluence,xmind,execution,capture,search,sanitize,collect,lookup,summary}.mjs
    │   ├── classification/{schema,confidence,digest,evidenceFacts,evidenceRules,assessmentValidate,assess,batch,effectiveDecision,readerState,assessmentTask,spawn}.mjs
    │   ├── review/{schema,family,sampling,bounds,qualification,adjudication,authorization,withdrawal,metrics,events}.mjs
    │   ├── analytics/{schema,metric,families,ratios,cohorts,surfaces,outcomes,outcomeRecords,coverage,matrix,predictors,contrasts,eligibility,findings,models,paths,summarize,assemble,compute,write,cqtCohort,cqtCohortRead,releaseJql,releaseCohort,releaseCohortRead,introductionDefects,prDiscovery,prHarvest,githubAdapter,churnMajority,prDiffs}.mjs
    │   ├── investigation/{schema,hypotheses,cda,containment,proof,select,batch,assemble,paths,dossier,write,casePacket,caseProjection}.mjs
    │   ├── prevention/{schema,gapMiner,approval,verify,trial,revise,withdraw,adoption,evaluate,paths,dossier,write,assemble,metrics,recommend}.mjs
    │   ├── delivery/{schema,census,roles,artifact,coverage,churn,deployment,digest,sanitize,identityMap,diff}.mjs
    │   └── migration/{schema,paths,provenance,axes,attribute,events,shadow,cutover,rollback,report}.mjs
    └── test/
        ├── runtime/
        ├── source/
        │   └── fixtures/population.json
        ├── refresh/
        ├── clock/
        ├── series/
        ├── record/
        ├── projection/
        ├── http/
        ├── sanitize/
        ├── overlay/
        ├── introduction/
        ├── customer/
        ├── export/
        ├── evidence/
        ├── classification/
        ├── review/
        ├── analytics/
        ├── investigation/
        ├── prevention/
        ├── delivery/
        ├── migration/
        └── browser/
```

This skill does not import `skills/customer-defect-triage/**`, `tools/knowledge-dashboard/**`, or `skills/qa-plan-gap-miner/**`.

## Production output layout

```text
<primary checkout>/output/customer-defect-trends/
├── CURRENT.json                # atomic pointer: snapshotId + reviewRevision
├── refresh.lock                # exclusive refresh lock (reclaimed if pid is dead)
├── records/<KEY>.json          # legacy per-key tree; snapshot refresh writes under snapshots/
├── registries/
│   ├── delivery-surface.json   # living token list (Stage 4)
│   └── capability.json
├── overlay-accepts.jsonl       # overlay accept audit (Stage 4); must survive refresh
├── reviews/events.jsonl        # append-only review events; must survive refresh
├── migration/events.jsonl      # append-only shadow/cutover/rollback events; must not rewrite review jsonl
├── drafts/<KEY>.json           # model drafts; fill manager overlay charts until stamp
├── drafts/introductions/<KEY>.json  # C→Feature drafts; fill Feature details Escape until stamp
├── lineage/<KEY>.json               # v1 cross-release source, retained byte-for-byte for compatibility
├── lineage/<KEY>/current.json       # pointer to the accepted/proposed/unknown current edge revision
├── lineage/<KEY>/revisions/<sha256>.json # immutable source-edge history; corrections supersede, never rewrite
├── runs/pending.json           # unpublished staging pointer (outside CURRENT)
├── runs/<runId>/evidence-acquisition/
│   ├── manifest.json           # pinned keys, repositories, budgetDigest; written before any provider request
│   ├── source-index.json       # contentDigest, representation, byteLength, wireBytesDigest:null
│   ├── receipts/<receiptId>.json
│   └── source/<family>/<digest>  # private canonical-provider-json/v1 or gh-api-json/v1 bytes; never served to the browser
├── snapshots/<snapshotId>/
│   ├── population.json
│   ├── refresh-manifest.json
│   ├── records/<KEY>.json      # ACTIVE keys only
│   ├── history/records/<KEY>.json
│   ├── timing/<KEY>.json
│   ├── evidence/<KEY>.json     # lookup v1 sidecar per active key; do not replace with case packets
│   ├── evidence/cases/<KEY>/current.json            # case-current-pointer/v1 (caseRevision + artifactDigest)
│   ├── evidence/cases/<KEY>/versions/<hex64>.json  # immutable customer-defect-trends-case/v1
│   ├── assessments/<KEY>.json  # Stage 4 terminal assessment per active key
│   ├── receipts/search.json
│   ├── receipts/optional.json  # array; may be empty
│   ├── live/customer-index.json
│   ├── live/issue-preview.json
│   ├── delivery/census.json
│   ├── analytics/metrics.json
│   ├── analytics/families.json
│   ├── analytics/matrix.json
│   ├── analytics/memberships/<metricId>.json
│   ├── analytics/contrasts.json
│   ├── cohorts/<YY.MM>/bundles/current.json # atomic selected complete bundle pointer
│   ├── cohorts/<YY.MM>/bundles/<content-digest>/manifest.json
│   ├── cohorts/<YY.MM>/bundles/<content-digest>/analytics.json
│   ├── cohorts/<YY.MM>/bundles/<content-digest>/features.json
│   ├── cohorts/<YY.MM>/bundles/<content-digest>/prs.json
│   ├── cohorts/<YY.MM>/introductions/<KEY>.json
│   ├── investigation/hypotheses.json
│   ├── investigation/findings.json
│   ├── investigation/batch.json
│   ├── investigation/dossiers/<familyId>.json
│   ├── prevention/actions.json
│   ├── prevention/trials.json
│   ├── prevention/evaluations.json
│   ├── prevention/metrics.json
│   ├── prevention/dossiers/<actionId>.json
│   ├── projections/manager.json
│   └── exports/test-planning.json
├── projections/
│   └── manager.json            # Stage 2+ served tree until snapshot-aware readers
└── live/                       # gitignored product cache (covered by repo `output/*`)
    ├── customer-index.json     # { key, customers: [displayName, …], hasServiceNowCase }; never the Trends record
    └── issue-preview.json      # { key, summary, status, customers }; never the Trends record; no hasServiceNowCase
```

Each release bundle is independently validated before its `current.json` pointer
is replaced. Bundle availability is explicit: `full-inventory`, `lineage-only`,
`not-collected`, `stale`, `partial`, or `failed`; readers must never substitute
another release's metrics or memberships for an unavailable selected release.

Lineage edges retain their target customer issue, source kind/id/release, original
report-build label, decision state, evidence references, reviewer/provenance and
availability/retrieval timestamps. Fields unavailable at acceptance are explicit
`null`, not inferred. The v1 `<KEY>.json` source remains readable; consumers use
the versioned pointer when present. A correction appends a deterministic revision
with `supersedes`, and any downstream acceptance failure restores both the pointer
and complete history to their prior bytes.

Versioned investigation packets are `customer-defect-trends-case/v1` files under
`snapshots/<snapshotId>/evidence/cases/<key>/versions/<hex64>.json`, selected by
`case-current-pointer/v1` at `current.json`. `caseRevision` is the SHA-256 of the
canonical packet excluding `context.caseRevision`; `artifactDigest` independently
hashes the exact written bytes. Failed publication retains the previous pointer and
every version file. Existing lookup sidecars at `evidence/<key>.json` stay untouched.

Bounded complaint/source acquisition writes under `runs/<runId>/evidence-acquisition/`.
The run manifest pins repositories, source keys, and the versioned budget before any
provider request. `--dry-run` emits that manifest only. Captures are content-addressed
by SHA-256 of the persisted representation (`canonical-provider-json/v1` for complete
Jira objects, `gh-api-json/v1` for complete `gh api` stdout). `wireBytesDigest` is
unavailable; sanitized browser derivatives use a separate digest. Resume reuses an
index entry only when source identity, requested version, representation, and bytes
verify. Acquisition never writes `CURRENT.json`.


`refresh` rebuilds `live/customer-index.json` from Affected Customers (`customfield_10355`) and ServiceNow Case (`customfield_10454`), and `live/issue-preview.json` from Jira `summary`, `status.name`, and the same brace-parsed customer display names. Those fields never land on `records/<KEY>.json`. `refresh` copies Jira Build Number (`customfield_10044`) onto the Trends record as raw `reportBuild` (schema `customer-defect-trends-record/v2`). Calendar tokens are derived at project time; they are not stored. Tracked calendar-shaped Defect Release is `YY.MM` on or after `25.10` through `26.10`, with no `.01` patch, excluding `26.12`. `project` folds the index into `projections/manager.json` so the standing Customer ranking can render, and merges matching `drafts/<KEY>.json` into Delivery surface / Capability / RCA until stamp. Stamp rebuilds `manager.json`. Overlay accept is human. `manager.json` may contain display names (output/, gitignored). Export and the Trends record do not. A missing index does not call Jira from `serve`. Do not put customer names, ServiceNow ids, summary, `hasServiceNowCase`, or derived Fix lead time on the Trends record.
