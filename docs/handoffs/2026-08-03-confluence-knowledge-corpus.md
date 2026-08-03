# Handoff — Confluence knowledge corpus

## Goal

Implement the [Confluence knowledge corpus plan](../superpowers/plans/2026-08-03-confluence-knowledge-corpus.md)
through nine independently verified PRs, preserving durable progress and evidence
for config-driven source sync, knowledge/golden fusion, retrieval evaluation, and
the local review dashboard.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-03-confluence-knowledge-corpus.md`
- Just closed: **Stage 3 — Classification, structured facets, staging, and
  governed domain fusion** ([PR #617](https://github.com/xuyin_mstr/qa-skills/pull/617),
  merge `ef6ce166`).
- Just closed: **Stage 4 — Cross-functional ownership bridge through
  qa-plan-gap-miner** ([PR #618](https://github.com/xuyin_mstr/qa-skills/pull/618),
  merge `e4143bca`).
- Just closed: **Stage 5 — Golden corpus normalization and generic evaluator**
  ([PR #619](https://github.com/xuyin_mstr/qa-skills/pull/619), merge `e7189751`).
- Just closed: **Stage 6 — detailed retrieval and golden backtests**
  ([PR #621](https://github.com/xuyin_mstr/qa-skills/pull/621), merge `ff325488`).
- Stage 7 is closed by [PR #622](https://github.com/xuyin_mstr/qa-skills/pull/622),
  merge `62d0576c`.
- Stage 8 implementation and all exit gates are complete; PR/merge closeout is
  active.
- Delivery branch: `main`; worktree kept at
  `/Users/xuyin/.codex/worktrees/03a9/qa-skills`

## Branch + PR

- Branch: `codex/confluence-knowledge-corpus-s8`
- PR: [#623](https://github.com/xuyin_mstr/qa-skills/pull/623) (Stage 8
  shipping)

## Environment & ports

- Node.js 22+ through the repository node-runtime helper.
- Offline fixture work requires no Confluence credentials.
- Live Stage 1 release verification uses the existing `lib/env.mjs` Confluence
  profile; credentials must never enter config, evidence, or commits.
- The dashboard binds only to `127.0.0.1`; its default port is `4319` and can
  be changed with `strategy-knowledge dashboard --port N`.

## Done (with evidence)

- [x] Stage 0 source/config/facet implementation — evidence:
  `docs/superpowers/plans/evidence/confluence-knowledge-corpus/stage-0.md`.
- [x] Stage 0 full repository gate — 17,067 Vitest tests, isolation, 138 Bats,
  and 13 cleanup checks passed.
- [x] Stage 0 PR merged to `main` — PR #612, merge `1f1ae8f9`.
- [x] Stage 1 release mirror — 17 pages, 41 attachment manifests, zero
  unresolved failures, idempotent rerun, PR #614, merge `c5c610a9`.
- [x] Stage 2 XMind/attachment ingestion — 30/30 XMind converted, zero
  unresolved failures, PR #615, merge `b3378e9b`.
- [x] Stage 3 classified/faceted inventory — 17/17 pages indexed and staged,
  production isolation and digest-bound publication guards passed, 17,144-test
  Vitest gate passed.
- [x] Stage 4 governed XF promotion — one reusable fixture staged, one
  source-specific fixture rejected, approval/publisher ownership and Phase 4.5
  leak filters passed, 17,157-test Vitest gate passed.
- [x] Stage 5 golden normalization — five approved cases, 153/153 terminal
  leaves disposed, three candidates excluded, deterministic offline digest,
  and 17,173-test Vitest gate passed.
- [x] Stage 6 detailed evaluation — 14/14 Phase 0 and 11/11 Phase 4.5
  retrieval cases passed, five approved goldens passed, three candidates stayed
  unscored, 11/11 leak mutations were detected, and the deterministic digest is
  `aacc8a1260e76ac1536f6b136d2595eaf62aac02f8401e954ff0769cf2f68aa1`.

## Remaining (ordered)

- [x] Ship and merge Stage 3 — PR #617, merge `ef6ce166`.
- [x] Ship and merge Stage 4 — PR #618, merge `e4143bca`.
- [x] Ship and merge the verified Stage 7 branch — PR #622, merge `62d0576c`.
- [x] Stage 7 dashboard — 17/17 release parity, 132/132 indexed artifact
  previews, 33/33 latest evaluation cases, four output formats, reload-safe
  configured sync, digest feedback, zero serious accessibility findings, and
  the full 17,406-test repository gate passed.
- [x] Produce the Stage 8 documentation sync and consolidated verification
  report.
- [ ] Merge Stage 8 PR #623; the linked PR is the authoritative merge record.

## Deviations

- The approved plan originally used an integration branch. The operator later
  explicitly directed every stage PR to target and merge into `main`; the plan
  and progress ledger record that override.
- Pre-landing subagent review was unavailable under the session's no-subagent
  policy. Stage 0 used direct code, silent-failure, and adversarial review; it
  found and fixed nested credential-key validation before merge.
- Stage 7 used the same direct adversarial-review fallback. It fixed durable
  sync identity/progress, concurrent feedback-chain integrity, strict mutation
  input/CSP, and confined evaluation-output preview before the full gate.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Root page IDs are config-owned; never add a `--root-page-id` escape hatch.
- `server` is an execution plane, not a client surface. iServer and Modeling
  Service are backend components; MicroStrategy `document` and attached
  `document-file` are distinct facets.
- The full repository suite buffers output and takes roughly five minutes.
- `npm install` may remove the historical root `version` field from
  `package-lock.json`; preserve it unless an intentional lockfile migration is
  part of the stage.

## Next command to run

```bash
node skills/strategy-knowledge/scripts/writeVerificationReport.mjs --release 26.08 --evidence-root output/verification/confluence-corpus --output docs/2026-08-03-confluence-knowledge-corpus/verification-report.md
```
