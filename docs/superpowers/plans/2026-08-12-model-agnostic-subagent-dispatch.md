# Plan: Model-agnostic native subagent dispatch

## Context

The shared Codex dispatch contract currently excludes `qa-capability-summarizer` and
`qa-capability-draft-resolver` from native Codex dispatch even though generated Codex roles
exist for both agents. This blocked the active BCIN-9122 plan when the separate Claude runtime
authentication expired. The user explicitly decided that every manifest role may run through
the active session's native subagent runtime.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Native role eligibility | Every named manifest role may use the active session's matching native project role | Preserve runtime-specific exclusions for `tools: []` roles | Low: restore a role allow/deny policy in the central dispatch contract and its test |
| No-tool declarations | Treat `tools: []` as behavioral guidance under runtimes that inherit parent tools | Claim hard tool isolation across every runtime | Medium: requires runtime-enforced child tool denial and new provenance validation |
| Scope | Change the central dispatch contract, agent guidance, and regression test only | Modify each consuming skill independently | High: duplicated policy would drift across skills |

These decisions are pre-approved by the user's instruction: "for ANY subagent, should be
model-agnostic, so if now it's in codex session, codex subagent is allowed."

## Assumptions & open questions

- The matching named role remains mandatory when `agentName` is present.
- Parent-attested model/runtime receipts remain mandatory and unchanged.
- No open question blocks implementation.

## Out of scope

- Adding a Codex shell-out or changing `SUBAGENT_RUNTIME`.
- Enforcing hard per-child tool denial in Codex.
- Changing model tier mappings or the capability evidence schemas.

---

## Steps

1. Replace the hardened-runtime exception test with a model-agnostic eligibility contract.
2. Update the central Codex dispatch reference and `CLAUDE.md` guidance.
3. Run focused and repository skill validation, commit only these scoped files with a clear behavior-focused message, then resume BCIN-9122.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Model-agnostic dispatch contract | `npx vitest run lib/tests/codexAgentDefinitions.test.mjs` | Exit 0, all tests pass |
| A2 | Skill frontmatter and repository rules | `npm test -- --run lib/tests/codexAgentDefinitions.test.mjs` | Exit 0 |
| A3 | Commit isolation | `git diff --cached --name-only` | Lists only the plan, dispatch reference, guidance, and test |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Dispatch wording | Open `docs/reference/codex-subagent-dispatch.md` | Every named role can use the matching native role; inherited tools are disclosed; receipts remain required | Git diff in commit |
