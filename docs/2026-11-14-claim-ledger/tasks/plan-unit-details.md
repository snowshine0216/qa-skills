# Implementation Plan: unit details, verify and author evidence, cost per feature

Source spec: `../SPEC-unit-details.md` (owner feedback of 2026-11-18).
Branch: `harness-scorecard-enhancements` (from `main` 3ae969407). Todo: `todo-unit-details.md`.

## Overview

Make every "Show the N behind this" panel on the RTT verify and New feature test tabs complete
(title, feature, why and evidence for every unit), show only the units the owner asked for on the
fallback and customer-escape cards, make RTT verify read only the strategy-test session stamps and
show the sessions behind every spend figure, and split New feature test cost per skill per feature.

## Findings that shape the plan (verified 2026-11-18 on a scratch copy of the live data)

- **RTT cost missing:** Claude Code writes `cost-state` only when a session exits. Session df5ecbea
  (BCED-8036 + BCVE-11686, via strategy-test) exited at 15:51; the last live collect ran at 15:26
  and read `NO_USAGE`. A scratch collect after the exit read **$14.47, 59.7 min active**. No code
  bug in the reader; the page just never said why. A second bug, already fixed in 979f3589a: a
  collect whose Jira read fails dropped the verify rows from the usage join, so the session read
  "unmatched" and the verify rows kept stale usage.
- **Per-skill RTT row shows 0 / 7 coverage** even with the session reported. The cause is the same
  stale usage (fixed); it must be re-checked on a collect where Jira works.
- **NOT_EVIDENCE_TARGET:** the 12 units behind "Plans that reached approval" are plan rows
  (`kind: plan`); the panel shows an Evidence button for the whole `plan-scenario` lane, while the
  server accepts only scenarios.
- **Author "pending" 5:** author runs with no PR (BCED-7586 ×2 and BCIN-152 blocked or in progress;
  BCIN-1140 r0 and BCIN-9416 r0 superseded by later runs that opened PRs 25557 and 25357).
- **Contract 2 / 15:** BCIN-9416's 13 TCs read not authored because its run failed at `local_run`
  and PR 25357 was opened outside the run (joined by feature key). That is the rule working;
  the TC rows only need to say so.
- **Customer escapes:** escape.rate = 0 / 82; the panel lists all 82.

## Architecture decisions

- **Why is computed; the owner's note is separate.** Each metric gives `{ code, text }` per unit
  from its own table (the existing `reasonFrom` pattern). The owner's free-text note is a
  `corrections.jsonl` line with field `note`: it rides the existing answer route (loopback only,
  append-only) and `applyCorrections` never turns it into a fact, so no number can move.
- **PR → feature join moves into one pure module** (`collector/settle/authorPrs.mjs`): run-recorded
  PR, then contract spec files, then key / TC id / branch name; empty run repo no longer blocks.
  PRs that join no run but name a new-feature key become their own author-pr rows
  (`facts.noRun: true`). Contract coverage reads the joined PRs' `files`.
- **New metric modules instead of growing `skills.mjs`:** `metrics/verify.mjs` and
  `metrics/author.mjs`; `skills.mjs` spreads them in. Keeps each module under ~120 lines.
- **A unit may name a part of its row:** `unit(row, hit, hitOf, reason, detail)`; `detail` (a
  contract TC) flows through `unitView` to `/api/rows`. One optional field, no new lane.
- **Names come from one lookup built per request:** `/api/rows` builds `{ defect summary by key,
  feature summary by key }` once and passes it to `unitSummary`, so verify, escape, author and
  plan units get titles without touching the ledger.
- **Hits-only panels are a server flag, not a UI special case:** `/api/rows` returns
  `display: { listed: 'hits', summary }` for `verify.fallback` and `escape.rate`, plus `jql` for
  escape.rate. The panel renders what it is told.
- **Evidence grows by kind:** `evidenceTarget` accepts verify, author-pr and plan rows; a bundle
  builder per kind (`verifyEvidence.mjs`, `authorEvidence.mjs`, plan via `planEvidence.mjs`); one
  listing function per root, same bounded-read rules; the file route gains `rtt-verify/` (`.md`,
  images, `receipts/session-*.json`) and `qa-wdio-author/` (`.md`). Network logs never served.
- **Cost per feature never splits a session** (owner): full cost in each feature, marked shared;
  the All features row counts sessions once and must equal the function's Spend (a test asserts it).
- **Escape population as a filter JQL** (owner): built from the tested features and the cutoff,
  not a key list; the panel says Jira's count may differ.
- **qa-wdio-author `record-pr`** (owner rule): the only cross-skill change. A small CLI verb that
  writes the run's `pr.json` and `task.pr_url`; SKILL.md makes it mandatory for a PR opened outside
  the `pr` stage.

## Task list

Slices are vertical: each ends with a visible change on the page and its own test.

### Phase 1: RTT verify tab
- [x] T0 Jira-failure carry of verify rows into the usage join (979f3589a).
- [ ] T1 Verify units complete: reasons for all four verify metrics (`metrics/verify.mjs`, written,
      green), verify title and feature in `/api/rows`. S, 3 files.
      *Accept:* every verify unit has key, title, feature, why. *Verify:* `metrics/verify.test.mjs`,
      `ui/rowsRoute.test.mjs`.
- [ ] T2 Fallback panel lists only blocks; the rest is one count line. S, 3 files.
      *Accept:* 0 blocks → group shows 0 and "None."; summary line "43 decided by the AI".
      *Verify:* `rowsRoute`, `unitsPanel` tests.
- [ ] T3 RTT verify is strategy-test only: label, `evidence.json` under `rtt-verify/` ignored. S, 4 files.
      *Verify:* `stamps.test.mjs`, `cost.test.mjs` (UI label).
- [ ] T4 Verify evidence: Jira state plus each `rtt-verify/<KEY>/<run>/` (results.md, screenshots,
      session receipt with cost). M, 5 files. *Verify:* listing, bundle, file-route, panel tests.
- [ ] T5 Sessions behind the spend, every function: start, skills, tickets or folders, model,
      USD, active time, or the skip reason in words (NO_USAGE → "no cost record yet: Claude Code
      writes it when the session ends"). M, 4 files. *Verify:* API + `fnCost` tests.

### Checkpoint A (after T1–T5)
- [ ] Harness-scorecard suite green; scratch collect with Jira working: RTT Spend $14.47,
      per-skill coverage no longer 0 / 7, fallback panel 0 blocks, coverage panel complete.
- [ ] Desktop and 390 px screenshots `output/playwright/harness-scorecard/ud-rtt-*.png`.
- [ ] **Owner looks at the RTT tab before Phase 2.**

### Phase 2: New feature test tab
- [ ] T6 Plan evidence (fixes NOT_EVIDENCE_TARGET): plan files, status, case counts, plan
      sessions; Evidence button only where the server has a bundle. M, 4 files.
- [ ] T7 Why for `defect.discovery-coverage`, `plan.approved`, `escape.rate`; defect feature
      falls back to its feature keys. S, 3 files.
- [ ] T8 PR → feature join (`settle/authorPrs.mjs`): run-recorded PR, contract spec files, key /
      TC id / branch; empty repo no longer blocks; no-run feature PRs become rows. M, 4 files.
      *Accept:* on the scratch cache, 25557, 25357, 25162 and 25444 join their features; 25313 joins
      BCIN-9416 until its `record-pr` backfill, then BCIN-152.
- [ ] T9 author.merged units = PRs; runs with no PR left out (superseded / no PR); reasons for
      merged and first CI (`metrics/author.mjs`, written, not green). S, 3 files.
- [ ] T10 Contract coverage from PR files; reader keeps TC purpose and spec path; contract unit
      key = TC, title = purpose, why names the PR and file. M, 4 files.
- [ ] T11 qa-wdio-author `record-pr` verb + SKILL.md rule + tests; backfill commands for 25313,
      25357, 25162 handed to the owner. M, 4 files (other skill).
- [ ] T12 Author evidence: PR link, merge and CI state, run status and stages, contract TCs with
      spec files, `HANDOFF.md` and `reports/*.md`. M, 4 files.
- [ ] T13 Customer escapes panel lists only customer escapes with defect detail; population as a
      filter JQL with copy and Jira link. S, 3 files.
- [ ] T14 By feature: qa-test-plan, qa-test-run, qa-wdio-author cost columns, total, shared
      marker, All features row equal to Spend. M, 4 files.
- [ ] T15 Owner note per unit: Note button in every units panel, POST through the answer route
      (loopback only), field `note`, shown under the Why; never moves a number. M, 5 files.

### Checkpoint B (complete)
- [ ] Gate: `npx vitest run skills/harness-scorecard skills/qa-test-plan skills/qa-test-run
      lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans`.
- [ ] Scratch real check of every spec §4 item; screenshots `ud-nft-*.png` desktop and 390 px.
- [ ] code-reviewer, security-auditor (new served roots), test-engineer in parallel; fixes.
- [ ] METRICS-CATALOG (author.merged units, verify label wording), HANDOFF updated.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Serving `rtt-verify/` and `qa-wdio-author/` exposes secrets (network logs, step JSON) | High | Allow-list by extension and exact JSON path; `*.txt` never served; security-auditor on T4/T9 |
| `author.merged` change moves a headline number (2 / 2 + 5 pending → 2 / 2 + 0 pending) and author cost population | Med | Spec decision 5 recorded; catalog amendment for owner sign-off |
| Reader change (TC purpose) re-versions every author row once | Low | Expected; noted in handoff |
| Jira timed out in the scratch collect | Med | Re-run collect for Checkpoint A; if it fails again, check with the owner (VPN) |
| Per-feature cost double-counts shared sessions | Med | Shared marker plus All features row asserted equal to Spend |

## Owner answers (2026-11-18)

1. Why: automatic, plus a note field the owner types (T15).
2. Authored PRs: the real list is 25557 → BCIN-1140, 25444 → BCIN-10482, 25357 → BCIN-9416,
   25313 → BCIN-152 (mistaken key in its body), 25162 → BCED-7586. Count PRs with no author run.
   Enforce: qa-wdio-author records every PR it creates; the scorecard fetches it; merged = valid.
3. Cost per feature: full cost in both features, marked shared.
4. Customer escapes: a filter JQL, not the key list.
5. Contract coverage: from the merged PR's changed files.
