# CLI argparse convention for strategy-knowledge

Every `cmd-*.mjs` entry point in `skills/strategy-knowledge/scripts/lib/` that accepts a `--foo <value>` flag MUST use `expectValue()` from `lib/expectValue.mjs`. Argparse failures (missing flag, missing value, value stolen by next flag, invalid enum) exit **2** with an `Error: ...` stderr line; runtime/IO failures continue to exit **1**. Do not reach for `node:util.parseArgs` even though Node 22 ships it.

## Why not `node:util.parseArgs`

It was the natural first choice — same problem, stdlib-supplied, zero maintenance. We rejected it for one reason: the rest of `strategy-knowledge`'s CLI already prints `Error: <flag> <reason>` and exits 2 for enum-validation failures (`cmd-retrieve.mjs:62-99`, `cmd-compile.mjs:65-77`). Mixing in `parseArgs`'s stdlib error shape (`"Option '--foo' argument missing"` style, exit 1) would create two error-message dialects inside the same skill. Operator-facing consistency mattered more than 15 lines of helper code.

## Consequences

- A second skill needing the same behavior may copy the 15-line helper. Promote to top-level `lib/` only when there are 2+ external consumers (per `CLAUDE.md`'s "lib/ vs skills/" decision guide).
- The skill cannot use `parseArgs` niceties (negation flags, multi-value arrays) without breaking the convention. Acceptable today; revisit if a future flag actually needs them.
- The exit-2 contract for argparse means CI / orchestrator callers can disambiguate "you called me wrong" (2) from "I crashed at runtime" (1). Callers branching on the specific code is the documented contract.
