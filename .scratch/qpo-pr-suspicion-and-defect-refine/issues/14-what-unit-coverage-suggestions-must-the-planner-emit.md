# What unit-coverage suggestions must the planner emit?

Type: grilling
Status: resolved
Blocked by: 01, 03, 13

## Question

The motivating miss: react-report-editor PR #1676 added fallback parsing and **no unit/regression test file**. CI proved compile, not timestamp semantics. The destination wants **unit-coverage suggestions** in the Automation section, derived from GitHub change impact + feature scope — suggestions, not authored product tests.

[How does live vs frozen GitHub treat defect-linked and late PRs?](01-how-live-vs-frozen-github-treats-fix-prs.md) and [How does GitHub evidence reach qa_plan_final.md on each generator?](03-how-github-evidence-reaches-the-final-plan.md) are the GitHub fact base. [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) names the section.

Resolve a closed list: what a row must name (repo, path, function, table-driven cases, sentinel/negative case); when “PR added no test file” is required; when missing tests **warn** vs **block promotion**; who is the audience (QE reminder vs SE). Keep product unit-test implementation out of this map.

## Answer

**Glossary term: [[Unit-coverage suggestion]]** (`CONTEXT.md`). A row of `### Unit-coverage suggestions` under [[Automation suggestions]]. Not a Coverage Draft scenario, not a [[Change-impact finding]], not a product unit test (QPO does not author those).

**Audience.** SE of the product repo is the actor. QE carries the reminder in `qa_plan_final.md`. QPO never writes or runs those tests. A unit row does **not** discharge an unexercised-fallback (or any other) [[Change-impact finding]] — that stays a QE-executable scenario. `qa-wdio-author` does not consume this half ([How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md) is the e2e half).

**Mint** — all of:

1. `change_id` is [[Generator-visible]] (`open` or `merged`; closed-unmerged has no row).
2. That change’s `github_raw_diff_*` patch contains at least one **implementation-source** path (`.c` / `.cpp` / `.h` / `.java` / `.js` / `.jsx` / `.ts` / `.tsx` / `.mjs` / `.py` and equivalent). Types-only files count (`function: —`). Exclude string catalogs (`.fdb`, locale json), markdown, lockfiles, snapshots, CSS/SCSS-only, images. Any generator-visible product repo, including iServer. A PR that only patches excluded kinds (BCIN-9016 PR-16537 productstrings) mints nothing. CIF Out of Scope for a QE surface does not waive the unit reminder.
3. That same patch contains **zero unit-test paths** (PR-level). Any matching unit-test path silences **all** unit rows for that `change_id`.
4. At least one of that `change_id`’s `changed_condition`, `boundary`, `regression_oracle` is non-empty. All three `—` → no unit rows (no cases to ground).

Jira AC cannot mint. Agent judgment cannot mint. Feature scope cannot mint a row. Do not add a missing-test column to `github_traceability_*`. Inspect `diff --git` paths as backing, never as a second mint schema.

**Unit-test path** (the suppressor under mint 3). Matches any of: `*.test.*` / `*.spec.*` / `*_test.*` / `*_spec.*`; `*Test.cpp` / `*Tests.cpp` / `*Test.java` / `*Tests.java`; a directory segment `__tests__`, `unit`, or `unittests` (case-insensitive). WDIO / Playwright / Cypress / e2e / integration paths do **not** count — those are not paired unit tests.

**“PR added no test file.”** That phrase **is** the mint, not a cell, banner, or heading. Omit it from the plan.

**Grain.** One row per `(change_id, repo, path, function)`. `function` is a symbol cited from that path’s hunk that participates in at least one named GitHub cell; `—` if file-level / types-only. A drive-by import line that does not participate gets no row. Invented function names are a planner-contract miss (see Promotion).

**Columns** (table only when ≥1 row; empty half stays the ticket-13 sentence `No unit-coverage suggestions`):

| Column | Rule |
|---|---|
| `change_id` | Traceability `change_id` |
| `repo` | GitHub `owner/repo` |
| `path` | Production file path from `diff --git` |
| `function` | Named symbol from the hunk, or `—` |
| `cases` | Planner-written table-driven case names, semicolon-separated, **at least one**. Grounded in that `change_id`’s `changed_condition` / `boundary` / `regression_oracle`. May be the subset that function touches. Feature scope may phrase, not invent. |
| `sentinel` | Own cell so it cannot be buried in `cases`. Grounded the same way. `—` only when both `boundary` and `changed_condition` are `—`. |
| `state` | `open` \| `merged` |

No `status` (row presence is the QE-visible warn). No `reason`. No `covers`. Never `* <P#>`.

**Promotion.** Missing product tests never `blocking_gap`. Open and merged rows both promote. Missing parent `##` or `### Unit-coverage suggestions` still `blocking_gap` ([How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md)). Malformed required cell (empty `cases`, blank `repo` / `path` / `change_id`, missing column, invented `function`, ungrounded `cases` / `sentinel`) is `blocking_gap` — planner contract, not SE. Empty `sentinel` allowed only under the `—` rule.

**Refine.** Live generate and live `--refine` derive the table from current [[Generator-visible]] [[GitHub change impact]] ([Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)). Mint gone (later patch contains a unit-test path, or the change drops out of visibility) → drop those rows. Do not `add` / `merge-into` / `supersede` Coverage Draft scenarios. Do not convert the row into a [[Change-impact finding]]. Frozen-bound Refine recaptures neither family, so it does not rebuild from a new search. Hand-edits are not durable.

**Not this mint.** A PR that added a unit-test path — even compile-only / weak — is silent. QPO does not read test bodies. Residual “CI proved compile, not timestamp semantics” when a test file exists is out of this map.

**Not this ticket.** E2e columns → [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Consume fail-closed → [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md) (e2e half only). Product unit-test implementation stays map Out of scope. Feishu warn stays [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md) (CIF only). Markdown prototype of [[Automation suggestions]] → [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md).

## Comments

- 2026-08-28: [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) resolved. This table is `### Unit-coverage suggestions` under `## Automation suggestions` (glossary [[Automation suggestions]]). Always present; empty → `No unit-coverage suggestions`. Never `* <P#>`. Live Refine derives the table. This ticket owns columns, “PR added no test file,” warn vs block, and audience.
- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Heading/empty/Refine/never-`* <P#>` stay [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Missing product-test file cannot mint a [[Change-impact finding]] ([What counts as a suspicion the planner must surface?](08-what-counts-as-a-suspicion-the-planner-must-surface.md)). E2e columns stay [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Product unit-test implementation stays map Out of scope.
- 2026-08-28: Round 1 agreed Q1 option 1 (SE actor, QE carrier; CIF unexercised-fallback is a different vehicle). Q2 option 1 (mint = production-logic change whose raw patch has zero unit-test paths; fill from GitHub cells + feature scope; no missing-test column on `github_traceability_*`). Q3 option 1 (one row per `(change_id, repo, path, function)`). Q4 option 1 (never `blocking_gap` on missing product tests; row may warn; missing `##` / `###` still blocks). Round 2 probes columns, how “PR added no test file” appears, which file kinds mint, open PRs, and non-Library product repos.
- 2026-08-28: Round 2 agreed Q5 option 1 (seven columns: `change_id | repo | path | function | cases | sentinel | state`; no status; row presence is the warn). Q6 option 1 (omit the “PR added no test file” phrase — it is the mint). Q7 option 1 (implementation source only; types-only still mints with `function: —`; string catalogs do not). Q8 option 1 (open PRs mint the same way). Q9 option 1 (any generator-visible production-logic repo, including iServer). Round 3 probes pairing grain, what path counts as a unit test, malformed-row gates, and how `cases` / `sentinel` are authored.
- 2026-08-28: Round 3 agreed Q10 option 1 (PR-level suppress: any unit-test path in the patch silences that `change_id`). Q11 option 1 (closed unit globs; WDIO/Playwright/e2e never count as paired unit tests). Q12 option 1 (malformed required cell is `blocking_gap` — planner contract, not SE). Q13 option 1 (planner-written `cases`/`sentinel` grounded in that `change_id`’s `changed_condition` / `boundary` / `regression_oracle`; feature scope may phrase, not invent; all three cells `—` → no unit rows). Round 4 probes which functions get a row and live Refine when the mint disappears.
- 2026-08-28: Round 4 agreed Q14 option 1 (hunk-participating functions; `cases`/`sentinel` may be the subset that function touches). Q15 option 1 (mint gone → drop the unit rows; do not convert to scenarios or CIF). Resolved.
