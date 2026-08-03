# Stage 7 evidence — knowledge and evaluation dashboard

## Milestone

The approved first-draft dashboard is implemented as a real localhost
operations surface over the configured `26.08` source, committed artifact
indexes, Stage 6 offline evaluations, retrieval traces, durable sync runs, and
append-only review feedback. No sample inventory or browser-supplied root page
ID remains in the runtime path.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s7`
- PR: [#622](https://github.com/xuyin_mstr/qa-skills/pull/622)
- Target: `main`
- Version: `0.16.4.0`
- Final merge: `62d0576c6be751d895f6145d019b56004d363c48`

## Inventory and interaction evidence

- Source/API/UI parity: 17 discovered, 17 accounted, 17 indexed, 17
  dispositioned release pages.
- Indexed artifacts: 132/132 source page, attachment, staging proposal, and
  live article artifacts are selectable and previewable by stable ID.
- Source attachments: 41 total, including 30 converted XMind artifacts and no
  unresolved release blocker.
- Evaluation: every one of the latest 33 cases and all JSON, Markdown, HTML,
  and digest outputs are reachable; the retrieval lab replays the exact CLI
  digest `aacc8a1260e76ac1536f6b136d2595eaf62aac02f8401e954ff0769cf2f68aa1`.
- Sync: one configured source/release starts once, uses one durable run ID for
  the underlying queue, emits discovery/page/attachment/XMind/index stages,
  reconnects after browser reload, and exposes interrupted resume or partial
  retry without accepting a root page or arbitrary command.
- Review: approval and feedback require the selected full SHA-256 digest,
  serialize into one previous-hash chain, become stale on digest change, and
  cannot publish because no publish/edit API exists.

## TDD and review evidence

The initial red run failed on every absent dashboard module. Subsequent red
tests caught incomplete terminal sync history, missing CLI routing, non-SHA
feedback, concurrent feedback-chain forks, tampered event logs, absent
evaluation-output preview, missing CSP, permissive retrieval input, and absent
real-sync stage events. Each regression was implemented and rerun green.

The mandatory pre-merge review could not dispatch a review subagent under the
session's no-subagent policy, so an explicit direct adversarial review was
performed. It found and fixed four material issues: dashboard versus backend
run-ID drift, missing live production stage hooks, feedback append races/hash
tampering, and raw evaluation paths without a confined preview endpoint.

## Automated evidence

| Gate | Result |
|---|---|
| Dashboard/API/sync/feedback tests | 5 files, 49 tests passed in the combined focused run |
| Complete strategy-knowledge suite | 80 files, 485 tests passed |
| Browser flows | 4/4 passed: review, sync/reconnect, 132 artifact previews plus eval/retrieval, responsive layout |
| Index parity | `output/verification/confluence-corpus/s7/index-parity.json`: 17/17 page and 132/132 artifact equality; valid |
| Accessibility | `output/verification/confluence-corpus/s7/a11y.json`: six required views, zero serious/critical findings, zero narrow overflow |
| Full repository | 1,469 Vitest files passed plus one skipped; 17,406 tests passed plus 12 skipped; 12 isolation suites, 138 Bats, and 13 cleanup checks passed |
| Whitespace | `git diff --check` exit 0 |

## Eyeball evidence

- `output/verification/confluence-corpus/s7/dashboard-overview-1440.png`
  shows release parity, artifact composition, feedback state, and the latest
  evaluation gate.
- `output/verification/confluence-corpus/s7/dashboard-release-26.08-1440.png`
  shows all release rows and document-inclusive facets.
- `output/verification/confluence-corpus/s7/dashboard-artifact-detail-1440.png`
  shows selected page and artifact lineage.
- `output/verification/confluence-corpus/s7/dashboard-artifact-review-1440.png`
  shows exact content/digest beside approval and feedback controls plus the
  explicit non-publishing notice.
- `output/verification/confluence-corpus/s7/dashboard-sync-progress-1440.png`
  shows the durable run and bounded worker/progress state.
- `output/verification/confluence-corpus/s7/dashboard-retrieval-feedback.png`
  shows pinned replay output and matching result digest.
- `output/verification/confluence-corpus/s7/dashboard-narrow-768.png` shows the
  detail-before-table layout with no document-level horizontal overflow.

## Coverage map

- Complete release visibility: manifest/API/UI parity, all 17 rows, page facets,
  XMind and knowledge/golden dispositions.
- Safe sync control: strict configured identity, persistent registry, duplicate
  guard, monotonic stages, reconnect, resume, and retry.
- Complete artifact visibility: index equality, 132 browser previews, confined
  file reads, escaped content, digests, and provenance.
- Complete evaluation visibility: all runs, cases, metrics, ranking traces, and
  four output formats.
- Retrieval diagnosis: offline replay and exact CLI digest.
- Review governance: schema, full digest, append lock, hash-chain verification,
  stale state, CSP/strict origins, and no direct publication.
- UX quality: six-view accessibility check, focus/labels, desktop/narrow
  screenshots, and the operator-approved interaction complement.

## Exit decision

**PASS.** The Stage 7 milestone and exit gate are satisfied with zero unresolved
P0/P1 issue. Release-gate blockers remain distinct from queue completion, every
indexed artifact and latest evaluation output is reachable, and the visual
evidence is preserved for Stage 8's consolidated report.
