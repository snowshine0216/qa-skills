# E2 — Fail-closed dossier

| Negative | Rejected | Publication blocked | Observed error |
| --- | --- | --- | --- |
| truncated-jira | true | true | CAMPAIGN_CAPTURE: Jira catalog must have a complete terminal page ledger and be non-truncated |
| incomplete-github | true | true | CAMPAIGN_CAPTURE: GitHub requires exactly one terminal search row per eligible Jira key |
| missing-design-views | true | true | CAMPAIGN_CAPTURE: Figma views do not match the authoritative contract |
| research-failure | true | true | CAMPAIGN_CAPTURE: research terminal query and selection ledgers are required |
| forged-dependency | true | true | CAMPAIGN_CAPTURE: preceding parent receipt is invalid |
| relay-tamper | true | true | CAMPAIGN_CAPTURE: relay manifest must contain exactly one matching request |
| coherent-relay-rewrite | true | true | CAMPAIGN_CAPTURE: relay request contract differs from persisted preparation metadata |
| pin-tamper | true | true | CAMPAIGN_CAPTURE: relay request does not match persisted QPO commit pin |
| existing-output | true | true | EEXIST: file already exists, link '<path>' -> '<path>' |

Real input-lock worker completed: true. Knowledge tamper: {"run_rejected":true,"fresh_attempt_materialization_rejected":true,"lane_validated_before_tamper":true,"publication_blocked":true,"exact_snapshot_rejected":true}.
