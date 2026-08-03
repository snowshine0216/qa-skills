---
name: customer-defect-triage
description: Fetch, validate, track, and reconcile customer defects from Jira with sanitization and evidence-backed lifecycle gates. Use when Codex needs to ingest customer-defect issues, verify Jira source fidelity, inspect stage readiness, or operate the customer-defect triage workflow.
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
- Treat Jira assignee as the primary owner.
- Require the preceding stage's green gate before entering a later stage.
- Keep automated observations distinct from human evidence.

## Gate check

Validate a completed stage before starting its dependent stage:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1
```

The command fails closed when the gate is absent, non-green, incomplete, or lacks human approval.

## Current implementation scope

Stage 1 establishes source-faithful Jira ingestion, sanitization, and reconciliation. Later lifecycle, ownership, notification, server, scheduling, and follow-up behaviors remain governed by the roadmap in `docs/design/customer-defect-triage/README.md`.
