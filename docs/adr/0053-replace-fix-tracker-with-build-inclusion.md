# Replace fix-tracker with build-inclusion

## Status

Accepted — 2026-11-17 (owner decisions recorded in
`docs/2026-11-17-build-inclusion/SPEC.md`). Supersedes ADR-0011;
that ADR remains as history.

## Context

fix-tracker followed each fix PR through its version-propagation chain (module package bumps,
report-editor, web-dossier) to terminal Jenkins builds and container images. It discovered
containment by scraping Jenkins build logs and checkouts, kept per-fix state and a registry
under `output/fix-tracker/`, served a board, and was meant to run on a cron sweep.
fix-confirmation's containment domain consumed it: its contract said a fix is **Built** only
when it owns a `kind: "fix-tracker"` observation.

On 2026-11-17 five Ready-For-Validation defects were labelled `ai-verify-blocked` because the
verifier could not prove the merged PR was in the environment or app it would test. The
diagnosis showed that authoritative commit sources already exist and are simpler to read on
demand than a log-scraped propagation chain:

- devops `docker/tags` records each image's component `git_repo` and `commit_hash`;
- an iOS build's `Info.plist` carries `commit_id`;
- web-dossier pins an exact `@mstr/react-report-editor` version, which maps to a report-editor
  tag;
- GitHub `compare/<merge>...<deployed>` answers ancestry (`ahead` or `identical` = included).

Comparing served files for identity with the merge blob was also wrong: deployed code is newer,
so identity fails even when the fix is in. Ancestry is the right test.

## Decision

- Delete `skills/fix-tracker/` (CLI, sweep, board server, cron script, tests), its
  `.claude/skills` link, `tests/bash/fixtracker-cron.bats`, its `.env.example` block and its
  `output/` ignore rule.
- Delete fix-confirmation's containment domain, whose only authority was fix-tracker:
  `scripts/containment.mjs`, `scripts/lib/domains/containment/`, its tests and
  `references/contracts/containment.md`. The rest of fix-confirmation is unchanged.
- `build-inclusion` owns inclusion checks: per PR, resolve the merge commit, read the deployed
  commit from the authoritative source for that repository (or, for mojojs, a PR-diff token
  fingerprint of the served JS), and compare by ancestry. See
  `docs/2026-11-17-build-inclusion/SPEC.md`.

## Consequences

- There is no board, no registry and no cron sweep. Inclusion is checked per ticket, on demand,
  when a verifier needs it, and the result is written under `output/build-inclusion/<KEY>/`.
- "Not deployed yet" is now distinguishable from "blocked": the check returns a next action
  (`VERIFY`, `INSTALL_APP`, `UPGRADE_AVAILABLE`, `WAITING_FOR_BUILD`, `UNKNOWN`) instead of a
  verifier giving up.
- The propagation-chain glossary in `CONTEXT.md` (tracked fix, root PR, hop, version trail,
  terminal target, build correlation) is retired.
- Existing `output/fix-tracker/` data on any machine is left untouched and is no longer read.
- Restore if needed: check out the commit before this ADR and copy `skills/fix-tracker` back.
