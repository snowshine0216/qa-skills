# Task 1 report — Frozen manifest core

## Scope

Implemented only the frozen-evidence manifest core and its mirrored tests:

- `manifestSchema.mjs` — pure v1 document validation.
- `manifestIO.mjs` — regular-file, symlink, JSON, and SHA-256 read edge.
- `materialize.mjs` — preflighted, atomic create-only artifact materialization.
- `runtime.mjs` — run-local frozen runtime projection reader.

The v1 on-disk manifest uses snake_case:
`manifest_path`, `feature_id`, `as_of`, `qpo_commit`, `captured_at`, and
`families`. Runtime consumers receive the required camelCase projection. The
exported `FROZEN_EVIDENCE_FAMILIES` centralizes the permitted family set for
later adapters. It includes Jira, GitHub, Confluence, Figma, wiki/capability/
knowledge/deep-reference/XF families and intentionally excludes any sibling
family.

## RED evidence

1. `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence`
   failed before implementation because both new production modules were absent:

   ```text
   Cannot find module '../../lib/frozenEvidence/manifestSchema.mjs'
   Cannot find module '../../lib/frozenEvidence/materialize.mjs'
   Test Files  2 failed (2)
   ```

2. `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/materialize.test.mjs`
   failed after adding the target-component symlink case:

   ```text
   promise resolved instead of rejecting
   ```

   The source was copied through a symlinked `runDir/context` component, so the
   failing test correctly identified the missing parent-component check.

3. `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/manifestSchema.test.mjs`
   failed after adding missing-path validation:

   ```text
   TypeError: The "path" argument must be of type string. Received undefined
   ```

   This demonstrated that schema validation needed to return failures rather
   than throw for a missing `manifestPath`.

## GREEN evidence

- `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence`

  ```text
  Test Files  2 passed (2)
  Tests  16 passed (16)
  ```

- `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence skills/qa-plan-orchestrator/scripts/test/sibling/manifest.test.mjs`

  ```text
  Test Files  18 passed (18)
  Tests  214 passed (214)
  ```

- `node --check` passed for all four new production modules.
- `git diff --no-ext-diff --check` passed.

## Files changed

- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/manifestSchema.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/manifestIO.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/materialize.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/runtime.mjs`
- `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/manifestSchema.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/materialize.test.mjs`
- `.superpowers/sdd/2026-08-08-qpo-frozen-evidence-backtest/task-1-report.md`

## Self-review

- Schema validation is pure and does not mutate the caller document.
- Every file read hashes real bytes and rejects file or parent-path symlinks.
- All sources and existing targets are preflighted before the first target write.
- New targets use atomic create-only publication; matching targets/runtime make
  re-entry idempotent, and byte-different targets/runtime are refused.
- `not_applicable` entries have no materialization path, so excluded GitHub
  bytes never enter the run.

## Commit

Initial implementation: `4231af241f3aaa80e35dad56d4cd274d7aaadc96` —
`feat(qpo): add frozen evidence manifest core`. The review corrections below
landed separately in `7ff592922dc83847df93a692a67d21f7f75f4d8a`.

## Fix round 1 — review corrections

### RED evidence

`npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence`
failed with the four review-regression cases before the corrections:

```text
Test Files  2 failed (2)
Tests  4 failed | 16 passed (20)
```

The failures proved that a subset family map passed, validator results shared
the caller's object, a symlinked runtime `context/` component was followed, and
materialization accepted an object different from `manifestPath` JSON.

### GREEN evidence

- `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence`

  ```text
  Test Files  2 passed (2)
  Tests  20 passed (20)
  ```

- `node --check` passed for the modified frozen-evidence modules, then
  `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence skills/qa-plan-orchestrator/scripts/test/evidence`
  passed:

  ```text
  Test Files  19 passed (19)
  Tests  227 passed (227)
  ```

- `git diff --no-ext-diff --check` passed.

### Corrections

- All exported allowed-family coordinates are now mandatory; every coordinate
  must be `frozen` or deterministically `not_applicable`. No sibling family was
  added.
- Validator results deep-clone and deep-freeze the manifest, failures, and
  return object.
- Materialization parses the regular on-disk manifest and rejects a supplied
  object that differs before source/target preflight.
- The runtime publication path itself receives the same component-by-component
  symlink check as declared targets before runtime read or create-only publish.

### Fix commit

`7ff592922dc83847df93a692a67d21f7f75f4d8a` — frozen-core review fixes.

## Concerns

The focused and adjacent regression suites passed. The repository-wide `npm test`
runner could not be observed to completion in this desktop tool session: its
long-running Vitest children detached when the 30-second command boundary
returned, so I stopped only the runs I started to avoid leaving stray workers.
No repository-wide pass is claimed here.
