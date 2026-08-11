# Output path dossier

## Storage result

| Artifact class | Location | State |
|---|---|---|
| Mutable preparation, relay, provider response, receipts, events, and future trial output | `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/` | Gitignored primary-checkout storage |
| Immutable reviewable evidence | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/` | Git tracked |
| Portable lock and digest ledger | campaign directory beside this review package | Git tracked |

Production output resolution derives the primary checkout from Git worktree and
common-directory metadata. A linked/Codex worktree invocation cannot redirect
production output beneath `.codex/worktrees`, and an external
`PLAN_QUALITY_OUTPUT_ROOT` override fails before a write. The production runtime
revalidates canonical containment at initialization to close a symlink-swap
window.

The repository `AGENTS.md` now states the durable artifact rule: mutable output
belongs below the primary checkout's gitignored `output/`; immutable evidence
belongs in an intentional tracked project path; temporary tool output belongs
only in a repository-defined output directory.

## Captured checks

- The tracked lock and ledger contain repository-relative coordinates only.
- A scan of the lock, ledger, and all frozen bytes found no `/Users/xuyin` or
  `.codex/worktrees` coordinate.
- The primary mutable root contains all case preparation and capture state.
- The managed worktree contains no runtime `output/plan-quality/...` tree.
- The primary campaign root has no `trials/` directory.
