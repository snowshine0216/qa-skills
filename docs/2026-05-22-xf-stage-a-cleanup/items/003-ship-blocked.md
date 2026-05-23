Ship halted by /ship steps 8+9 review. 2 P1 findings warrant fix-before-push because both impact correctness:

1. **Categorizer regex collision** — `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs`. `isTimeout` runs message-regex first; a `TypeError("Cannot read properties of undefined (reading 'timeout')")` is misclassified as `TIMEOUT`, hiding a programming bug as a transient network issue. Fix shape: move `instanceof TypeError | ReferenceError | RangeError` short-circuit BEFORE the message-regex checks. Or equivalently: in `isTimeout`, guard with `err instanceof Error && !(err instanceof TypeError) && !(err instanceof ReferenceError) && !(err instanceof RangeError)`. Same fix needed for `isParseError` so a TypeError mentioning "JSON.parse" doesn't get reclassified.

2. **Env var whitespace** — `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`. `FQPO_XF_RESERVOIR_OPTIONAL=' 1 '` (whitespace) or `'1\n'` (trailing newline from `echo 1 > .env`) is silently rejected. Operator intent ("silent-degrade") is silently flipped to "fail-loud." Fix: `.trim()` on the value before the Set lookup.

Both fixes ≤ 3 lines each, plus test updates.
