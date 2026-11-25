# Exploration: feature delivery quality metrics (2026-11-24)

Status: exploration; owner answered § 7 on 2026-11-24 (see § 9). Nothing is built. Every number below was read from live
Jira and GitHub on 2026-11-24, using only GET calls. The next step is the owner's answers to § 7, then
`SPEC-feature-delivery.md`.

## 1. Asks and placement

The owner asked for four metrics on new feature delivery:
1. feature delivery lead time;
2. rework time, split into fixed by MOSS and fixed by hand (with or without a closed MOSS PR, and the
   close reason when one was closed);
3. the rate at which features introduce regressions;
4. customer defects mapped to the feature that caused them, where possible.

**Recommendation: a new tab, "Feature delivery"**, next to "New feature test" and separate from it.
- "New feature test" grades the AI's testing (plan, run, author, escapes). These four metrics grade
  the whole delivery (dev, MOSS, QA), so they are a different function.
- They also need a wider population. "New feature test" covers only features that qa-test-plan or
  qa-test-run worked on (about 6 to 10). Delivery quality is most useful across all of the owner's
  features, so AI-tested features can be compared with the rest.
- Layout: one row per feature (lead time, rework count and time by fixer, regressions, customer
  defects), the usual tiles on top, and the units panel and Needs your input cards reused.

## 2. What the data looks like (checked 2026-11-24)

**Feature (Story).** BCIN-6386 has issue type Story, a parent Jira *Feature* BI-961 ("BI Frontend
26.12: Technical Debt …", a release bucket) and fix version 26.12 (releaseDate 2026-12-11).
- Status history from the changelog: To Do → In Progress 11-13 → Ready For Validation 11-15 →
  Validation In Progress 11-22. It is not Done yet.
- It was created 2025-11-18 as a customer ER, so "created → done" would count a year of backlog.
- Other date fields exist but are not filled in reliably: `Start date` cf10015, `Actual Start Date`
  cf10911, `Validation Start Date` cf11195.

**Defects found while testing a feature** are linked to the Story (`Relates`) and carry Regression =
"Found by new feature testing" (10384). BCIN-6386 has 14 of them.

**MOSS** is the agent behind Jira user `svs-moss`, GitHub login `svs-moss_mstr` and git author
`MOSS <svs-moss@strategy.com>`.
- PR title format: `<KEY>; <summary>`. Head branch: `<KEY>`. PR label:
  `defect-fix-by-mstr-agent-coding`.
- Jira labels on the defect: `auto-fix-trigger`, `auto-fix-in-progress`, `auto-fix-attempted`,
  `auto-fix-review-needed`, `auto-fix-failed`, `auto-fix-timeout`.
- 451 MOSS PRs since 2026-10-01 across 76 repos, so the scorecard's GitHub reader (3 repos, author
  `xuyin_mstr`) cannot see them today. A few repos (`haoxu_mstr/StrategyAgent`, `mstr-agent-domain`)
  hold non-defect work; the PR label or a Jira key in the title filters those out.

**BCIN-6386's 14 defects, worked through as a sample:**

| Outcome | Defects |
|---|---|
| Fixed by MOSS (MOSS PR merged) | 10864, 10866, 10875, 10887; 10936 (MOSS merged in productstrings, closed in homescreen-admin) |
| Fixed by hand, MOSS PR closed | 10865 (person's PR merged in productstrings; MOSS PR closed "Not valid") |
| Will Not Fix, MOSS PR closed | 10867, 10868, 10870, 10911 |
| Will Not Fix, MOSS PR still open | 10935 |
| Will Not Fix, no MOSS PR | 10869 (auto-fix-in-progress), 10886, 10888 |

**Close reasons, sampled from 40 closed MOSS PRs (last PR comment):**
- 17 have no comment at all;
- 4 say Will Not Fix (MOSS closes its own PR with "BCIN-x was resolved as Will Not Fix");
- 6 point to a superseding change ("string will update automatically", "Not valid");
- 13 are other free text, such as "Wrong fix." or "Apply the same updates to the report grid".

So the PR comment alone explains fewer than half. Jira resolution and the superseding human PR
explain most of the rest.

**Defect → feature links today (first 500 of each population since 2026-10-01):**
- Customer defects (Affected Customers set): 112 / 500 are linked to or parented by a
  Story/Feature/Epic. 109 of those are a parent *Feature*, i.e. the release bucket, not the cause.
  Only 6 / 500 link to a Story directly.
- Regression = Yes defects: 257 / 500 have such a link; 146 have a parent Feature; 118 / 500 link to a
  Story directly (a link, not necessarily the cause).
- `is caused by` / `causes` links: 5 defects in total. Almost nobody records causation in Jira.

## 3. Lead time: easy

- **Unit:** one feature (Story) that reached Done.
- **Proposed definition:** first entry to In Progress → first entry to Done. This is cycle time, so
  the backlog wait from the customer ER is left out. Stages read from the changelog:
  - dev: In Progress → Ready For Validation;
  - waiting for QA: RFV → Validation In Progress;
  - validation: VIP → Done;
  - total.
  Show median and p75, and the rows left out for a missing transition (never estimated, the
  existing rule).
- **Optional:** backlog (created → In Progress) shown separately, and "on time" against the fix
  version's releaseDate.
- **Build:** the feature reader adds the `changelog` call (already on the jira-read.sh allowlist)
  and stores status transitions as facts; one pure metric with turnaround-style median/p75.
- **Risk:** features that loop back (Validation → In Progress after a defect). Use the first entry
  for start and the last Done for end, and count each loop-back as a rework signal.

## 4. Rework: medium

- **Unit:** one defect linked to or parented by the feature with Regression = Found by new feature
  testing (the population `escape.rate` already joins).
- **Rework:** a defect resolved **Done**. Will Not Fix, Duplicate and similar resolutions are not
  rework; they are counted apart as "rejected findings", and MOSS PRs spent on them are shown
  (5 of the 14 above).
- **Rework time per defect:** defect created → merge of the PR that fixed it, falling back to Jira
  resolutiondate when no PR is found. Feature level: count, the median, and the rework window
  (first defect created → last fix merged), which explains part of the validation stage in § 3.
- **Fixer class**, from the PRs whose title or branch carries the key, in any repo (`gh search prs
  <KEY> in:title --owner mstr-kiai --owner mstr-modules`, as the BCIN-6386 sample did):

  | Class | Rule |
  |---|---|
  | MOSS | a merged MOSS PR, and no merged PR from a person |
  | By hand, MOSS PR closed | a closed MOSS PR and a merged PR from a person |
  | By hand, no MOSS PR | merged PR(s) from people only |
  | Both | merged PRs from MOSS and from a person (a split fix) |
  | No PR found | resolved Done, no PR with the key (config, strings, or another org) |

  MOSS turnaround (defect created → MOSS PR opened → merged) is a by-product.
- **Close reason** for each closed MOSS PR, first match wins:
  1. the defect's Jira resolution is Will Not Fix or Duplicate → *defect rejected*;
  2. a person's PR for the key merged after the close → *replaced by a manual fix* (with a link);
  3. a reviewer comment on the PR → shown as written;
  4. otherwise a card in Needs your input, "Why was MOSS's PR closed?", with codes (wrong fix,
     incomplete, replaced, defect not valid, other) and free text in `corrections.jsonl`. This is the
     same pattern as the "Why was this fix only a proposal?" card.
- **Build:**
  - a GitHub search per defect key (bounded concurrency, cached like `githubCache.mjs`), because
    MOSS spans 76 repos and an author list per repo would not scale;
  - comments only for closed MOSS PRs;
  - a pure fixer and reason classifier, the card, and the tab columns.

## 5. Regression rate: hard, needs a decision

"Regression" can mean two different things:

- **R1. The feature broke existing behaviour while it was tested.** Defects linked to the feature with
  Regression = Yes, ÷ all defects linked to the feature. Jira only, so easy. It depends on testers
  setting Regression correctly on feature defects.
- **R2. The feature caused regressions after delivery** (automation review or customer).
  - Metric: regression defects whose introducing change is one of the feature's PRs, ÷ features
    delivered (or a count per feature).
  - Hard, because nobody records causation (5 `is caused by` links). Possible candidate sources, best
    first:
    1. **customer-defect-analysis** `analysis/causation.json`: a validated introducing PR (strict
       gates); 39 runs, customer defects only.
    2. **automation-review window:** each TC's last green run and first red run are known. Feature PRs
       merged in that window that touch the failing area become candidates. Cheap, uses data the
       scorecard already has, and fits automation-review regressions.
    3. **Fix-PR blame:** take the lines the fix PR changed, blame them at the parent commit, find the
       PR that last touched them, read its key, and so reach the feature. Automatic but noisy
       (refactors, moved code); needs GitHub GraphQL `blame` across up to 76 repos.
  - Every candidate is confirmed by the owner in Needs your input ("Did BCIN-x introduce this
    regression?"), the way escape candidates are confirmed today. Nothing is counted unconfirmed.
- **Recommendation:** build R1 first. Build R2 as a candidate-plus-confirm stage starting with source
  2, adding source 1 when available and source 3 last, if at all.

## 6. Customer defect → feature: medium, shares R2's attribution

- **Population:** customer defects (Affected Customers set, or `ai-escaped`) created on or after the
  cutoff.
- **Mapping methods, each shown with the method beside it:**
  1. a direct link to a Story: easy, but only 6 / 500 customer defects have one;
  2. a validated introducing PR from customer-defect-analysis, through the PR's key to the feature;
  3. the R2 blame or window candidate, confirmed by the owner.
- **Show:** customer defects per feature, and the "not mapped" count with its reason. A parent
  Feature (release bucket) is never treated as the cause.
- `escape.rate` already does method 1 for tested features. This generalises it.

## 7. Questions for the owner (needed before the spec)

1. **What is a feature?** The Story (BCIN-6386, what the scorecard uses now) or the Jira Feature
   (BI-961, the release bucket)? Recommendation: Story.
2. **Which features?** Every Story where you are QA Owner (`cf[10520]`) with a fix version in
   26.12 and later? Or only those the AI skills worked on? Recommendation: QA Owner, with AI-tested
   as a filter.
3. **Lead time:** does "delivered" mean Done, or the fix version released? Should the start be In
   Progress or created? Recommendation: In Progress → Done, plus the stages.
4. **Rework time:** elapsed time (created → fix merged) is the only thing that can be measured;
   effort is not recorded. Is elapsed time acceptable?
5. **Will Not Fix defects** with MOSS PRs: are they "not rework" (recommended) or "wasted MOSS
   effort", a metric of their own?
6. **Regression:** R1, R2 or both? For R2, is the owner willing to confirm candidates by hand?
7. **MOSS close-reason codes:** are wrong fix, incomplete, replaced, defect not valid and other the
   right list?
8. **Tab:** a new "Feature delivery" tab (recommended), or new columns on "New feature test"?

## 8. Effort estimate (after answers)

| Slice | Size | New sources |
|---|---|---|
| Lead time with stages | S | Jira changelog for features |
| Rework count, time and fixer class | M | GitHub PR search by key, all orgs |
| MOSS close reasons and card | S–M | PR comments, corrections |
| R1 regression share | S | none (Jira fields already read) |
| Customer defects per feature, method 1 + 2 | S–M | customer-defect-analysis outputs |
| R2 attribution (window, then blame) | L | pipeline windows, GitHub blame |

## 9. Owner decisions (2026-11-24)

1. **Feature** = Jira `Feature`, plus any `Story` whose `Intent` (customfield_10041) is
   "Enhancement Request".
2. **Population:** a broader list, chosen by release. The owner's example JQL is below, with the
   release as a parameter. **Release 26.12 is the baseline**, and data must sync per release.

   ```
   issuetype = Feature AND "qa owner" IN (<14 owners>) AND "release[version picker (single version)]" = <release>
   ```

   The release field is `Release version` customfield_10422. Checked 2026-11-24: 50 Features for
   26.12 (Done 30, Validated 14, Ready For Validation 4, Validation In Progress 2).
   - **Gap:** the same filter with `issuetype = Story AND Intent = "Enhancement Request"` finds only 2
     stories (BICP-16, BICP-19). BCIN-6386 is an Enhancement Request with release 26.12 but has **no
     QA Owner**, so the owner filter drops it. The spec must decide how ER stories qualify, e.g.
     release plus a project list, or release plus the AI-tested features.
3. **Lead time:** In Progress → **Done or Validated**, whichever comes first.
4. **Rework time:** elapsed (created → fix merged) is acceptable.
5. **Will Not Fix defects with MOSS PRs** count as **wasted MOSS effort**, a metric of their own (not
   rework).
6. **Regression:** both R1 and R2. The owner checks R2 by sampling some features.
7. **MOSS close-reason codes:** wrong fix, incomplete, replaced, defect not valid, other. Confirmed.
8. **A new tab, "Feature delivery".**
