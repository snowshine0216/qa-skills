# QA skill router implementation plan

[Proposed spec](../SPEC.md) · [Routing guide](../ROUTES.md) · [Task checklist](todo.md)

1. **Prove discovery and handoff first.** Use temporary checkout fixtures on Codex, Claude Code, and Copilot CLI. Verify that one router entry loads and that a direct natural-language request or explicit router invocation hands the original target to a fixture child. Probe questions, quotations, status reports, and ambiguous targets in fresh sessions. Record whether native invocation or the canonical-file handoff preserves the child's contract.
2. **Register the router and add the full routing guide.** Link one canonical Markdown skill through the two existing project registries. Extend the invocation contract test for the router and table-drive the examples that distinguish neighboring skills. Show the direct invocation where a campaign requires it.
3. **Wire planning and execution first.** Add narrowly scoped entries in the existing `qa-test-plan` and `qa-test-run` contracts. Exercise the owner gates, the approved-plan check, and resume. This establishes the pattern for downstream opt-in.
4. **Add exploration, summaries, customer investigation, the scorecard, and new automation as independent slices.** For each, prove inputs resolve correctly and test its earliest gate using fixtures. Check the canonical QA plan is consumable by `qa-summary` through its existing plan override. Test one direct and one ambiguous prompt per route. Exercise the automation-review and fix guidance without entering their action paths.
5. **Verify supported hosts and document results.** Record the launch and guidance matrix by route and host. Update README and the Unreleased changelog and run the repository suite.

The first step precedes skill or policy edits. Bounded code slices follow the repository's implementer and failing-test-first workflow. Store mutable test evidence beneath the primary checkout's `output/` tree. If a host fails to distinguish a direct action request from guidance or cannot preserve a child contract, use the documented direct invocation for the affected route and record the gap before claiming support.

## Planning baseline

`npx vitest run lib/tests/linkedSkillHumanInvocation.test.mjs bin/qa-skills-dispatch.test.mjs` passed 56 tests. Local versions found were Codex CLI 0.172.0 and Claude Code 2.1.334. Copilot CLI was absent from the local PATH during planning. See the [verification record](../VERIFICATION.md) for the completed host matrix.
