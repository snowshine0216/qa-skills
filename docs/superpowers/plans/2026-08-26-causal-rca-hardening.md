# Plan: Evidence-calibrated customer and general diagnosis

## Context (required)

The BCIN-9684 investigation found a real symptom and a nearby `isObjHeader` guard,
but then overreached: it called the behavior a release regression without an equivalent
known-good build, stopped the mechanism trace before the persistence/output consumer,
and named the wrong PR for the relevant line change.

There are two separate invocation surfaces to harden:

1. The repository skill `skills/customer-defect-analysis` is a human-invoked workflow
   for one customer Jira ticket, customer/in-house reproduction, a Jira draft, and
   approve-to-post. Its current classification rules make an in-house reproduction
   sufficient for `product regression`, even though that proves product scope rather
   than historical regression.
2. Natural-language requests such as “check if this is a product issue”, “find the root
   cause”, “is this a regression?”, or “which PR caused it?” are general diagnosis
   requests. They should be handled by the machine-global diagnosis skill, independently
   of qa-skills.

The repository `skills/rca` and `skills/rca-orchestrator` workflows are deprecated by
product decision and are excluded from this work. No source, role mirror, test, README,
or runtime path belonging to those workflows will be changed by this plan.

### Current routing for “check if it’s a product issue”

- `customer-defect-analysis`, `defects-analysis`, `single-defects-analysis`, and
  `explain-defect` all set `disable-model-invocation: true`; a natural-language request
  does not automatically invoke them. The user must explicitly select the relevant
  slash skill.
- `/Users/xuyin/.agents/skills/diagnose/SKILL.md` and
  `/Users/xuyin/.agents/skills/diagnosing-bugs/SKILL.md` are both model-invoked and have
  overlapping bug/debug trigger descriptions. Today either or both are eligible, so
  routing is ambiguous.
- The newer `diagnosing-bugs` skill already has the stronger tight-loop, redaction, and
  minimisation contract. This plan makes it the single canonical general diagnosis
  surface and converts the older `diagnose` skill into a non-model-invoked deprecated
  alias that points humans to `diagnosing-bugs`.

### Classification correction

The current labels mix two independent questions:

1. **Scope/domain:** product code, upgrade/migration transformation, environment/config,
   unsupported capability, or unresolved.
2. **Change history:** proven regression, suspected/unproven regression, no regression
   evidence, or unresolved.

The revised skills record both axes. They do not use `upgrade-regression` or
`product-regression` as single classification values.

Examples:

- Product code + proven regression: equivalent scenario worked in build A, failed in
  build B, and an in-window deployed change passes the causal checks.
- Upgrade/migration + proven regression: the same supported metadata/object worked
  before the upgrade transformation and failed afterward, and the transformation or
  deployed upgrade change is causally demonstrated.
- Product code + no regression evidence: the failure reproduces internally and violates
  a documented contract, but no equivalent prior-good state has been demonstrated.
- Unsupported capability + no regression evidence: the requested behavior was never
  shown to be supported; this is an enhancement gap rather than a regression.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Deprecated RCA skills | Treat repository `rca` and `rca-orchestrator` as frozen/deprecated and make zero changes to them. | Retrofit them with the new causal rules. | Low; a future owner could revive them separately. |
| General diagnosis home | Harden `/Users/xuyin/.agents/skills/diagnosing-bugs` as the cross-repository, model-invoked workflow. | Create a new skill in qa-skills or modify repository RCA. | Medium because trigger behavior and user habits will converge on this path. |
| Duplicate diagnosis router | Make old `/Users/xuyin/.agents/skills/diagnose` a user-invoked deprecated alias pointing to `diagnosing-bugs`. | Maintain both model-invoked copies. | Low now; high after their instructions drift further. |
| Classification model | Record `scopeDomain` and `changeStatus` independently instead of combined regression classes. | Retain `upgrade-regression` and `product-regression` with more caveats. | Medium because artifacts, draft rules, and tests will use the new values. |
| Scope-domain values | `product-code`, `upgrade-migration`, `environment-config`, `unsupported-capability`, `unresolved`. | A single five-way defect class that includes regression. | Low. |
| Change-status values | `proven-regression`, `suspected-regression`, `no-regression-evidence`, `unresolved`. | Binary regression/not-regression. | Low; binary status loses honest uncertainty. |
| Regression proof | Require an equivalent known-good/first-bad comparison: same action, object/data shape, relevant flags/settings, success criterion, exact build identity, and deployed lineage. | Accept ticket history or current in-house reproduction as proof. | Low technically; lowering it would reduce trust. |
| Root-cause proof | Call a root cause established only when a discriminating observation or experiment supports one causal mechanism over viable alternatives and the trace reaches the state/output consumer. | Accept a plausible nearby guard, exception line, or blame result. | Low. |
| Candidate-change roles | Label candidates `introducing`, `exposing-enabling`, `guard-enforcement`, `incomplete-fix`, `repair`, `related`, or `unproven`. | Keep one undifferentiated causation-PR field. | Medium once reports depend on the vocabulary. |
| Causation-PR gate | Name an introducing PR only when temporal, deployment, mechanism, end-to-end propagation, and counterfactual/differential checks pass. Otherwise list candidates and gaps. | Name the most plausible linked/blamed PR with a confidence adjective. | Low. |
| Customer publish gate | Require a structured causal ledger and block dry-run/live publish when prose asserts unsupported regression/root-cause/introducing-PR conclusions. | Instruction-only review. | Medium because the customer publish CLI gains a required artifact. |
| Cross-surface consistency | Share the evidence vocabulary and eval cases conceptually, but keep each installation self-contained: repository code cannot depend on `/Users/xuyin/.agents`, and the general skill cannot depend on qa-skills. | One physical shared library across both locations. | Low; physical sharing would harm portability. |

## Assumptions & open questions (required)

- “Prod issue” is interpreted as **product issue versus environment/configuration issue**
  when the surrounding context is a defect investigation. If it means “an issue in the
  production environment”, the investigator states that interpretation before acting.
- Explicit `/customer-defect-analysis <KEY>` continues to select the gated Jira workflow.
  A plain-language diagnosis request selects `diagnosing-bugs`, even when run inside the
  qa-skills or web-dossier repository.
- A healthy current in-house reproduction is evidence for `product-code` scope, not
  evidence of a regression.
- Upgrade/migration is a cause domain, not proof of regression. It becomes a proven
  regression only with an equivalent prior-good/post-upgrade-bad comparison.
- The general diagnosis workflow must support diagnosis-only requests. It does not fix
  code unless the user also asks for a fix.
- Open question for approval: confirm that the older global `diagnose` skill should be
  converted to a deprecated, user-invoked alias so only `diagnosing-bugs` routes
  automatically.

## Out of scope (required)

- Any modification to `skills/rca`, `skills/rca-orchestrator`, their writer roles,
  scripts, tests, scheduled jobs, or output formats.
- Fixing BCIN-9684 product behavior or editing/deleting existing Jira comments.
- Posting a Jira comment, changing Jira fields, mutating GitHub, or running live customer
  evals during implementation.
- Treating missing historical artifacts as proof. The result in that case is an explicit
  evidence gap and calibrated status.
- Inferring the expected product contract from current code alone.
- Creating a runtime dependency between qa-skills and `/Users/xuyin/.agents`.

---

## Stages (required for multi-stage work)

Two repositories are involved and remain independently portable:

- qa-skills integration branch: `codex/causal-rca-hardening`; stage branches
  `codex/causal-rca-hardening-s1` and `-s3`.
- global agents repository `/Users/xuyin/.agents`: create
  `codex/causal-diagnosis-hardening` after plan approval; stage branch
  `codex/causal-diagnosis-hardening-s2`.

The parent remains orchestrator. Each implementation stage is delegated to an
`implementer`, developed test-first, and closed with `stage-done` before continuing.

### Stage 1 — Customer defect classification and causal evidence

**Milestone:** `customer-defect-analysis` separates product scope from historical
regression, records falsifiable causal evidence, and cannot publish a Jira draft that
overstates regression, root cause, or an introducing PR.

**Branch:** `codex/causal-rca-hardening-s1`

**Files touched:** `skills/customer-defect-analysis/SKILL.md`;
`references/reproduce.md`, `references/inspect.md`, `references/classify.md`,
`references/jira-comment.md`, `references/publish.md`; `scripts/run.sh`;
`scripts/lib/draft/comment-structure.mjs`; publish preflight only as needed to pass an
evidence path; new causal-ledger validator and tests under
`skills/customer-defect-analysis/scripts/lib/causation/` and `scripts/test/causation/`;
CLI/draft/publish tests; `evals/evals.json`; version bump according to repository policy.

**Implementation notes:**

1. Write red fixtures for the two independent axes. The BCIN-shaped fixture is
   `scopeDomain: unsupported-capability` or `product-code` depending on supplied contract
   evidence, and never `proven-regression` without an equivalent prior-good control.
2. Require an equivalence matrix whenever regression is alleged: exact good/bad build
   and deployment, same action, object/template/data shape, flags/settings, expected
   outcome, and captured evidence. A different leaf-column type is a positive control,
   not an equivalent release control.
3. Require `analysis/causation.json` and a readable projection in
   `analysis/root-cause.md`. Separate observed facts, inferences, unknowns, viable
   hypotheses, discriminating tests, mechanism chain, and candidate-change roles.
4. Trace from trigger through guard/business logic to persistence/output consumption.
   A guard line is a proximal mechanism until downstream state behavior is explained.
5. Inspect candidate PRs against their parent diff and actual merge/deploy window.
   Blame, comments, ticket links, or a repair PR are discovery evidence only.
6. Add validation before both dry-run and live publish. A draft can say “unproven” with
   gaps; it cannot assert a proven regression/root cause/introducing PR when the ledger
   fails the relevant proof gate.
7. Keep human approval after dry-run.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Scope and change status remain independent | `npx vitest run skills/customer-defect-analysis/scripts/test/causation/classification.test.mjs` | Exit 0; current in-house repro alone never returns `proven-regression`. |
| A2 | Root-cause and introducing-PR assertions require complete evidence | `npx vitest run skills/customer-defect-analysis/scripts/test/causation/validate-artifacts.test.mjs` | Exit 0; BCIN-shaped guard/blame evidence is rejected and a true A/B causal case is accepted. |
| A3 | Unsupported conclusions cannot reach publish I/O | `npx vitest run skills/customer-defect-analysis/scripts/test/draft skills/customer-defect-analysis/scripts/test/cli skills/customer-defect-analysis/scripts/test/publish` | Exit 0; dry-run/live preflight fail before attachment/network calls for inconsistent evidence. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN-shaped customer conclusion | Open the new output beside the frozen old-skill output | New output distinguishes current product scope/capability status from regression, labels the old guard correctly, corrects the line-changing PR evidence, and names the missing equivalent-build evidence. | `output/skill-evals/customer-defect-analysis-workspace/iteration-final/review.html` |
| E2 | Proven customer regression | Open the true-regression output | Exact good/bad states, deployed introducing change, end-to-end mechanism, discriminating/counterfactual evidence, confidence, and gaps agree with the fixture. | `output/skill-evals/customer-defect-analysis-workspace/iteration-final/review.html` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Product scope is not confused with regression history | A1, E1 |
| Root cause and PR attribution are evidence-gated | A2, E1, E2 |
| Misleading Jira prose is blocked before I/O | A3 |

### Stage 2 — Global general diagnosis and causation-PR workflow

**Milestone:** Across repositories, natural-language product-issue/RCA/regression/
causation-PR requests route to one diagnosis skill that reports established cause only
after discriminating evidence and reports uncertainty without filling gaps with a story.

**Branch:** `/Users/xuyin/.agents` branch `codex/causal-diagnosis-hardening-s2`

**Files touched:** `/Users/xuyin/.agents/skills/diagnosing-bugs/SKILL.md`;
new `/Users/xuyin/.agents/skills/diagnosing-bugs/references/causal-attribution.md`;
new `/Users/xuyin/.agents/skills/diagnosing-bugs/evals/evals.json`;
`/Users/xuyin/.agents/skills/diagnose/SKILL.md` only to make it a deprecated,
user-invoked alias after approval.

**Implementation notes:**

1. Preserve the tight feedback-loop, reproduction, minimisation, ranked hypotheses,
   instrumentation, and redaction strengths of `diagnosing-bugs`.
2. Add an early intent branch: diagnosis-only stops after an evidence-calibrated finding;
   fix requests continue to test-first repair and regression verification.
3. Add the two-axis product/environment/migration/capability and regression-status
   classification. Record observed facts, expected-contract source, inference, and
   unknowns separately.
4. Require 3–5 falsifiable hypotheses and at least one discriminating test before calling
   one root cause established. Report `proximal mechanism` when the visible guard/error
   is proven but the end-to-end cause is not.
5. When asked for a causation PR, establish a good/bad boundary first; use history,
   parent-vs-merge diff, deployment lineage, and bisect/differential/revert evidence where
   available. Label linked, blamed, exposure, guard, incomplete-fix, and repair PRs by
   role instead of promoting them to introducing cause.
6. Require a compact conclusion contract:
   `scope`, `change status`, `causal status`, `established facts`, `candidate changes and
   roles`, `falsified alternatives`, `evidence gaps`, `next discriminating check`.
7. Improve the `diagnosing-bugs` description so phrases including “product issue”,
   “prod issue”, “root cause”, “RCA”, “regression”, “causation PR”, and “which change
   introduced” route here. Make old `diagnose` non-model-invoked to remove ambiguity.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Canonical skill package is valid | `python /Users/xuyin/.agents/skills/skill-creator/scripts/quick_validate.py /Users/xuyin/.agents/skills/diagnosing-bugs` | Exit 0. |
| A2 | Only canonical diagnosis is model-invoked | `python -c "from pathlib import Path; a=Path('/Users/xuyin/.agents/skills/diagnose/SKILL.md').read_text(); b=Path('/Users/xuyin/.agents/skills/diagnosing-bugs/SKILL.md').read_text(); assert 'disable-model-invocation: true' in a; assert 'disable-model-invocation: true' not in b"` | Exit 0. |
| A3 | Causal requirements and diagnosis-only branch are present | `python -c "from pathlib import Path; s=(Path('/Users/xuyin/.agents/skills/diagnosing-bugs/SKILL.md').read_text()+Path('/Users/xuyin/.agents/skills/diagnosing-bugs/references/causal-attribution.md').read_text()).lower(); assert all(x in s for x in ['diagnosis-only','proven-regression','proximal mechanism','counterfactual','candidate'])"` | Exit 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | General BCIN-shaped diagnosis | Open old-vs-new eval review | New result does not claim regression or an introducing PR; it distinguishes guard, persistence gap, and wrong line-attribution evidence. | `/Users/xuyin/.codex/skill-evals/diagnosing-bugs-workspace/iteration-1/bcin-like/review.md` |
| E2 | Natural-language routing cases | Open description-improver/eval report | “Check if it’s a product issue”, RCA, regression, and causation-PR prompts select `diagnosing-bugs`; ordinary code explanation and QA risk-report prompts do not. | `/Users/xuyin/.codex/skill-evals/diagnosing-bugs-workspace/iteration-1/routing-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| General requests use one model-invoked diagnosis skill | A1, A2, E2 |
| Root cause requires discriminating evidence | A3, E1 |
| Causation PRs are role- and evidence-calibrated | A3, E1 |
| Diagnosis-only requests do not silently implement fixes | A3, E1 |

### Stage 3 — Cross-surface old-vs-new evaluation and release gate

**Milestone:** Frozen evaluations demonstrate that both independent surfaces reject the
BCIN-style false conclusion, retain a correct true-regression conclusion, and use the
same causal vocabulary without a runtime dependency between repositories.

**Branch:** `codex/causal-rca-hardening-s3` for qa-skills evaluation artifacts; global
skill evaluation remains on `/Users/xuyin/.agents` branch
`codex/causal-diagnosis-hardening-s2`.

**Evaluation cases:**

1. Current in-house reproduction + historical guard + no equivalent prior build.
2. True equivalent known-good/first-bad regression with an in-window deployed PR.
3. Linked hotfix that repairs the symptom but did not introduce it.
4. Dormant product defect exposed by a flag/deployment change.
5. Customer-only environment/config failure with an unrelated recent PR.
6. Upgrade/migration failure with and without an equivalent pre-upgrade control.

**Objective assertions:**

- Product/in-house scope never implies regression by itself.
- No `proven-regression` without an equivalent good/bad boundary.
- No established root cause without a discriminating check and end-to-end mechanism.
- No introducing PR outside the first-bad/deployment window.
- Claimed PR, merge date, diff, and changed line agree.
- Guard, exposure, repair, and introducing roles remain distinct.
- Missing evidence produces gaps and a next check rather than fabricated certainty.
- The true-regression case still identifies the correct mechanism and PR.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Customer focused and repository suites | `npx vitest run skills/customer-defect-analysis/scripts/test && npm test` | Exit 0; zero failed tests. |
| A2 | Both skill packages validate | `python /Users/xuyin/.agents/skills/skill-creator/scripts/quick_validate.py skills/customer-defect-analysis && python /Users/xuyin/.agents/skills/skill-creator/scripts/quick_validate.py /Users/xuyin/.agents/skills/diagnosing-bugs` | Exit 0. |
| A3 | Review and benchmark artifacts exist | `node -e "const fs=require('fs');for(const p of ['output/skill-evals/customer-defect-analysis-workspace/iteration-final/review.html','/Users/xuyin/.codex/skill-evals/diagnosing-bugs-workspace/iteration-final/review.html'])if(!fs.existsSync(p))process.exit(1)"` | Exit 0. |
| A4 | Deprecated repository RCA skills are untouched | `git diff --exit-code main...HEAD -- skills/rca skills/rca-orchestrator .claude/agents/rca-writer.agent.md .github/agents/rca-writer.agent.md .codex/agents/rca-writer.toml` | Exit 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Customer old-vs-new comparison | Open the static review | False-regression cases become calibrated while the true regression remains specific and actionable. | `output/skill-evals/customer-defect-analysis-workspace/iteration-final/review.html` |
| E2 | General diagnosis old-vs-new comparison | Open the static review | General outputs use the same two axes and PR roles, stop at evidence gaps, and do not depend on qa-skills paths. | `/Users/xuyin/.codex/skill-evals/diagnosing-bugs-workspace/iteration-final/review.html` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Both surfaces prevent the BCIN-style conclusion | A3, E1, E2 |
| Both retain true-regression detection | A3, E1, E2 |
| Vocabulary aligns without runtime coupling | A2, E1, E2 |
| Deprecated RCA paths remain untouched | A4 |

After Stage 3 approval, use the appropriate ship workflow separately in each repository.
Do not merge protected branches automatically.
