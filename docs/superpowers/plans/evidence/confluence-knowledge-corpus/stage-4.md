# Stage 4 evidence — cross-functional ownership bridge

## Milestone

Adjudicated plan-comparison gaps can become cross-functional staging proposals
only through `qa-plan-gap-miner`. Reusable behavior is separated from
feature-specific evidence, source and golden lineage remain explicit, and
Phase 4.5 sees an article only after a distinct digest-bound approval.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s4`
- PR: [#618](https://github.com/xuyin_mstr/qa-skills/pull/618)
- Target: `main`
- Version: `0.16.0.0`
- Final merge: `e4143bca48b82de7efc70709f91493dbb6ec5cf7` on 2026-08-03

## TDD and ownership evidence

The red contract run first failed because comparison promotion and
generalizability modules did not exist, Phase 4.5 admitted draft and
same-feature articles, and strategy-knowledge returned only a generic
unsupported-type error. A separate red CLI test then failed on the unknown
`--from-plan-comparison` verb, and an owner-publication test failed until the
gap-miner publisher existed. The green implementation addresses those exact
failures.

The skill-authoring guidance normally adds with/without-skill subagent pressure
runs. This session explicitly disallowed subagents, so the executable CLI,
frontmatter, forbidden-coupling, and end-to-end fixture tests are the recorded
contract evaluation instead; no unverified prose-only behavior was added.

The approved fixture stages one reusable asynchronous loading/empty-state
pattern and rejects one row containing a captured object ID and environment
host. The staging proposal is owned by `qa-plan-gap-miner`, carries two source
artifacts, an availability time, a stable semantic digest, a stable proposal
digest, substitution schema, structured facets, and a projection-valid article.

## Automated evidence

| Gate | Result |
|---|---|
| Gap-miner full suite | 33 files passed; 176 tests passed |
| Phase 4.5/XF integration | 33 files passed; 217 tests passed |
| Strategy XF ownership/projection | 4 files passed; 49 tests passed |
| Plan comparison promotion CLI | One proposal staged; one feature-specific row rejected; exit 0 |
| Approval and publisher | Stale/anonymous/wrong-owner events reject; valid reviewed article projects and publishes once; replay is idempotent |
| Phase 4.5 leak filters | Draft, future, and same-feature-lineage fixtures are excluded; approved as-of article remains |
| Full repository gate | 1,444 Vitest files passed; 17,157 tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

## Eyeball evidence

- `output/verification/confluence-corpus/s4/generalizability-review.md` shows
  the accepted reusable behavior beside the source-specific rejection reasons.
- `output/verification/confluence-corpus/s4/lineage.json` preserves
  source/golden artifacts → proposal → approval event → reviewed XF article.
- `output/verification/confluence-corpus/s4/projected-reservoir.json` is the
  exact approved article projection consumed by the Phase 4.5 auditor.
- `output/verification/confluence-corpus/s4/approved-article.md` exposes the
  final reviewed frontmatter without writing it into production knowledge.

## Coverage map

- XF ownership: strategy direct-write rejection, gap-miner publisher, replay,
  and conflict protection.
- Generalization quality: one reusable and one source-specific labeled row,
  reusable-risk and forbidden-detail checks, required substitution schema.
- Projection compatibility: canonical category, applicability, placeholders,
  scenario template, invariants, facets, and projection unit/integration tests.
- Leak prevention: production status, as-of availability, and same-feature
  lineage filtering before Phase 4.5 projection.

## Eyeball conclusion

The staged proposal is reviewable without being runtime-visible. A separate
reviewer event for the exact digest produces a valid reviewed article through
the owning skill, while strategy-knowledge cannot bypass ownership. Stage 4
has no open milestone item after the final repository gate is recorded above.

The first repository gate exposed fixture status drift, an unbounded subprocess
test, and resolver size-ratchet regressions. Reviewed fixture status, a measured
60-second child bound with a 65-second test budget, and a small governance
module resolved them. The post-fix combined four-gate result is recorded above.
