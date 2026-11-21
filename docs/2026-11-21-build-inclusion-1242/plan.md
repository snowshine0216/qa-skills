# Plan: build-inclusion fixes for issue #1242

Branch `fix/build-inclusion-1242` (worktree `.claude/worktrees/build-inclusion-1242`).
Source: https://github.com/xuyin_mstr/qa-skills/issues/1242 plus two owner asks
(2026-11-21): branches other than `m2021` (e.g. `m2612`), and link the skill
into `.agents/skills` as human-only.

## Facts gathered (2026-11-21, live)

- `version/official/latest?branch=m2021` → container `11.7.0100.0001`,
  official `11.6.1200.0146`. `docker/tags?query_version=11.7.0100.0000` → HTTP 500.
- devops tags each repo at a container build: `<ver>_installation_start` (full
  installation builds only) and `<ver>_container_start` (server, container-only).
  For 11.6.1200.0146 the installation tags of server, web-dossier and biweb equal
  the image component commits exactly. binsource has installation tags only
  (0142, 0146 on the 11.6.1200 line).
- iserver tags repeat across container-only builds (0143 and 0144 both run 00669).
- web-dossier pins admin-rest as a Nexus artifact in `artifacts_info.json`
  (`dependencies.admin-rest.nexus_info.version`), bumped by a Jenkins monitor
  roughly hourly ("admin-rest: from A to B"). No GitHub source maps an admin-rest
  build number to a commit.
- workstation-settings has no image component and no installation tag.

## Slices

| # | Slice | Verify |
|---|---|---|
| A | `.agents/skills/build-inclusion` link + `agents/openai.yaml` (explicit-only); bats list | `vitest lib/tests/linkedSkillHumanInvocation.test.mjs`, `bats tests/bash/agents-skill-links.bats` |
| B | Branch: `--branch` has no default; resolved from the target's image tags (`m2612-.-…`), else `m2021`; reported as `branch` + `branchSource`; a PR whose base differs from the target branch gets a `warning`; `upgrade` reads the env's branch when `--branch` is absent | vitest (args, branch, check, upgrade) |
| C | Rollover-safe walk: seeds from `latest_container_version` and `latest_official_build_number`, the tag's version line first; an unreadable version is skipped and recorded (stop after 5 in a row) | vitest (containerWalk, targets) incl. the issue's 11.7.0100.0000 → 500 case |
| D | Routes: binsource = `snapshot` (iserver container → oldest container with that iserver tag → newest binsource `_installation_start` at or below it → ancestry); admin-rest = `pin` (web-dossier commit → admin-rest pin → time of the pin bump; merged after the bump = not-included, ≥6 h before = included, else unknown); workstation-settings = unknown with "not in a server image" | vitest (routes, snapshot, pin, evaluate, check) |
| E | Metadata: a binsource PR that adds or bumps `INCREMENTAL_UPDATE` in a `*.PDS` file gets `requires.metadataUpdate`; key-level `requires`; hint and text say so; SKILL.md Limits | vitest (metadata, check, render, hints) |
| F | Docs (SKILL.md, SPEC), live acceptance run on TEC_L_1183620 with the five PRs, review | live run output |

## Status (2026-11-21)

All slices done: A 50edd45b9, B 51f4f5970, C 0c21e1e59, D 523f11b18, E e6eafd217, F docs.

Live acceptance (`check --env TEC_L_1183620` with the five PRs): exit 0 (was 3);
every image resolves to container 11.6.1200.0146; server#15265, RRE#1918,
admin-rest#11784 (pin 11.6.1200.00457, bump 2026-11-20T15:18:29Z, merged
2026-11-19T10:37:30Z) and binsource#1402 (snapshot
11.6.1200.0146_installation_start, compare ahead) included; workstation-settings#974
unknown with its reason; binsource#1402 `requires.metadataUpdate` 11.06.12.0000 in
JSON and text. `upgrade --env TEC_L_1183620 --version latest` (plan only, exit 4)
reads branch m2021 from the env.

Review (reviewer agent): six findings, all fixed in 5114eccdb. The binsource
snapshot is now `unknown` when the first container that ran the image cannot be
proven (unreadable version, start of line, step cap) or the image was built on an
older line. A pin rollback is `unknown`. A PDS file without a patch gives
`requires.unknown`. `branchError` is reported, and `evidence.test.mjs` was added.
After the fixes: `--env TEC_L_1183620` gives the same result; `--container
11.7.0100.0001` reads binsource `unknown` (11.7.0100.0000 unreadable), not a guess.

Tests: `npx vitest run skills/build-inclusion` 34 files / 310 tests pass. Full
`npx vitest run`: 19037 passed, 6 failed, all in
`skills/fix-confirmation/.../installed` (INSTALLED_SOURCE_ESCAPE on this worktree's
symlinked node_modules). Those 5 files pass in the main checkout (15/15).
`bats tests/bash/agents-skill-links.bats` 4/4.
