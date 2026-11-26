# SPEC: Feature delivery tab (V1)

Status: **approved by the owner 2026-11-24 and built (T1–T7)**. Amended the same day by the owner's
rule for MOSS's own replacement PR (§ 5.2) and by the review amendments in § 14. Background and data checks:
[EXPLORE-feature-delivery.md](EXPLORE-feature-delivery.md) (§ 9 holds the owner's answers of 2026-11-24).

## 1. Objective

The owner wants to see the delivery quality of every feature in a release, not only the ones the AI
tested. A new **Feature delivery** tab shows six metrics per release (26.12 is the baseline):
1. lead time;
2. rework, split by who fixed it;
3. wasted MOSS effort;
4. regressions found while the feature was tested (R1);
5. regressions the feature caused after delivery (R2);
6. customer defects mapped to features.

The other tabs grade the AI skills. This tab grades the delivery (dev, MOSS and QA), so it can compare
AI-tested features with the rest.

**User:** the QA owner. **Success:** for 26.12 they can open any feature and see its lead time,
defects, who fixed them, regressions and customer defects. Every number has its units and reasons,
the same as the other tabs.

## 2. Population (per release)

- **Release:** a parameter. The release list starts as `["26.12"]` and can be changed from the page
  (§ 3.1). Jira field `Release version`
  (customfield_10422, JQL name `"release[version picker (single version)]"`).
- **Feature:** either of
  - `issuetype = Feature AND "qa owner" IN (<owners>) AND <release field> = <release>`, or
  - `issuetype = Story AND "Intent" = "Enhancement Request" AND (assignee IN (<owners>) OR "qa owner"
    IN (<owners>)) AND <release field> = <release>` (owner, option c).

  `<owners>` is the owner's list of 14 account ids, which includes `currentUser()`.
  For 26.12 on 2026-11-24 this gives 50 Features and 6 stories (BCIN-6386 among them).
- **Feature family:** the feature, its child Stories, and their child issues. Defects join a feature
  when their parent is a family member or when they are linked to the feature itself (`issuelinks`, the
  way BCIN-6386's defects are linked; § 14.2). For 26.12 the 50 Features have 598 child Stories and 598 child
  Defects (562 Found by new feature testing, 18 Regression = Yes, 18 No).
- **Config:** `skills/harness-scorecard/config/feature-delivery.json` (committed) holds:
  - `defaultReleases: ["26.12"]`;
  - `owners` (account ids, not secrets);
  - `mossLogin: "svs-moss_mstr"` and `mossLabel: "defect-fix-by-mstr-agent-coding"`;
  - `githubOwners: ["mstr-kiai", "mstr-modules"]`.

  It is read at the I/O edge and handed to the readers. Releases added or removed on the page live
  in the data root, not in this file (§ 3.1).

## 3. Syncing by release

- `run.sh collect` reads the new `delivery` source for every tracked release (§ 3.1). `run.sh collect
  --sources delivery --release 26.12` reads one release.
- Every new row carries `facts.release`. A feature in two releases is two rows (`id` includes the
  release).
- **Freezing:** a release is re-read on every collect until 90 days after its `releaseDate` (from the
  version), then frozen: its rows are kept and no longer re-read. `--release <r> --refresh` re-reads a
  frozen release.
- **Incremental GitHub reads:** a defect's PR facts are cached and stop being re-searched once the
  defect is resolved and none of its PRs is open.
- **Adding a release:** from the page (§ 3.1) or with `run.sh delivery-release add <r>`.

### 3.1 Release sync entry on the page (owner, 2026-11-24)

- **Releases panel** at the top of the Feature delivery tab, one line per tracked release:
  - release, releaseDate, state (`live` / `frozen` / `never synced`), last sync time and result
    (features read, defects read, PRs read, warnings);
  - **Sync now**: re-reads that one release (a frozen release is re-read too, same as `--refresh`);
  - **Remove**: stops tracking it. Its rows stay in the ledger and the release picker hides it.
- **Add a release**: a text box and an Add button.
  - The name must match `^[0-9]{2}\.[0-9]{1,2}(\.[0-9]+)?$`, such as 26.12 or 27.1.
  - The server checks that Jira returns at least one population feature for it. If it doesn't, it
    refuses with "no features for this release", and nothing is stored.
  - An accepted release is synced straight away.
- **Storage:** `output/harness-scorecard/delivery-releases.jsonl` in the data root, append-only, one
  line per change: `{ at, action: "add" | "remove", release }`. The tracked list = `defaultReleases`
  plus adds minus removes, replayed in order (a pure function). A preview root keeps its own file.
- **Server:** `POST /api/delivery/releases` (`{ action, release }`) and `POST /api/delivery/sync`
  (`{ release }`). Both use the guard that refresh and answers use (`writeRefusal`: loopback viewer,
  the page's header, own origin). In public mode a LAN viewer sees the panel read-only. The sync
  shares the collect lock: one collect at a time, 409 `COLLECT_RUNNING` otherwise. It runs the delivery
  source only, for that release.
- **CLI parity:** `run.sh delivery-release list | add <r> | remove <r>` writes the same file.

## 4. New ledger lanes (readers emit rows; metrics only read them)

| Lane | One row per | Main facts |
|---|---|---|
| `delivery-feature` | feature × release | key, kind (`feature` / `er-story`), release, summary, status, qaOwner, assignee, `transitions` [{from, to, at}], first entry to In Progress / Ready For Validation / Validation In Progress / Done-or-Validated, familyKeys, aiTested (the key is in the plan / run lanes) |
| `delivery-defect` | defect × release | key, featureKey, release, created, resolutiondate, resolution, status, regression (customfield_10040 value), labels (`auto-fix-*`, `ai-escaped`), affectedCustomers (boolean), joinedBy (`parent` / `link`) |
| `delivery-pr` | PR × defect key | repo, number, author class (`moss` / `person`), state, createdAt, mergedAt, closedAt, labels, closeComment (last comment that is not from a deploy bot, ≤ 300 chars, closed MOSS PRs only) |

The lane names are added to `lib/scorecard-ledger/lanes.mjs`. New readers:
- `readers/jira/delivery*.mjs`: JQL search pages, plus a `changelog` call per feature. Both are
  already on the jira-read.sh allowlist.
- `readers/github/delivery*.mjs`: `gh search prs` by key across `githubOwners`, with up to 5 keys
  OR'd per query; `gh pr view --json comments` for closed MOSS PRs. The search API allows 30 calls a
  minute, so the reader paces itself, and a first read of 26.12 (about 600 defects) takes about 4
  minutes.

The ledger is append-only. A failed read is a receipt warning, never a crash.

## 5. Metrics (catalog entries under "Feature delivery")

| id | Unit | Value | Hit / measure | Pending or left out |
|---|---|---|---|---|
| `delivery.lead-time` | feature | median and p75 of days | first In Progress → first Done or Validated | not yet Done/Validated = pending; no In Progress entry = left out with the reason "no In Progress transition" (never estimated) |
| `delivery.stage-time` | feature | median per stage | dev: In Progress → RFV; waiting for QA: RFV → VIP; validation: VIP → Done/Validated | a stage missing from the history = left out of that stage only |
| `delivery.loop-backs` | feature *(count)* | moves from Validation back to In Progress | | |
| `rework.count` | defect | count per feature and in total | defect linked to or parented by the feature or story (any family member, § 2), any Regression value, resolution Done (owner, 2026-11-24) | unresolved = pending |
| `rework.time` | defect | median and p75 of days | created → merge of the fix PR (latest merged PR for the key); Jira resolutiondate when no PR was found (shown as such) | unresolved = pending |
| `rework.by-fixer` | defect *(share)* | MOSS · by hand, MOSS PR closed · by hand, no MOSS PR · both · no PR found | rules in § 5.1 | |
| `moss.close-reason` | closed MOSS PR on a family defect *(count)* | wrong fix · incomplete · replaced · defect not valid · other | rules in § 5.2 | no code yet = shown as "asked in Needs your input" |
| `moss.wasted` | MOSS PR | count and share of MOSS PRs | MOSS PRs (any state) whose defect resolved Will Not Fix, Duplicate, Cannot Reproduce or any other non-Done resolution | defect unresolved = pending |
| `regression.during-test` (R1) | defect | k / n | family defect with Regression = Yes, created before the feature's first Done/Validated | n = family defects created before then, Regression set |
| `regression.after-delivery` (R2) | feature | features with ≥ 1 attributed regression ÷ features delivered; and attributed regressions per feature | an attribution (§ 5.3) of a Regression = Yes defect created at or after the feature's first Done/Validated (§ 14.4) | feature not delivered = pending; Rejected = left out |
| `customer.by-feature` | customer defect *(count)* | count per feature, plus "not mapped" with its reason | an attribution (§ 5.3) of a customer defect (Affected Customers set or `ai-escaped`, created ≥ 2026-10-01, or ≥ the release's earliest In Progress when that is later; § 14.3) | |
| `attribution.checked` | sampled attribution | k / n | the owner marked it right | not answered = pending |

Rules shared by every metric: Wilson CI on rates, the units panel with one reason per unit, and
breakdowns by `kind`, `aiTested` and project.

### 5.1 Fixer class (per defect resolved Done)

PRs are those whose title carries the defect key as a whole token, in `githubOwners` (§ 14.1: title only). A MOSS PR is
author `mossLogin`. MOSS PRs without the MOSS label still count; the label is shown.

| Class | Rule |
|---|---|
| MOSS | ≥ 1 merged MOSS PR, and no merged PR from a person |
| By hand, MOSS PR closed | ≥ 1 closed (unmerged) MOSS PR and ≥ 1 merged PR from a person |
| By hand, no MOSS PR | merged PR(s) from people, no MOSS PR |
| Both | merged PRs from MOSS and from a person |
| No PR found | no merged PR with the key |

### 5.2 Close reason of a closed MOSS PR (first match wins)

1. The defect's resolution is not Done → `defect not valid` (automatic).
2. A person's PR for the key merged after the close → `replaced` (automatic, with a link). Another MOSS PR for
   the same key that merged, before or after the close, → `replaced` too (automatic, "replaced by MOSS's own <repo>#<n>";
   owner, 2026-11-24: MOSS closing its PR because its own later PR fixed the defect counts as replaced).
3. The owner's answer → its code (`corrections.jsonl`, `facts.mossCloseReason` + free text).
4. Otherwise a card in Needs your input: **"Why was MOSS's PR closed?"** It shows the PR, the defect and
   the last reviewer comment, offers the five codes, and has a free-text box.

### 5.3 Attribution of a defect to a feature (R2 and customer)

Each attribution records its **method**, and the method is shown on the unit. Methods, best first:
1. **causation**: customer-defect-analysis `analysis/causation.json` names a validated introducing PR,
   and that PR's key is in a feature family.
2. **jira**: the defect's parent is a family member, or it is linked to the feature (a customer defect: to
   the feature or a family member; § 14.2). R2 also needs the defect to be created at or after the
   feature's first Done/Validated. A parent that is a
   release-bucket Feature outside the population does not count.
3. **blame** (slice T8, behind a go / no-go): the lines the fix PR changed, blamed at the fix PR's
   base, lead to the PR that last touched them, whose key is in a family.

The defect goes to the first method that matches. Attributions are counted without a per-item
confirmation; the owner checks them by **sampling** (owner, 2026-11-24). A "Check a sample" button
draws **5 features** at random from those with at least one attribution (seeded and stored, so the
sample can be repeated). **Every** attribution of those features becomes a card, "Did &lt;feature&gt;
cause &lt;defect&gt;?" (right / wrong / can't tell). The answers give `attribution.checked` per
method, shown beside R2 and the customer map.

## 6. The tab

- **Function** `feature-delivery` in `metrics/functions.mjs` (no skills, so no cost or model
  panels), plus its entry in `ui/js/render/fnConfig.js`.
- **Releases panel** (§ 3.1) above everything else.
- **Controls:** a release picker (from the tracked releases) replaces the time span on this tab.
  Filters: kind, AI tested, project.
- **Tiles:** lead time (median), rework count and median time, MOSS share of fixes, wasted MOSS PRs,
  R1, R2, customer defects.
- **Feature table** (reuses `dataTable`), one row per feature:
  - key, kind, status;
  - lead time and its stages;
  - rework count, median rework time and a fixer split bar;
  - wasted MOSS PRs, R1, R2, customer defects;
  - an AI-tested mark.

  A row opens a units dialog listing its defects and PRs with their reasons.
- **Needs your input** gains two card kinds: "Why was MOSS's PR closed?" and "Did &lt;feature&gt; cause
  &lt;defect&gt;?". Answers go to `corrections.jsonl`. **The scorecard writes nothing to Jira or GitHub
  for this tab.**

## 7. Build order (vertical slices; each one ends with real 26.12 numbers on a scratch copy)

| # | Slice | Depends on |
|---|---|---|
| T1 | Config, release parameter, `delivery-feature` reader (search + changelog), lanes, freeze rule | — |
| T2 | `delivery.lead-time`, `stage-time`, `loop-backs`; tab skeleton with release picker, tiles and feature table | T1 |
| T2b | Releases panel: `delivery-releases.jsonl`, the two POST routes and their guard, Sync now, Add and Remove, `run.sh delivery-release` | T2 |
| T3 | `delivery-defect` reader; `rework.count`; `regression.during-test` (R1); defects in the row dialog | T1 |
| T4 | `delivery-pr` reader (paced key search, cache); `rework.time`, `rework.by-fixer`, `moss.wasted` | T3 |
| T5 | `moss.close-reason`, rules 1 and 2, and the card | T4 |
| T6 | Attribution methods 1 and 2; `regression.after-delivery` (R2); `customer.by-feature` | T3 |
| T7 | Sampling: "Check a sample" (5 features, all their attributions), the cards, `attribution.checked` | T6 |
| T8 | Blame method. **Go / no-go** after T7: build it only if methods 1 and 2 leave most R2 or customer defects unmapped and the owner wants more | T7 |

## 8. Commands

- Test: `npx vitest run skills/harness-scorecard lib/scorecard-ledger lib/tests/noBridgeSelector.test.mjs`.
- Real check: copy the outputs to `<scratch>/root/output/`, then run
  `QA_SKILLS_MAIN_ROOT=<scratch>/root bash skills/harness-scorecard/scripts/run.sh collect --sources delivery --release 26.12`
  and `… run.sh serve --port <spare>`.
- Browser: playwright-cli, desktop and 390 px, screenshots under `output/playwright/harness-scorecard/fd-*.png`.

## 9. Code style and tests

- Same as the rest of the skill: ESM, pure readers' row builders and pure metrics, and I/O only in
  `*Read.mjs` / runner files.
- Each module under 200 lines and each function about 20 lines; tests in `scripts/test/…` mirroring
  the source paths.
- TDD per slice. Unit tests use Jira and GitHub fixtures built from the real shapes read on
  2026-11-24 (BCIN-6386, its 14 defects and their PRs, as the golden case). The subprocess smoke test
  covers `collect --sources delivery`.
- No mocks except the jira-read and gh runners. Child process timeouts come from
  `test-support/childTimeouts.mjs`.

## 10. Success criteria

1. A 26.12 collect lists 56 features (50 Feature, 6 ER stories, as of 2026-11-24; the real check
   records the count on its day) with the release on every row. A second collect with no Jira changes
   writes no new revisions.
2. Every feature that reached Done or Validated has a lead time. Every other feature is pending or
   left out with a reason. Median and p75 match a hand computation from the changelog for 3 sampled
   features.
3. The BCIN-6386 golden case gives:
   - rework 6 (10864, 10865, 10866, 10875, 10887, 10936);
   - by fixer: MOSS 5 (10864, 10866, 10875, 10887, 10936), by hand with MOSS PR closed 1 (10865);
   - wasted MOSS PRs 5, on the Will Not Fix defects 10867, 10868, 10870, 10911 (closed) and 10935
     (open);
   - close reasons: `defect not valid` 4 (#1900, #25611, #1898, #1916); `replaced` 2 (10865's
     homescreen-admin #939, closed 01:20 UTC, then productstrings #17539 by a person merged 01:35;
     10936's homescreen-admin #944, replaced by MOSS's own productstrings #17589 under the amended rule
     2 of § 5.2); 0 cards.

   These are taken from the exploration sample. If the live data has changed, the test fixture
   freezes the 2026-11-24 shapes.
4. R1 matches the JQL count of Regression = Yes family defects created before Done/Validated.
5. Every R2 and customer attribution shows its method. "Not mapped" shows a reason.
6. Freezing: with the clock set past releaseDate + 90 days, collect does not read 26.12;
   `--refresh` and Sync now do.
7. Releases panel:
   - Add with an existing release stores one line and syncs it.
   - Add with an unknown or malformed release is refused and stores nothing.
   - Remove hides the release and keeps its rows.
   - A second Sync while one runs returns 409.
   - From a LAN viewer, every write is refused (403) and the panel is read-only.
   - Desktop and 390 px screenshots of the panel.
8. The gate passes, including `noBridgeSelector`. 0 console errors on the tab, no sideways scroll at
   390 px, English only.
9. METRICS-CATALOG gets the "Feature delivery" section, and the answer-key amendment is signed by the
   owner before merge.

## 11. Boundaries

- **Always:** read-only Jira (jira-read.sh) and GitHub (`gh search`, `pr view`, `api` GET); never
  estimate a missing date; keep units and reasons on every number.
- **Ask first:** writing any Jira label or comment; extending `githubOwners` or the owners list;
  building T8. (Adding releases is the owner's own action on the page or the CLI.)
- **Never:** print credentials; count an attribution without its method; treat a release-bucket parent
  outside the population as a cause.

## 12. Out of scope (deferred)

- The automation-review window method (last green → first red run, feature PRs merged in between),
  because it needs each feature's PR set. It is a candidate for V2 after T7 shows how the cheaper
  methods do.
- MOSS cost and time per fix: MOSS sessions are not on this machine.
- Effort (person-hours) of rework, which is not recorded (owner: elapsed time is enough).
- Features of other QA owners' teams, beyond the config list.

## 13. Resolved questions (owner, 2026-11-24)

1. Release freeze at releaseDate + 90 days: **yes**. Sync now and `--refresh` re-read a frozen
   release.
2. Rework population: **every defect linked to or parented by the feature or story**, any Regression
   value.
3. Sample: **5 features**, with all their attributions.
4. **The release sync is on the page** as well (§ 3.1).

No open questions.

## 14. Amendments after the Checkpoint C review (2026-11-24)

The code reviewer, security auditor and test engineer each read the whole branch. Where the code and
this spec disagreed, the code was fixed toward the spec unless the spec asked for something the tools
cannot do; those cases are amended here.

1. **PRs are matched by title only.** `gh search prs` cannot match a head-branch prefix. MOSS puts the
   key in every title, and people's PRs almost always do. A PR whose key is only in its branch name is
   "no PR found". Sampled 2026-11-24: 4 "no PR found" defects had no PR anywhere on GitHub (title or body).
2. **Links are searched to the feature itself.** The reader runs `issue in linkedIssues(<feature>)` per
   feature. Searching links to every child story would cost about 600 more Jira calls per release
   sync. Customer defects are still matched against the parent and links of the whole family.
3. **Customer cutoff.** `customer.by-feature` counts customer defects created on or after 2026-10-01,
   or on or after the release's earliest first In Progress when that is later (one constant,
   `CUSTOMER_CUTOFF`).
4. **The delivery instant.** A defect created at exactly the feature's first Done/Validated counts in
   R2 (at or after delivery), never in R1, so nothing falls between them.
5. **Totals count distinct defects.** A defect joined to two features counts once in the release totals
   of rework, rework time, fixer split and R1, and once in each feature's own row.
6. **Rejected features** are left out of R1 and R2 ("rejected, not delivered"), as they are of lead time.
7. **Removed releases** produce no cards, cannot be answered and are never the default release.
8. **Partial reads keep data.** A failed Jira search keeps the release's stored rows of that lane, and a
   failed changelog keeps the stored status history. A PR search is cached only when complete (not at
   the 100-result cap) and a resolved defect is re-searched once after its resolution date.
9. **Causation stays inside `githubOwners`.** An introducing PR in another org is rejected
   (`foreign-repo`) before any GitHub call.


## 15. T8: blame attribution (owner said go, 2026-11-26)

Context: after T7, causation maps 0 and jira 3 of 153 customer defects, and jira 2 R2 regressions
(live ledger, 2026-11-26). 150 customer defects are not mapped; 82 of them are resolved Done, and none of
their keys had been searched on GitHub. A spike (2026-11-26) showed the chain works: BCFR-6424's fix
server#14314 changes one line, which was last touched by server#12835 "BCFR-3422; Dashboard Enhancements"
(not a 26.12 feature, so it stays unmapped, now with that as the reason).

1. **Population.** The release's `delivery-customer` defects with a resolution set, except keys that are also
   family defects (those always map by jira). Unresolved defects are not blamed ("not fixed yet").
2. **Fix PRs.** Merged PRs in `githubOwners` whose title carries the key as a whole token (the § 5.1 search
   and the PR cache `delivery-prs.json`, same settle rule), at most 5 per defect, oldest merge first.
3. **Lines to blame** (per fix PR, pure, SZZ): from each file's patch, the old-side lines a hunk removes or
   replaces. An insertion blames nothing (amended after the real check, 2026-11-26: the line above an
   insertion was the previous last entry of a list the fix appended to, so BCSA-6109, a JWT user-group
   defect, went to the Google Maps feature through its server-setting entry). Left out, with a count: added
   files, files that only add (`only-adds`), files without a patch (binary or too large), tests (`test/`, `tests/`, `__tests__/`, `spec/`, `e2e/`,
   `*.test.*`, `*.spec.*`), lock files and `.md`. At most 20 files per PR and 100 lines per file.
4. **Blame** at the fix PR's merge base (`compare base...head`, so the patch's line numbers match): GraphQL
   `blame(path)` per file (commit ids only), then one GraphQL lookup of the blamed commits for their merged
   PR (same base branch preferred) or, without one, the commit headline. Read-only queries; core API and
   GraphQL, never search, one fix PR at a time and at least 1 s between GraphQL calls (the first real check,
   2 at once with no gap, hit GitHub's secondary rate limit: blame costs GitHub CPU time). A blame that times
   out (502 / 504) is tried once more, then the file is left out as `blame-timeout` (a file too big to blame
   in time; the second real check stalled on one). A merged PR's blame never changes, so it is cached per fix
   PR in `cache/delivery-blame.json`; a failed read is not cached.
5. **Row.** Lane `delivery-blame`, one per defect × release, source kind `delivery-github@<r>` (retired with the
   release's PR rows). Facts: `status` (`blamed` / `no-fix-pr` / `no-lines`), the fix PRs (repo, number,
   merged, merge base, files and lines blamed, left out) and the blamed changes (repo, PR or null, commit,
   committed date, title, Jira keys, lines), most lines first, at most 10.
6. **Method 3, `blame`.** A blamed change counts only when it was committed before the defect was created.
   Its keys map to a feature through the family (as causation does) or through a family defect
   ("a defect of <feature>": that code was written while delivering the feature). The feature with the most
   blamed lines wins; ties go to the lower key. Blame comes after causation and jira. R2 keeps its date rule.
   The reason names the fix PR, the lines and the change: "fix mojojs#10477 changed 3 lines; 2 last touched by
   mojojs#10100 (BCIN-6386, in BCIN-6000's family)".
7. **Not mapped** gains the blame outcome for a customer defect: no merged fix PR; no lines to blame; the blamed
   changes and why none counts (no key of a 26.12 family, or committed after the defect was created); not
   fixed yet; or not read yet.
8. **Failure.** A failed search or fix PR is one warning (`GITHUB_BLAME_FAILED` with counts; the receipt is
   partial). That defect keeps its stored blame row; nothing is guessed. A rate limit stops the PRs not started
   yet (`fixPrsNotRead`); any other failure costs only that PR, which is tried again next collect. A plain 403
   is not a rate limit. A failed commit lookup fails the PR, so a result without its keys is never cached. After
   a failed search, a key it did not reach keeps its stored row (an unsettled cache entry is never used).
10. **Keys of a blamed change** (amended after review, 2026-11-26): the first merged PR title with a key (the
   fix's base branch first), else the commit headline when it has one, so a back-merge PR does not hide the
   original change's key.
9. **Sampling and checks.** `blame` joins `causation` and `jira` in `attribution.checked` per method and in
   `customer.by-feature`'s byMethod. A blame attribution is a "Did <feature> cause <defect>?" card like the
   others when its feature is drawn.
