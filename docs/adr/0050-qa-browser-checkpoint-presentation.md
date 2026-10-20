# Grounded prose checkpoints retain manifest identity

## Status

Accepted — 2026-10-20. Implements the approved checkpoint-presentation contract for
qa-browser-test; extends [ADR 0024](0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md)
and [ADR 0027](0027-qa-browser-test-canonical-sharded-run-artifacts.md).

## Decision

The coverage manifest and journals keep immutable unit/check IDs. New v2 plans author
single-line action/result descriptions in bounded JSON planner packets before canonical
initialization. The presentation sidecar binds each unit/check to exact text and source
references, with unchanged manifest and exact source digests. Markdown rows show prose
without IDs; exact unit+text resolution identifies checks before order validation.

Structural validation proves membership, source references and binding. A real semantic
review judges actionability and fidelity, including exact variations, fixtures, negatives
and secondary parity. Presentation digest participates in review, immutable snapshots,
user approval and admitted executor authority. Current text never upgrades old evidence.

Final partition measures full prose. Setup-only planner ownership and runtime glyph-only
ownership remain strict. Typed description failures re-enter JSON authoring. Complete
rewrites preserve Setup/Notes/statuses by unit/check identity, freeze a hash-bound candidate,
and release only their fully settled owned authoring wave to pending under the commit lock.
The strict whole-generation publisher runs after lock release and invalidates review/approval.
Persisted task state is reloaded before another save. Recovery retries the exact candidate;
publication recovery resolves complete old/new generations before ordinary reads resume.

## Compatibility and consequences

Existing legacy descriptors retain their original format indefinitely; default changes do
not migrate existing runs. V1 stays historical and v3 remains direct action/oracle projection.
Migration of historical execution requires its own reviewed, owner-fenced operation and
never rewrites journal/result/evidence history. Prompt/output/shard ceilings remain fixed;
oversized atomic units fail rather than losing source meaning.

The active operator/agent contract is
[checkpoint presentation](../../skills/qa-browser-test/reference/checkpoint-presentation.md).
