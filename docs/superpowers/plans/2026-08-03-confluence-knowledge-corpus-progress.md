# Confluence knowledge corpus implementation progress

This ledger is the durable stage-by-stage index for the
[implementation plan](2026-08-03-confluence-knowledge-corpus.md). Every stage
records its branch, PR, merge state, automated gate, eyeball evidence, and
tracked evidence report before the next stage begins.

| Stage | State | Branch | PR / merge | Evidence |
|---|---|---|---|---|
| 0 — Config, taxonomy, canonical root | merged | `codex/confluence-knowledge-corpus-s0` | [#612](https://github.com/xuyin_mstr/qa-skills/pull/612), merge `1f1ae8f9` | [Stage 0](evidence/confluence-knowledge-corpus/stage-0.md) |
| 1 — Source mirror | merged | `codex/confluence-knowledge-corpus-s1` | [#614](https://github.com/xuyin_mstr/qa-skills/pull/614), merge `c5c610a9` | [Stage 1](evidence/confluence-knowledge-corpus/stage-1.md) |
| 2 — XMind and attachments | merged | `codex/confluence-knowledge-corpus-s2` | [#615](https://github.com/xuyin_mstr/qa-skills/pull/615), merge `b3378e9b` | [Stage 2](evidence/confluence-knowledge-corpus/stage-2.md) |
| 3 — Classification and domain fusion | merged | `codex/confluence-knowledge-corpus-s3` | [#617](https://github.com/xuyin_mstr/qa-skills/pull/617), merge `ef6ce166` | [Stage 3](evidence/confluence-knowledge-corpus/stage-3.md) |
| 4 — Cross-functional promotion | merged | `codex/confluence-knowledge-corpus-s4` | [#618](https://github.com/xuyin_mstr/qa-skills/pull/618), merge `e4143bca` | [Stage 4](evidence/confluence-knowledge-corpus/stage-4.md) |
| 5 — Golden normalization | merged | `codex/confluence-knowledge-corpus-s5` | [#619](https://github.com/xuyin_mstr/qa-skills/pull/619), merge `e7189751` | [Stage 5](evidence/confluence-knowledge-corpus/stage-5.md) |
| 6 — Retrieval and backtest evaluation | in progress | `codex/confluence-knowledge-corpus-s6` | Pending PR | Pending |
| 7 — Knowledge inventory dashboard | pending | `codex/confluence-knowledge-corpus-s7` | — | Pending |
| 8 — Release sync, documentation, verification | pending | `codex/confluence-knowledge-corpus-s8` | — | Pending |

## Delivery policy

The operator explicitly requested one verified PR per stage, each targeting and
merging into the repository default branch (`main`), with no pause between
stages. The next stage always starts from freshly fetched `origin/main`.

Production knowledge remains approval-gated regardless of code-delivery policy.
