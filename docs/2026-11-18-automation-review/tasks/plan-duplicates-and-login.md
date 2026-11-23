# Plan: duplicates and login (SPEC-duplicates-and-login.md)

Two independent slices, one implementer each (own worktree), then integration on `areview-owner-verdict`.

- **L1 login in new tickets** — files: `scripts/lib/file/{compose,attempt,…}.mjs`, tests under `scripts/test/file/`,
  SKILL.md file bullet. Verify: `npx vitest run skills/automation-review`.
- **D1 R-DUP** — files: `scripts/lib/rules/duplicate.mjs` (new), decide wiring (`runstate/decidePhase.mjs`), pack
  param, run output `duplicates`, SKILL.md, SPEC-rule-engine note. Verify: `npx vitest run skills/automation-review
  skills/harness-scorecard/scripts/test/readers/areview`.
- **Integrate**: cherry-pick both, full gate, review (code / security / test), PR, merge on owner's standing ask.
