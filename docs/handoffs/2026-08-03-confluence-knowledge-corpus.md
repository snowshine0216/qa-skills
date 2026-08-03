# Handoff — Confluence knowledge corpus

## Goal

Implement the [Confluence knowledge corpus plan](../superpowers/plans/2026-08-03-confluence-knowledge-corpus.md)
through nine independently verified PRs, preserving durable progress and evidence
for config-driven source sync, knowledge/golden fusion, retrieval evaluation, and
the local review dashboard.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-03-confluence-knowledge-corpus.md`
- Just closed: **Stage 0 — Canonical root, config contract, and facet taxonomy**
  ([PR #612](https://github.com/xuyin_mstr/qa-skills/pull/612), merged into
  `main` as `1f1ae8f9`)
- Next: **Stage 1 — Incremental Confluence discovery and immutable source mirror**
  - Milestone: "The no-argument or release-scoped sync freezes a complete discovery manifest, processes pages and attachments through the configured bounded worker queue, resumes interrupted work, writes atomic versioned source records, downloads only changed attachments, and produces deterministic snapshot/delta/run manifests."
- Remaining after that: Stages 2–8
- Delivery branch: `main`; worktree kept at
  `/Users/xuyin/.codex/worktrees/03a9/qa-skills`

## Branch + PR

- Branch: `codex/confluence-knowledge-corpus-s1`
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

## Remaining (ordered)

- [ ] Implement Stage 1 discovery, immutable mirror, bounded workers, atomic
  manifests, retry, resume, fixtures, and live `26.08` inventory evidence.
- [ ] Ship and merge Stage 1, then repeat the stage evidence/PR lifecycle for
  Stages 2–8.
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
npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync
```
