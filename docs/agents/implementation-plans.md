# Implementation-plan entry

For nontrivial implementation planning, use the installed `implementation-plan` skill before assigning code. The installed skill's `SKILL.md`, `references/work-item-contract.md`, and `references/readiness-review.md` are the single source of truth; this file only declares the repository entry.

Implementation can begin only after the installed readiness checker passes and two independent reviews complete:

- A cold implementer review identifies material execution decisions.
- A cross-stage contract review reconciles interfaces, identities, sources, states, consumers, tests, and rollback.

Resolve material findings or retain them as explicit open decisions that block implementation. Hand the implementer only the approved active-stage packet and its required dependency contracts.

The repository stage entry consumes one canonical `implementation-plan/v1` object whose work-item IDs exactly equal the active contract stage, its hash-bound passing readiness result, independent cold and cross-stage finding reports, and the user's `implementation-plan` approval. It also consumes exact owned paths, protected foreign paths, non-goals, and a literal read-only closure hook (`cwd`, argv, contract, receipt, evidence root, and expected typed gate result). Missing, drifting, traversing, unreviewed, or open-material input blocks dispatch.

The output is one `cdt-stage-dispatch/v1` packet containing the full canonical work items and explicit RED, GREEN, evidence, rollback, dependency, review, approval, ownership, foreign-path, non-goal, and closure-hook bindings. Its canonical digest excludes only `packetDigest` and `closureGateHook.expected.packetSha256`; the builder writes the same computed digest into both fields, and the closure validator recomputes it from artifact bytes.

Subagent completion returns evidence to the parent. It is neither stage acceptance nor a fresh root session, and it cannot advance the next stage.
