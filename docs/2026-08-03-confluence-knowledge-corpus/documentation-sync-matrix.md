# Knowledge corpus documentation sync matrix

| Contract | Source of truth | Owning documentation | Drift check |
|---|---|---|---|
| Config-owned source/root/release | `config/confluence-sources.json` | `strategy-knowledge/SKILL.md`, sync operations | documentation checker + source-config tests |
| `sync-confluence` options and no root override | `cmd-sync-confluence.mjs` | skill command help, sync operations | run-sh/Bats contracts |
| Resume/retry and worker bounds | confluence sync queue/worker modules | sync operations | sync integration tests |
| XMind doctor/repair/waiver | XMind command handlers and ingest schema | sync operations | XMind recovery tests |
| `evaluate-corpus --offline` | `cmd-evaluate-corpus.mjs`, benchmark runner | strategy skill, benchmark README | run-sh test + offline suite |
| Phase 0 eligibility and `P0-document-object` | orchestrator wiki retrieval + benchmark cases | orchestrator skill, release inventory | Phase 0 suite |
| Phase 4.5 projection/leak policy | orchestrator XF retrieval + gap-miner publisher | both owning skills, review runbook | Phase 4.5 suite/mutations |
| Golden admission/baseline | benchmark admission and baseline modules | baseline governance | admission/baseline tests |
| Dashboard views, sync, preview, feedback | dashboard server/view models | strategy skill | API/browser/parity/a11y tests |
| Pending feedback versus publication | feedback schema/CLI | review and promotion runbook | feedback-chain tests |
| Release inventory schema | corpus builder/release inventory | release 26.08 inventory | `verify-release-inventory.mjs` |
| Prior immutable snapshot | `verify-snapshot.mjs` | sync operations, baseline governance | rollback evidence |
| Written report | verification report module/writer | this matrix and final report | generate then `--check` |

The automated checker verifies the named command/ownership tokens and resolves
all local Markdown links in its governed document set. Command help remains the
operator-facing option source; this matrix records ownership rather than
duplicating every schema field.
