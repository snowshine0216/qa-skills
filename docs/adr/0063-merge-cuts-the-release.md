# Merging a PR cuts the release; the CHANGELOG decides the version

## Status

Accepted, 2026-12-01 (owner, in chat: "add hook so that in future, it will bump the release version automatically";
choices: merge command, bump from CHANGELOG, MIN_VERSION stays manual). Builds on
[ADR 0062](0062-skill-freshness-hooks-and-min-version.md).

## Context

Releases were hand-made `chore: bump` commits; v1.21.0 → v2.0.0 went through about 150 merged PRs with no bump.
There is no event to attach an automatic bump to: PRs are merged on GitHub, so no local git hook fires, and
GitHub Actions does not run on this repo (the v2.0.0 tag never started `release.yml`).

## Decision

1. **`qa-skills merge <pr>` is how PRs land.** It merges the PR (merge commit), then runs
   `lib/release/cutRelease.mjs` against a temporary worktree of `origin/main`. `qa-skills release` runs only the
   second half.
2. **The CHANGELOG `## Unreleased` section decides the bump**: a `### Breaking` bullet → major; an `Added`,
   `Changed` or `Removed` bullet → minor; any other bullet → patch; empty → no release. Each PR adds its entry
   under Unreleased, as before.
3. A release commits `VERSION` + `CHANGELOG.md` as `chore: bump to vX.Y.Z` on main, pushes an annotated tag and
   creates the GitHub release from that section (`scripts/release-notes.sh`).
4. **`MIN_VERSION` is never changed automatically.** A major bump does not block anyone by itself (ADR 0062).
5. **A Claude Code `PreToolUse` hook** (`.claude/hooks/route-merge-to-release.mjs`) blocks a raw PR merge through
   the gh CLI in this repo and names `qa-skills merge <pr>`. Prefixing the command with
   `QA_SKILLS_ALLOW_RAW_MERGE=1` merges without releasing.

## Consequences

- Every merge with a changelog entry produces a release; versions move often (mostly minor/patch).
- A merge in the GitHub web UI or from Codex/Copilot bypasses the hook. `qa-skills release` cuts the pending
  release afterwards from whatever accumulated under Unreleased.
- Two releases never collide on a tag: the release refuses when the next tag already exists on origin.
- If GitHub Actions is enabled later, `release.yml` still skips a release that already exists.
