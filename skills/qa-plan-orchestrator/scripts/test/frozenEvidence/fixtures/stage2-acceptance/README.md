# Stage 2 frozen acceptance fixture

This fixture-only archive drives the real production `runPhaseCli` boundary for
the literal fourteen-ID QPO sequence. It binds 12 hash-verified source files,
stages 19 ordinary cached agent-output artifacts, and lets the production phase
consumers create and validate the spine, ledger, drafts, reviews, final plan,
execution contract, request-fulfillment state, and Phase 7 knowledge hook.

The cached files replace only agent responses. They do not implement phase
transitions. The test fails if `fetch` or `process.exit` is called, if a
`SPAWN_MANIFEST`/`.orch-*` receipt appears, or if the 14 production stage-close
records are not in exact order. A seeded current wiki article and durable
compile stamp under `knowledge/raw/qa-plan-orchestrator/BCVE-6124/` exercise
the real `article_already_current` no-dispatch branch. The run-staged
`.staging/wiki/` directory holds collected raw evidence only; it intentionally
does not contain a compile stamp.

`/fixture-root` is a normalized archive marker. The executable test copies this
directory to a temporary absolute root and rewrites only the manifest's own
location before binding. The committed task/run/trace snapshots remain a
coherent review archive: 12 materialized sources, 14 stage opens and closes,
59 historically passing postvalidators across Phases 4a–6, zero unsatisfied
request requirements, and one terminal skipped wiki-injection step. Replaying
that archive under the current contracts records 68 passing validators because
Phase 5a adds seven foundational-readiness checks, risk ownership is split into
reviewer/refactor checks, and Phase 5b cross-reconciles audit failures to its
delta. The two files under
`evidence/` are generated before/after diffs of the isolated knowledge clone;
they are outputs of the run, not frozen manifest inputs. The Phase 7 snapshot
starts after deterministic wiki seeding, isolating the three finalization files
collected by the real production hook.

The GitHub family also materializes `context/github_raw_diff_BCVE-6124/index.md`
and `PR-10.patch`. The index maps the sole eligible catalog row to complete
patch bytes whose SHA-256 equals the catalog's `diff.sha256`; excluded PR-11 and
PR-12 have no patch files.
