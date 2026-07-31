# BCIN-8194 finding-fix prompt redesign

**Date:** 2026-07-31

**Target:** `docs/prompts/bcin-8194-annotation-fixes/fix-dashboard-eyeball-findings.md`

## Purpose

Redesign the finding-fix session brief so the next agent treats the recorded audit as
authoritative evidence to investigate, not as an implementation plan to execute blindly. The
agent must produce a complete, evidence-backed plan and stop for the operator's approval before
editing code or run state.

## Prompt structure

The prompt will use this order:

1. **Authoritative evidence**
2. **Goal**
3. **Evidence and worktree protections**
4. **Planning phase**
5. **Required plan deliverables**
6. **Approval gate**
7. **Post-approval execution rules**
8. **Verification and Arm A/Arm B sequencing**

Authoritative evidence comes first so the agent's initial task is to read and reconcile the
three audit ledgers, the main handoff, the rerun brief, and the relevant source and tests. The
goal then defines the required outcome: fix every validated finding, merge the repairs, run a
fresh Arm A, and keep Arm B blocked until that Arm A finalizes cleanly.

## Planning contract

The prompt's first phase is planning only. The agent must:

- inspect every authoritative document and the source/test seams named by the findings;
- validate each finding against current code rather than assuming the suggested fix is correct;
- consolidate duplicate symptoms under their shared root cause;
- identify dependencies, conflicts, risks, and decisions that need operator input;
- preserve findings that are valid but cannot safely share an implementation stage;
- define failing tests before implementation work;
- define coherent commit boundaries and verification gates;
- account for every finding in a coverage matrix.

The ordered fixes in the current prompt will no longer be presented as settled implementation
instructions. They become hypotheses and likely seams that the planner must verify.

## Required plan output

Before asking for approval, the agent must present:

1. a finding-coverage matrix mapping every finding identifier to evidence, validation status,
   root cause, proposed seam, test, and implementation stage;
2. a dependency-ordered implementation plan with explicit red-green-refactor steps;
3. the files and interfaces expected to change in each stage;
4. verification commands and observable acceptance criteria for each stage;
5. proposed commit boundaries;
6. risks, conflicts, assumptions, and unresolved operator decisions;
7. the final post-fix sequence: merge repairs, mint a fresh Arm A, validate finalization and
   dashboard evidence, then and only then run Arm B.

No finding may disappear merely because it is low severity or shares a likely fix seam with
another finding.

## Hard approval gate

After presenting the plan, the agent must stop and explicitly request operator approval. Before
that approval it must not:

- edit implementation code or tests;
- mutate the blocked evidence run;
- modify the retained collapse-map or generated knowledge evidence;
- create commits or pull requests for the repair work;
- start or resume Arm A or Arm B.

If evidence is missing or contradictory, the agent reports the exact conflict in the plan and
asks for a decision instead of inventing facts.

Answering an unresolved question does not approve the plan. The agent must incorporate the
answer, present the updated complete plan, and obtain explicit approval of that plan before
implementation.

## Post-approval execution contract

The prompt may describe what becomes allowed after approval without authorizing it in the
planning turn. After explicit approval, the agent follows the approved stage order, uses TDD,
runs scoped verification after each stage, keeps commits coherent, and runs the repository-wide
gates before merging.

The blocked run `20260731T052706Z-a69402a8` remains immutable evidence. The first comparison run
after repairs must be a newly minted exhaustive Arm A using the recorded request, Figma URL,
cutoff, provisional flag, and dry-run mode. The retained collapse decisions and generated
knowledge drafts also remain evidence throughout planning and implementation; the repair work
must not overwrite them or replace their exact **“no rationale supplied”** provenance.

Arm B remains forbidden until the new Arm A completes and finalizes phases 0–7, passes all four
dashboard checks, and receives explicit operator acceptance.

## Validation

The prompt rewrite is complete when:

- all authoritative-document links resolve;
- the headings follow the specified order;
- no section tells the agent to begin implementation before approval;
- the required plan accounts for every recorded finding;
- the hard stop and prohibited actions are explicit;
- answering a planning question cannot be mistaken for plan approval;
- retained collapse and knowledge evidence stays immutable after approval;
- the fresh Arm A then Arm B sequence remains unambiguous;
- `git diff --check` passes.
