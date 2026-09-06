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
│   └── rca-class.json
├── static/
│   ├── index.html
│   ├── overlay.html
│   ├── theme.css
│   ├── components.css
│   ├── overlay.css
│   ├── responsive.css
│   ├── app.js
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
│   ├── render-overlay-queue.mjs
│   ├── render-overlay-form.mjs
│   ├── render-overlay-shell.mjs
│   ├── charts/{bar,lead-mark,trend,trend-model}.mjs
│   └── fonts/
└── scripts/
    ├── run.sh
    ├── cli.mjs
    ├── lib/
    │   ├── runtime/outputRoot.mjs
    │   ├── source/{jql,fields,search,fixture,refresh}.mjs
    │   ├── clock/{firstToDone,leadTime}.mjs
    │   ├── series/{defectRelease,buildNumber}.mjs
    │   ├── record/{schema,persist,snapshot}.mjs
    │   ├── projection/{strip,rank,release,rca,split,membership,project,write,withDrafts}.mjs
    │   ├── http/{constants,security,listen,static,reads,overlayReads,writes,router,server,serve,issueDetail}.mjs
    │   ├── sanitize/{credentials,pii,gist,draftSource}.mjs
    │   ├── overlay/{accept,registries,queue,draftSchema,spawn,spawnTask,rcaLabels}.mjs
    │   ├── customer/{parse,index,preview,membership,rank}.mjs
    │   └── export/testPlanning.mjs
    └── test/
        ├── runtime/
        ├── source/
        │   └── fixtures/population.json
        ├── clock/
        ├── series/
        ├── record/
        ├── projection/
        ├── http/
        ├── sanitize/
        ├── overlay/
        ├── customer/
        ├── export/
        └── browser/
```

This skill does not import `skills/customer-defect-triage/**` or `tools/knowledge-dashboard/**`.

## Production output layout

```text
<primary checkout>/output/customer-defect-trends/
├── records/<KEY>.json          # one Trends record per Customer Defect
├── registries/
│   ├── delivery-surface.json   # living token list (Stage 4)
│   └── capability.json
├── overlay-accepts.jsonl       # overlay accept audit (Stage 4)
├── drafts/<KEY>.json           # model drafts; fill manager overlay charts until stamp
├── snapshots/<refresh-id>/     # optional refresh snapshots
├── projections/
│   └── manager.json            # Stage 2+
└── live/                       # gitignored product cache (covered by repo `output/*`)
    ├── customer-index.json     # { key, customers: [displayName, …], hasServiceNowCase }; never the Trends record
    └── issue-preview.json      # { key, summary, status, customers }; never the Trends record; no hasServiceNowCase
```

`refresh` rebuilds `live/customer-index.json` from Affected Customers (`customfield_10355`) and ServiceNow Case (`customfield_10454`), and `live/issue-preview.json` from Jira `summary`, `status.name`, and the same brace-parsed customer display names. Those fields never land on `records/<KEY>.json`. `refresh` copies Jira Build Number (`customfield_10044`) onto the Trends record as raw `reportBuild` (schema `customer-defect-trends-record/v2`). Calendar tokens are derived at project time; they are not stored. Tracked calendar-shaped Defect Release is `YY.MM` on or after `25.10` through `26.10`, with no `.01` patch, excluding `26.12`. `project` folds the index into `projections/manager.json` so the standing Customer ranking can render, and merges matching `drafts/<KEY>.json` into Delivery surface / Capability / RCA until stamp. Stamp rebuilds `manager.json`. Overlay accept is human. `manager.json` may contain display names (output/, gitignored). Export and the Trends record do not. A missing index does not call Jira from `serve`. Do not put customer names, ServiceNow ids, summary, `hasServiceNowCase`, or derived Fix lead time on the Trends record.
