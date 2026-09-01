# Plan: Codex explicit-only skill invocation

## Context

The repository exposes 20 skills to Codex through `.agents/skills`. Eleven of those linked skills declare `disable-model-invocation: true` in `SKILL.md`, but current Codex invocation policy is configured separately in `agents/openai.yaml` through `policy.allow_implicit_invocation`. Only `customer-defect-triage` currently has an `agents/openai.yaml`, and it has no policy block.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Scope | Update the 11 campaign skills currently linked through `.agents/skills` | Update all 21 authored skills that carry `disable-model-invocation: true`, including Claude-only skills | Low: add the same metadata when another skill becomes Codex-discoverable |
| Cross-host compatibility | Preserve `disable-model-invocation: true` and add the Codex policy | Replace the legacy field | Medium: replacement could silently restore model invocation in another host |
| Policy location | Store `policy.allow_implicit_invocation: false` in each skill's `agents/openai.yaml` | Add a repository-global convention only | Low, but the per-skill file is the Codex-supported contract |
| Existing UI metadata | Merge the policy into `customer-defect-triage/agents/openai.yaml` | Replace its interface block | Low, but replacement would unnecessarily discard presentation metadata |

## Assumptions & open questions

- The request applies to the 11 currently Codex-linked campaign skills identified in the preceding audit.
- Library skills remain implicitly invocable.
- No behavioral skill evaluation is needed because the skill instructions and descriptions do not change.
- Open question requiring approval: accept the current-linked scope of 11 rather than expanding to all 21 authored explicit-only skills.

## Out of scope

- Changing skill descriptions, commands, scripts, or workflow instructions.
- Linking additional skills into `.agents/skills`.
- Removing the existing `disable-model-invocation` compatibility metadata.
- Changing Claude skill discovery behavior.

---

## Steps

1. Extend the linked-skill invocation contract test so every non-library skill in `.agents/skills` requires `agents/openai.yaml` with `allow_implicit_invocation: false`.
2. Run the focused test and capture its expected failure before implementation.
3. Add minimal `agents/openai.yaml` policy files to the ten affected skills without one, and merge the policy into `customer-defect-triage`'s existing metadata.
4. Run the focused contract test and the repository test suite.
5. Review the diff, update release metadata required by the ship workflow, commit, push, and open a PR targeting `main`.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Codex-linked campaign skills are explicit-only | `npx vitest run lib/tests/linkedSkillHumanInvocation.test.mjs` | Exit 0 with no failed tests |
| A2 | Repository regression suite | `npm test` | Exit 0 with no failed tests |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final metadata diff | `git diff -- skills/*/agents/openai.yaml lib/tests/linkedSkillHumanInvocation.test.mjs` | Exactly the 11 audited linked campaign skills are explicit-only; existing interface metadata is preserved | PR diff |
