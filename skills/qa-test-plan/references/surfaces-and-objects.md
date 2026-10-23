# Surfaces, parity, and objects

## Surface selection

Name the concrete client and object, with variants where they change behavior; use `authoring` or `consumption` as the mode. Seed possibilities from the evidence: Library Report, Dashboard, ModernGridViz, ClassicGridViz, or Document; BI Web Report or Document; Workstation Report or Dashboard; Developer Report; iOS or Android Dashboard or Document. This is a prompt for selection, not a requirement to test every surface.

When an API reveals behavior, still include the user's client journey. Route Workstation editor or native-shell behavior through native Workstation. Use WebStation for that behavior only when parity is confirmed for the capability.

## Legacy parity

Ask once whether the feature ports a legacy surface. If it does, look for a scoped `knowledge/domain/capability-matrix-*.md` source. Turn its dimensions into coverage and carry every `Unconfirmed` value into Open questions. Cite the source in Context. If no matrix exists, record that gap and ask which behavior is in scope; do not invent parity claims.

## Test objects

During skeleton planning, name only objects needed by proposed cases and only when evidence identifies them. A known inventory name establishes that an object exists; it does not establish that it supports a needed capability. Keep accounts and environment details out of the skeleton unless needed to explain a question. In the detailed stage, follow the `strategy-object-inventory` skill and record unverified recipes honestly.

Source guides: `skills/qa-plan-orchestrator/references/surface-coordinates.md`, `interrogation-taxonomy.md`, `knowledge/domain/capability-matrix-*.md`, and `.codex/agents/qa-dep-classifier.toml`.
