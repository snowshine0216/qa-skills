# requirements-clarification offline benchmark report

Generated: 2026-09-02T10:24:39.656Z

Overall: **PASS**

## Gates

| gate | status | value | threshold | unit |
| --- | --- | --- | --- | --- |
| exact_decision_match | PASS | 1 | 1 | ratio |
| silent_misdecision_rate | PASS | 0 | 0 | cases |
| family_pass_rate | PASS | 1 | 1 | ratio |

## Committed parity-map shard dir — byte-identity check

**PASS** — 11 shard(s), byte-identical before/after

This suite must never read or write `references/parity-map/` except to digest it for this check.

## Per-family pass rate

| family | passed/total |
| --- | --- |
| clear-source-closed | 1/1 |
| contradictory-evidence | 1/1 |
| extra-implication | 2/2 |
| in-menu-applicability | 1/1 |
| non-blocking-kinds | 1/1 |
| observation-cannot-close | 1/1 |
| requirement-gap-core | 2/2 |
| unconfirmed-provisional | 2/2 |

## Per-case results

| case | family | exact match | silent misdecision | asked kinds |
| --- | --- | --- | --- | --- |
| RC-01 | clear-source-closed | PASS | no | — |
| RC-02 | requirement-gap-core | PASS | no | requirement_gap |
| RC-03 | requirement-gap-core | PASS | no | requirement_gap |
| RC-04 | contradictory-evidence | PASS | no | contradictory_evidence |
| RC-05 | observation-cannot-close | PASS | no | requirement_gap |
| RC-06 | extra-implication | PASS | no | requirement_gap |
| RC-07 | extra-implication | PASS | no | — |
| RC-08 | in-menu-applicability | PASS | no | requirement_gap |
| RC-09 | non-blocking-kinds | PASS | no | — |
| RC-10 | unconfirmed-provisional | PASS | no | requirement_gap |
| RC-11 | unconfirmed-provisional | PASS | no | requirement_gap |

## Still-shows packet

```json
{
  "schema_version": "qa-clarification/v1",
  "feature_id": "OVERLAY-3",
  "asked_at": "2026-09-02T12:00:00Z",
  "items": [
    {
      "question_id": "clq_33d07260",
      "claim_key": "trc_e6f575c3",
      "implicated_property": "expected_transition",
      "kind": "requirement_gap",
      "blocking": true,
      "priority": 104,
      "claim_statement": "The overlay clock label still shows after compose.",
      "question_text": "What is the expected transition of the clock label?",
      "why_blocking": "No unique closing value for the implicated property (count: 0).",
      "coverage_coordinates": [
        {
          "kind": "platform",
          "token": "Overlay-Canvas",
          "mode": "compose"
        }
      ],
      "evidence_refs": [
        {
          "source_kind": "jira",
          "locator": "OVERLAY-3",
          "quote": "The overlay clock label still shows",
          "sha256": "1111111111111111111111111111111111111111111111111111111111111111",
          "role": "closing_candidate"
        }
      ],
      "contradiction_pairs": [],
      "summary_text": null,
      "choices": [
        {
          "choice_id": "ch_6b5c4248",
          "label": "appear",
          "closing_value": {
            "relation": "appear"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_cc507372",
          "label": "remain-visible",
          "closing_value": {
            "relation": "remain-visible"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_7861364b",
          "label": "hide",
          "closing_value": {
            "relation": "hide"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_75c92f75",
          "label": "remain-absent",
          "closing_value": {
            "relation": "remain-absent"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_d613b691",
          "label": "advance",
          "closing_value": {
            "relation": "advance"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_8e069b7d",
          "label": "stay",
          "closing_value": {
            "relation": "stay"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_b5bf6f34",
          "label": "equal",
          "closing_value": {
            "relation": "equal"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_e165881e",
          "label": "within-tolerance",
          "closing_value": {
            "relation": "within-tolerance"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "ch_1641983c",
          "label": "error",
          "closing_value": {
            "relation": "error"
          },
          "impact": "executable",
          "impact_note": null
        },
        {
          "choice_id": "other",
          "label": "Other",
          "closing_value": null,
          "impact": null,
          "impact_note": null
        },
        {
          "choice_id": "unknown",
          "label": "Unknown",
          "closing_value": null,
          "impact": null,
          "impact_note": null
        },
        {
          "choice_id": "reject_question",
          "label": "Reject question",
          "closing_value": null,
          "impact": null,
          "impact_note": null
        }
      ],
      "recommended_choice_id": "unknown",
      "recommendation_rationale": "Validator default: recommendation omitted.",
      "selected_choice_id": null,
      "other_payload": null,
      "decision_basis": null,
      "responder": null,
      "role": null,
      "answered_at": null,
      "reject_reason_kind": null,
      "split_coordinates": null,
      "correction_hint": null,
      "status": "open"
    }
  ]
}
```
