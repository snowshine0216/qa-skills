---
name: customer-defect-triage
disable-model-invocation: true
description: Fetch, validate, track, and reconcile customer defects from Jira with sanitization and evidence-backed lifecycle gates.
version: 0.1.0
command: bash skills/customer-defect-triage/scripts/run.sh
---

# Customer Defect Triage

Use the deterministic command entrypoint from the repository root:

```bash
bash skills/customer-defect-triage/scripts/run.sh --help
```

## Safety boundary

- Load Jira credentials through `lib/env.mjs`; never accept tokens as positional arguments.
- Sanitize descriptions and comments before persistence or downstream processing.
- Treat Jira assignee as the primary owner. A proposed owner stays shadow-only until a human-adjudicated pass-ratio evaluation succeeds; it never mutates the assignee.
- Paginate comments and changelog completely and discover closures; open-only queries lose closure transitions.
- Require the preceding stage's green gate before entering a later stage.
- Keep automated observations distinct from human evidence, in chronological order. A newer automated comment (Gamma AI or another integration) does not override contradictory human evidence.

## Gate check

After the separately reviewed successor transition is sealed, validate the canonical Stage 1→2 entry before continuing Stage 2:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2
```

The command fails closed when the relocated Stage 1 evidence, historical seal chain, successor transition, protected code, or Stage 2 contract is absent or drifted. Before the successor is sealed, follow the read-only relocation validation in `docs/superpowers/plans/2026-08-12-customer-defect-triage-output-relocation.md`; do not invoke the retired legacy Stage 1 adapter or recreate its former filesystem root.

## Current implementation scope

Stage 1 establishes source-faithful Jira ingestion, sanitization, and reconciliation. Later lifecycle, ownership, notification, server, scheduling, and follow-up behaviors remain governed by the roadmap in `docs/design/customer-defect-triage/README.md`. Live ingest and refresh use the six-project overlay including `BCSA`; the sealed Stage 1 source contract remains the five keys.

## Stage 2 recovery layout

Active Stage 2 recovery evidence is structured beneath `output/customer-defect-triage/gates/stage-2/attempts/v7/`; the v7 amendment is `trust-amendments/v7/`. The v7 capsule binds `attempts/v7/gate-result.json`. Do not overwrite the root `stage-2/gate-result.json`: it is immutable superseded v5 history. See `docs/design/customer-defect-triage/structured-layout.md` for the complete durable layout and lock rules.
