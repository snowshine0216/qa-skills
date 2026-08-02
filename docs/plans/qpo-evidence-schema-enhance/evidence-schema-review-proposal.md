# Evidence-schema review proposal

## What `evidence_schema` means in this run

`evidence_schema` is the checklist of evidence a non-browser operator must submit before a `manual_required` campaign can be closed. It is not the evidence itself, and it is not currently a machine-enforced JSON Schema: execution contract schema v2 stores it as a non-empty string beside `campaign_id`, `route`, `owner`, and `reason`.

This run has 13 manual gates, all owned by `xuyin@microstrategy.com`: eight mobile, three Workstation native editor, one API, and one general manual gate. Every gate has a route-specific evidence checklist.

## Current approved content

- Mobile: client, I-Server, and Web builds; control-presence screenshot; list/details/filter screenshots; operator and timestamp.
- Workstation native editor: Workstation and I-Server builds; comparative Subscription Monitor screenshot; sanitized admin REST payload before/after re-save; operator and timestamp.
- API: server/API builds; HTTP method and endpoint; sanitized request/response; status code; stored `delivery.email.notSendEmail` before/after; History List and mailbox observations; operator and timestamp.
- General manual: environment/build; the scenario-named observable; History List and mailbox observations for suppression checks; operator and timestamp.

## Proposed v3 shape for review

Keep the human-readable summary, but add a typed object so tooling can verify that an evidence package is complete.

### Compatibility and migration model

1. Keep `evidence_instructions` as-is for operator readability.
2. Add a new typed `evidence_schema` object.
3. Add a new `evidence_schema_version` field with value `3`.
4. Accept both forms for a transition window of one migration cycle:
   - string only (legacy)
   - typed object (`evidence_schema`)
5. Require typed object for new routes after rollout and for all existing routes once backfilled in this run.

### Canonical schema (v3)

```json
{
  "evidence_schema_version": "3.0.0",
  "schema_id": "bcin-8194-evidence-v3",
  "route_id": "subscribers.subscription-monitor",
  "scope": "mobile|workstation|api|general",
  "summary": "Route-specific evidence required to close this manual gate.",
  "required_fields": [
    {
      "name": "operator",
      "type": "string",
      "required": true,
      "format": "email",
      "description": "Internal operator email that ran validation."
    },
    {
      "name": "captured_at",
      "type": "string",
      "required": true,
      "format": "date-time",
      "timezone": "UTC"
    },
    {
      "name": "environment",
      "type": "object",
      "required": true,
      "fields": [
        { "name": "name", "type": "string", "required": true },
        { "name": "region", "type": "string", "required": false },
        { "name": "build_id", "type": "string", "required": false }
      ]
    },
    {
      "name": "builds",
      "type": "array",
      "required": true,
      "items": {
        "type": "string",
        "enum": ["client", "i-server", "web", "workstation", "api", "native"]
      }
    },
    {
      "name": "result",
      "type": "string",
      "required": true,
      "enum": ["pass", "fail", "blocked"]
    }
  ],
  "required_artifacts": [
    {
      "id": "scenario_observable",
      "kind": "screenshot|request|response|payload|log",
      "label": "scenario-specific observable",
      "source": "operator_capture|build_artifact|test_tool",
      "artifact_ref_required": true,
      "redaction_profile": "strict",
      "required": true
    }
  ],
  "required_assertions": [
    {
      "name": "history_list_state",
      "expected": "Scenario-specific oracle",
      "evaluator": "manual|automated",
      "required": true
    },
    {
      "name": "mailbox_state",
      "expected": "Scenario-specific oracle",
      "evaluator": "manual|automated",
      "required": true
    }
  ],
  "redaction_rules": [
    {
      "field": "credentials",
      "action": "redact",
      "proof_required": true
    },
    {
      "field": "tokens",
      "action": "redact",
      "proof_required": true
    },
    {
      "field": "email_addresses",
      "action": "anonymize",
      "proof_required": true
    },
    {
      "field": "recipient_identifiers",
      "action": "hash",
      "proof_required": true
    }
  ],
  "compatibility": {
    "accept_legacy_instructions_only": true,
    "accept_typed_schema": true,
    "migration_cutoff": "manual_set_by_orchestrator"
  }
}
```

### JSON-Schema draft for machine enforcement

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://example.com/evidence_schema_v3.json",
  "title": "EvidenceSchemaV3",
  "type": "object",
  "required": ["evidence_schema_version", "schema_id", "route_id", "scope", "summary", "required_fields", "required_artifacts", "required_assertions", "redaction_rules"],
  "properties": {
    "evidence_schema_version": { "type": "string", "pattern": "^3\\.\\d+\\.\\d+$" },
    "schema_id": { "type": "string", "minLength": 1 },
    "route_id": { "type": "string", "minLength": 1 },
    "scope": { "type": "string", "enum": ["mobile", "workstation", "api", "general"] },
    "summary": { "type": "string", "minLength": 20 },
    "required_fields": { "type": "array", "minItems": 3 },
    "required_artifacts": { "type": "array", "minItems": 1 },
    "required_assertions": { "type": "array", "minItems": 1 },
    "redaction_rules": { "type": "array", "minItems": 1 },
    "compatibility": {
      "type": "object",
      "properties": {
        "accept_legacy_instructions_only": { "type": "boolean" },
        "accept_typed_schema": { "type": "boolean" },
        "migration_cutoff": { "type": "string" }
      },
      "required": ["accept_typed_schema"]
    }
  },
  "additionalProperties": false
}
```

### Required output improvements

1. Add route-specific `scope`, `route_id`, and `evidence_schema_version` to every manual route record.
2. Replace the current string-only list with typed `required_fields`, `required_artifacts`, `required_assertions`, and structured redaction metadata.
3. Add `evidence_schema` while keeping `evidence_instructions` unchanged.
4. Emit a machine-readable validation result for each route in run diagnostics.

## Planned rollout for BCIN-8194

- Phase A: Author final schema contract and apply it to all 13 manual gates in this run.
- Phase B: Add schema validator stage in the orchestration pipeline and enforce transition policy.
- Phase C: Run pilot closure checks on one gate per scope; verify no regressions.
- Phase D: Execute full run with typed-only closure policy for manual gates.

## Acceptance criteria (run-level)

- 100% manual gates include `evidence_schema` and keep `evidence_instructions`.
- 100% manual gates pass schema validation before close.
- Zero unredacted credential/token/email fields in evidence artifacts.
- Human-readable instructions remain unchanged in meaning and still usable by operators.

## Detailed verification plan for this proposal

### 1) Schema structural checks (automated)

Run this sequence whenever the proposal changes:

1. Ensure JSON syntax is parseable in all schema snippets:
   - `rg --files /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context | rg '\\.json$'`
2. Validate against the local JSON Schema draft:
   - `jq empty evidence_schema_review_schema_v3.json`
   - `node --input-type=module -e "import Ajv from 'ajv'; import fs from 'fs'; ..."` (placeholder command to be implemented by the schema tooling task)
3. Verify every route with typed schema has required v3 top-level keys:
   - `operator` name, `captured_at`, `environment`, `builds`, `result`, `required_artifacts`, `required_assertions`, `redaction_rules`.

### 2) Content and policy checks (automated + eyeball)

1. Confirm backward compatibility behavior:
   - For at least one `legacy` sample, string-only evidence must validate.
   - For at least one `typed` sample, parser must validate and map `scope`.
2. Confirm redaction policy is explicit per artifact:
   - required redaction profile present on each required artifact.
   - each redaction rule has `field`, `action`, and `proof_required`.
3. Confirm assertion coverage per scope:
   - Mobile: history/mailbox assertions explicitly listed and not inherited only at plan level.
   - API: request/response artifacts explicitly list expected headers/body snapshots and status code.
4. Confirm no silent drift from existing operator language:
   - compare old prose (`evidence_instructions`) with `summary` and labels for semantic equivalence by manual review.

### 3) End-to-end run verification (integration)

1. Add a pilot run with one manual gate from each scope (mobile, workstation, api, general).
2. In validator output, confirm:
   - each route transitions from pending → validated only when all required artifacts and assertions exist.
   - invalid redaction/missing fields create explicit failure reasons.
3. Confirm close action is blocked on failed schema checks and open on successful checks only.
4. Validate operator-facing output:
   - evidence prompt should still show the readable instructions from `evidence_instructions`.
   - typed checks run in the background without breaking manual operator UX.

## Suggested route-specific schema examples

### Mobile scope sample

```json
{
  "schema_id": "bcin-8194-mobile",
  "route_id": "bcin-8194-mobile-01",
  "scope": "mobile",
  "required_artifacts": [
    { "id": "mobile_observable", "kind": "screenshot", "label": "dashboard list/filter/detail", "source": "operator_capture", "artifact_ref_required": true, "redaction_profile": "strict", "required": true }
  ],
  "required_assertions": [
    { "name": "history_list_state", "expected": "Expected suppression and suppression reason are visible and consistent.", "evaluator": "manual", "required": true },
    { "name": "mailbox_state", "expected": "No unintended delivery in mailbox observations for suppression cases.", "evaluator": "manual", "required": true }
  ]
}
```

### Workstation scope sample

```json
{
  "schema_id": "bcin-8194-workstation-01",
  "route_id": "bcin-8194-ws-native-editor",
  "scope": "workstation",
  "required_artifacts": [
    { "id": "subscription_monitor", "kind": "screenshot", "label": "Subscription Monitor diff", "source": "operator_capture", "artifact_ref_required": true, "redaction_profile": "strict", "required": true },
    { "id": "payload_before", "kind": "payload", "label": "REST payload before save", "source": "manual_capture", "artifact_ref_required": true, "redaction_profile": "strict", "required": true },
    { "id": "payload_after", "kind": "payload", "label": "REST payload after save", "source": "manual_capture", "artifact_ref_required": true, "redaction_profile": "strict", "required": true }
  ],
  "required_assertions": [
    { "name": "history_list_state", "expected": "Monitor diff and payload state are aligned.", "evaluator": "manual", "required": true },
    { "name": "mailbox_state", "expected": "No unintended side effect deliveries in test mailbox.", "evaluator": "manual", "required": true }
  ]
}
```

### API scope sample

```json
{
  "schema_id": "bcin-8194-api-01",
  "route_id": "bcin-8194-api-route",
  "scope": "api",
  "required_artifacts": [
    { "id": "request_capture", "kind": "request", "label": "HTTP request with endpoint and method", "source": "api_trace", "artifact_ref_required": true, "redaction_profile": "strict", "required": true },
    { "id": "response_capture", "kind": "response", "label": "HTTP response payload and status", "source": "api_trace", "artifact_ref_required": true, "redaction_profile": "strict", "required": true }
  ],
  "required_assertions": [
    { "name": "history_list_state", "expected": "History List reflects scenario and status changes.", "evaluator": "manual", "required": true },
    { "name": "mailbox_state", "expected": "Delivery suppression observed for expected test addresses.", "evaluator": "manual", "required": true }
  ]
}
```

### General manual scope sample

```json
{
  "schema_id": "bcin-8194-general-01",
  "route_id": "bcin-8194-general-observable",
  "scope": "general",
  "required_artifacts": [
    { "id": "scenario_observable", "kind": "screenshot", "label": "Named scenario observable", "source": "operator_capture", "artifact_ref_required": true, "redaction_profile": "strict", "required": true }
  ],
  "required_assertions": [
    { "name": "history_list_state", "expected": "Scenario-level expected state", "evaluator": "manual", "required": true },
    { "name": "mailbox_state", "expected": "Scenario-level suppression outcome", "evaluator": "manual", "required": true }
  ]
}
```

### Recommended compatibility path (restate)

Retain existing string-based `evidence_instructions` for operator readability. Add `evidence_schema` as typed machine contract and accept both formats during one transition phase. After this run, switch orchestrator close gates from "legacy or typed accepted" to "typed required."
