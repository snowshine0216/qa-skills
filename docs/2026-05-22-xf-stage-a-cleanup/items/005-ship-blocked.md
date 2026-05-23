Ship halted by /ship steps 8+9 review. 1 P0 finding warrants fix-before-push because the sub-fix's stated purpose (prompt-injection hardening) is incompletely met:

**Sub-fix (c) sentinel injection** — `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs`. If `args.draftMarkdown` contains the literal string `<DRAFT_PLAN_MARKDOWN_END>` (or `<DRAFT_PLAN_MARKDOWN_BEGIN>`), the prompt contains duplicate sentinels. A downstream parser splitting on the first END would lose content after the embedded sentinel; an LLM reading the prompt could be confused about the boundaries of the draft.

Fix shape (smallest correct change): pre-check the body for either sentinel string and throw / refuse to build the prompt if found. The check is a one-line `if (args.draftMarkdown.includes('<DRAFT_PLAN_MARKDOWN_BEGIN>') || args.draftMarkdown.includes('<DRAFT_PLAN_MARKDOWN_END>')) throw new Error(...)`. Add a test case asserting the throw fires when a draft contains the sentinel.

Other adversarial-flagged P1 (large-file OOM in malformed-JSONL counting in sub-fix (b)) is a pre-existing pattern that this sub-fix did NOT claim to fix. Deferred to follow-up.
