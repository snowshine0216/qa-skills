# Stage 5 evidence — golden corpus normalization

## Milestone

Offline XMindMark, QA-plan Markdown, and bounded knowledge-page evidence now
normalize through one terminal-leaf contract. Only approved, traceable,
temporally bounded cases with a valid current-template reference plan and one
evidence-backed disposition per leaf can enter golden evaluation.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s5`
- PR: [#619](https://github.com/xuyin_mstr/qa-skills/pull/619)
- Target: `main`
- Version: `0.16.1.0`
- Final merge: `e7189751031f3dfd64e27e0ce7593e7fbda25e09` on 2026-08-03

## Source and admission evidence

The approved corpus contains the five plan-selected pilots using the evidence
actually available in the repository: BCFR-3801 is an XMindMark outline;
BCIN-7289 and BCIN-976 are QA-plan Markdown; BCED-4945 and BCIN-2681 are
bounded `Key Facts` sections from knowledge pages. This stage deliberately does
not claim that all five sources are original XMind files.

The five approved cases contain 153 normalized terminal leaves and 153 visible
dispositions. BCIN-8337, BCIN-8194, and BCIN-8211 contribute 97 additional
normalized leaves but remain candidates with zero admission credit until human
leaf adjudication is complete.

## TDD evidence

The red run first failed because source adapters, obligation construction,
reference-plan validation, admission logic, and the generic suite did not
exist. A subsequent replay exposed a detached `Dirent.isDirectory()` call and
flat-bullet candidate pages; focused tests captured both shapes before their
fixes. The green focused suite has 5 files and 15 tests.

## Automated evidence

| Gate | Result |
|---|---|
| Corpus unit/admission suite | 5 files passed; 15 tests passed |
| Approved pilot admission | 5 approved, 5 admitted, 0 rejected approved |
| Candidate safety | 3 candidates, 0 accidental admissions |
| Terminal leaf dispositions | 153/153 approved leaves disposed (100%) |
| Deterministic replay | Both offline runs produced `d899cc98f2cd1fa5a9066aa5892e5e8d6f169f342d3aa5b8c157ece800ccad38` |
| Existing QA-plan-v2 oracle | 47 files passed; 466 tests passed |
| Full repository gate | 1,450 Vitest files passed; 17,173 tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

## Eyeball evidence

- `output/verification/confluence-corpus/s5/leaf-mapping-review.html` and its
  PNG render show every approved source path, disposition, and short scenario
  target in a readable table.
- `output/verification/confluence-corpus/s5/reference-plan-gallery.html` and its
  PNG render show all five current-template reference plans with source-kind and
  leaf-count summaries.
- `output/verification/confluence-corpus/s5/candidate-review.md` explicitly
  explains why the three candidate artifacts are useful but unscored.

## Coverage map

- Comparable current plans: template validator plus reference-plan gallery.
- Source fidelity: path-qualified XMind leaves, legacy/current plan adapters,
  bounded page sections, and 100% disposition gate.
- Golden governance: status, cutoff, source digest, trace evidence, plan shape,
  and full-coverage refusal tests.
- Evaluator reuse: extracted leaf/size modules with compatibility exports and
  the full QA-plan-v2 oracle suite.
- Determinism and offline safety: `--offline` is mandatory and both result
  digests match exactly.

## Eyeball conclusion

The rendered mapping is readable at desktop width, duplicate basenames remain
path-qualified, target identifiers are compact, and the plan gallery exposes
the source boundary rather than presenting derived reference plans as raw wiki
content. No candidate is represented as approved gold.
