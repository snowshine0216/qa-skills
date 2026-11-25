# Plan: Feature delivery tab (SPEC-feature-delivery.md)

Branch `harness-scorecard-feature-delivery` (from `origin/main` 207eb37f9). The owner approved the
spec on 2026-11-24, and that approval covers every task below. TDD per task: RED → GREEN → refactor
→ commit.

- **Gate after each task:** `npx vitest run skills/harness-scorecard lib/scorecard-ledger lib/tests/noBridgeSelector.test.mjs`.
- **Subagent prompts** forbid `git stash`, spawning agents, pushing, and git in the primary checkout.

## Architecture decisions

- **D1. Its own source, `delivery`.** It is not folded into `jira` / `github`.
  `collect --sources delivery [--release <r>] [--refresh]` (the existing flag is `--sources`; the spec's
  `--source` means this).
  - Its reader reads Jira first, then GitHub for that release's defect keys.
  - It runs after `skills`, so `aiTested` can use the plan and run lanes.
- **D2. One receipt per release** (`delivery@26.12`). Row source kinds are `delivery-jira@<r>` and
  `delivery-github@<r>`.
  - `families.mjs` retires only the families of releases whose receipt completed.
  - Syncing 26.12 never retires 27.1 rows, and a frozen release (not read, no receipt) keeps all its
    rows.
- **D3. Row ids include the release:** `delivery-feature:<r>:<KEY>`, `delivery-defect:<r>:<KEY>`,
  `delivery-pr:<r>:<repo>#<n>:<KEY>`. The `release` dimension lives in `facts.release`. The schema
  dimensions stay as they are, with `project` = key prefix.
- **D4. Config vs state.**
  - `skills/harness-scorecard/config/feature-delivery.json` (committed) holds `defaultReleases`,
    `owners`, `mossLogin`, `mossLabel` and `githubOwners`. The `currentUser()` entry is dropped:
    the owner's own id `5c6689ca27daf22edc5dc5be` is already in the list, and `currentUser()` would
    resolve to whoever owns the token.
  - The tracked releases are `defaultReleases` replayed with `output/harness-scorecard/delivery-releases.jsonl`.
    The replay is a pure function in `lib/delivery/releases.mjs` under the skill's `scripts/lib`.
- **D5. JQL builders are pure** and validated: a release must match the pattern and owners must be
  account-id shaped. They are only interpolated after validation.
- **D6. Freeze** is a pure check: `frozen(releaseDate, asOf) = asOf > releaseDate + 90 days`.
  releaseDate comes from the population search (the `customfield_10422` value). If no releaseDate is
  known, the release is never frozen.
- **D7. GitHub pacing.** Searches by key with up to 5 keys OR'd per query, about 2.1 s apart (30/min).
  A defect's PR facts are cached in the data dir and reused while settled: the defect is resolved and
  none of its PRs is open.
- **D8. Metrics live in `metrics/delivery/*.mjs`**, one module per family, registered through the
  catalog like the others. The tab uses the release picker, so the time-span filter does not apply
  (`buildResult` gets the units of the chosen release).
- **D9. New code lives in `readers/delivery/`, `metrics/delivery/` and `ui/js/render/delivery*.js`**
  (each file under 200 lines). Existing files gain only registration lines.

## Tasks

### Phase 1: data and lead time

**T1a. Config, release list and JQL builders (pure)** (XS–S)
- Files: `config/feature-delivery.json`, `scripts/lib/delivery/{config,releases,jql}.mjs` and tests.
- Accept:
  - `trackedReleases(defaults, lines)` replays add and remove in order;
  - the release name pattern refuses `26.12 OR 1=1`;
  - the feature JQL and the ER-story JQL equal the spec's text for 26.12;
  - `frozen()` is correct on both sides of 90 days.
- Verify: unit tests.

**T1b. `delivery-feature` reader and collect wiring** (M) (T1a)
- Files: `readers/delivery/{features,featuresRead,index}.mjs`, `lib/scorecard-ledger/lanes.mjs`,
  `collector/{sources,families}.mjs`, `collect.mjs` (args `--release`, `--refresh`), and tests.
- Feature rows carry the facts in spec § 4: transitions from `changelog` (paged), `familyKeys`
  (children from `parent in (…)`, chunked) and `aiTested`.
- Accept:
  - fixture search plus changelog give rows that validate;
  - a release read with a failed changelog is `partial`, and the row has `transitions: null` with a
    reason;
  - D2 retirement is scoped per release (a test with two releases);
  - a frozen release is skipped unless `--refresh`;
  - a subprocess smoke test of `collect --sources delivery --release 26.12` against a fake
    jira-read script.
- Verify: unit tests and the smoke test.

**T2. Lead time metrics and tab skeleton** (M) (T1b)
- Files: `metrics/delivery/leadTime.mjs`, catalog entries, `metrics/functions.mjs` (`feature-delivery`),
  `ui/js/render/fnConfig.js`, `ui/js/render/delivery{Tab,Table}.js`, the API route for release
  units, and tests.
- Accept:
  - median and p75 equal a hand computation from fixture transitions;
  - a missing In Progress gives the left-out reason, and not yet Done/Validated is pending;
  - loop-backs are counted;
  - the tab shows the release picker, tiles and feature table (jsdom test).
- Verify: unit tests and jsdom.

**Checkpoint A** (real 26.12 on a scratch copy):
- 56 features, every row has its release, and a second collect writes 0 new revisions;
- lead time hand-checked for 3 features;
- desktop and 390 px screenshots `output/playwright/harness-scorecard/fd-lead-*.png`, 0 console errors.

**T2b. Releases panel** (M) (T2)
- Files: `ui/deliveryReleases.mjs` (POST handlers; pure validation is in T1a), `ui/server.mjs` (2
  routes), `cli/deliveryReleaseCommand.mjs` + `run.mjs` line, `ui/js/render/deliveryReleases.js`, and
  tests.
- Accept:
  - Add of a valid release with ≥ 1 feature appends a line and syncs it;
  - a malformed release gives 400; one with no features gives 422 and nothing is stored;
  - Remove hides the release and keeps its rows;
  - a second sync while one runs gives 409; a LAN viewer gets 403 and a read-only panel;
  - the CLI `list | add | remove` writes the same file.
- Verify: server tests (the existing guard test pattern), jsdom, and Playwright on the scratch copy.

### Phase 2: defects, PRs and rework

**T3. `delivery-defect` reader, `rework.count` and R1** (M) (T1b)
- Defects are those whose parent is in the family, plus links to the feature (chunked JQL).
  `joinedBy` is recorded.
- Accept:
  - BCIN-6386 fixture: 14 defects, joinedBy `link`;
  - rework.count 6;
  - R1 equals the fixture's Regression = Yes created before Done/Validated;
  - the row dialog lists the defects.

**T4. `delivery-pr` reader, rework time, fixer and wasted** (M–L) (T3)
- Files: `readers/delivery/{prs,prsRead,prCache}.mjs`, `metrics/delivery/rework.mjs`, `moss.mjs`.
- Accept (BCIN-6386 golden fixture of 2026-11-24, spec § 10.3):
  - fixer MOSS 5 and by hand with MOSS PR closed 1;
  - wasted 5;
  - rework time per defect equals merge minus created, or resolutiondate with the "no PR" mark;
  - the pacer never issues more than 30 searches in any 60 s (fake clock);
  - a settled defect is not searched again.

**T5. MOSS close reasons and card** (S–M) (T4)
- Accept:
  - #1900, #25611, #1898 and #1916 are `defect not valid`; #939 is `replaced`; #944 is a card;
  - answering the card writes `facts.mossCloseReason` to `corrections.jsonl`, and the count moves.

**Checkpoint B** (real 26.12):
- the rework, fixer, wasted and close-reason counts are recorded in the answer-key amendment;
- BCIN-6386 equals the golden case, or each difference is explained by later Jira or GitHub changes;
- screenshots.

### Phase 3: attribution

**T6. Attribution methods 1 and 2, R2 and customer by feature** (M) (T3)
- Methods: `causation` (reads `output/customer-defect-analysis/*/analysis/causation.json`, validated
  introducing PR → key → family) and `jira` (parent or link, with the date rule for R2).
- Accept:
  - every attribution has a method, and an unmapped defect has a reason;
  - a release-bucket parent outside the population never attributes;
  - R2 counts features with ≥ 1 attribution among those delivered.

**T7. Sampling** (S–M) (T6)
- Accept:
  - "Check a sample" draws 5 features (seeded, stored) and makes cards for all their attributions;
  - the answers give `attribution.checked` per method, and repeating the draw gives the same sample.

**Checkpoint C:**
- real check, the full screenshot set, a three-persona review (code-reviewer, security-auditor,
  test-engineer) and fixes;
- METRICS-CATALOG "Feature delivery" section and the answer-key amendment, for the owner's signature.

**T8. Blame attribution: go / no-go after Checkpoint C** (L, only if the owner says go).

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Feature workflow differs between projects (status names) | Med | Status names come from transitions. Done or Validated is matched by name, and unknown statuses are listed in notes. Checkpoint A shows them |
| A JQL `parent in (…)` list longer than Jira allows | Med | Chunks of 50 keys, merged with `mergeSearches` |
| GitHub search rate limit and secondary limits | Med | Pacer plus cache; a 403 or 429 stops the read as `partial`, never a crash |
| A collect run takes minutes on the first release | Low | Only the delivery source does this; Sync now shows "running"; the collect lock already exists |
| Changed live data breaks the golden numbers | Low | Fixtures freeze the shapes of 2026-11-24; the real check records the numbers of its own day |

## Open questions

None. The owner answered every one on 2026-11-24.
