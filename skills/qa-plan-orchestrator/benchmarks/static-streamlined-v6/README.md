# Static Streamlined v6 benchmark evidence policy

Mutable run artifacts for this benchmark live only under the primary checkout's
`output/qa-plan-orchestrator-static-streamlined-v6/`. Linked worktrees and
managed clones must not treat their own `output/` trees as a source of record.

Versioned, clone-verifiable campaigns are tracked below
`campaigns/<campaign-id>/`. A campaign may promote only its declared,
sanitized immutable inputs. For `presentation-statistics-v1`, the complete
allowlist is exactly these two files from
`BCIN-8194/runs/s4-repeat-r3-3/`:

- `semantic_comparison.json`
- `semantic_comparison_receipt.json`

Promotion requires a credential-material sanitization review, SHA-256
verification of the candidate bytes, an explicit projection contract, and
human review of the campaign manifest and provenance before the files are
committed. Consumers must verify the tracked bytes against the recorded
digests and receipt before using the projection. No other mutable run artifact
is implicitly allowed by this benchmark policy.

Generated campaign reports are untracked operational outputs. They belong
under the primary checkout's `output/qa-plan-orchestrator-static-streamlined-v6/`
tree and are not frozen inputs or reviewable benchmark corpus data.
