# Handoff — Confluence knowledge corpus

## Goal

Implement the [Confluence knowledge corpus plan](../superpowers/plans/2026-08-03-confluence-knowledge-corpus.md)
through nine independently verified PRs, preserving durable progress and evidence
for config-driven source sync, knowledge/golden fusion, retrieval evaluation, and
the local review dashboard.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-03-confluence-knowledge-corpus.md`
- Just verified: **Stage 2 — Shared secure XMind and attachment ingestion**
  (PR pending)
- Next: ship Stage 2, then start **Stage 3 — Classification, structured facets,
  staging, and governed domain fusion** from refreshed `origin/main`.
- Remaining after Stage 2: Stages 3–8
- Delivery branch: `main`; worktree kept at
  `/Users/xuyin/.codex/worktrees/03a9/qa-skills`

## Branch + PR

- Branch: `codex/confluence-knowledge-corpus-s2`
- PR: none yet

## Environment & ports

- Node.js 22+ through the repository node-runtime helper.
- Offline fixture work requires no Confluence credentials.
- Live Stage 1 release verification uses the existing `lib/env.mjs` Confluence
  profile; credentials must never enter config, evidence, or commits.
- No dashboard port is required until Stage 7.

## Done (with evidence)

- [x] Stage 0 source/config/facet implementation — evidence:
  `docs/superpowers/plans/evidence/confluence-knowledge-corpus/stage-0.md`.
- [x] Stage 0 full repository gate — 17,067 Vitest tests, isolation, 138 Bats,
  and 13 cleanup checks passed.
- [x] Stage 0 PR merged to `main` — PR #612, merge `1f1ae8f9`.
- [x] Stage 1 release mirror — 17 pages, 41 attachment manifests, zero
  unresolved failures, idempotent rerun, PR #614, merge `c5c610a9`.

## Remaining (ordered)

- [x] Complete Stage 2 shared conversion, recovery commands, live attachment
  inventory, and evidence; 30/30 release XMind artifacts converted with zero
  unresolved failures; full 17,119-test gate passed.
- [ ] Ship and merge Stage 2.
- [ ] Repeat the stage evidence/PR lifecycle for Stages 3–8.
- [ ] Produce the Stage 8 documentation sync and consolidated verification report.

## Deviations

- The approved plan originally used an integration branch. The operator later
  explicitly directed every stage PR to target and merge into `main`; the plan
  and progress ledger record that override.
- Pre-landing subagent review was unavailable under the session's no-subagent
  policy. Stage 0 used direct code, silent-failure, and adversarial review; it
  found and fixed nested credential-key validation before merge.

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
git diff --check && git status --short
```
