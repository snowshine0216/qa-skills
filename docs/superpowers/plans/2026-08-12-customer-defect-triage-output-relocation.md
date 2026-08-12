# Plan: Customer defect triage output relocation

## Context

The customer-defect-triage design documents currently use `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage` and hard-coded `/Users/xuyin/.qa-skills/output/customer-defect-triage` paths. Those paths mirror the global default in `lib/output.mjs` and the skill launchers. This worktree's governing instructions instead designate the primary checkout's `output/` tree as the durable mutable-run root. The approved destination is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

The existing global artifact tree has 140 files totaling about 2 MB. It contains current Stage 1 evidence plus superseded pre-final-fix artifacts. The transfer must preserve its exact hierarchy and file contents.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Artifact root | Primary checkout `output/customer-defect-triage` | User-home `~/.qa-skills/output/customer-defect-triage` | Low: update documented root and transfer the tree back. |
| Documentation notation | Literal primary-worktree absolute path | New environment-variable convention | Medium: a variable would need a matching runtime contract and tests. |
| Artifact transfer | Move the complete existing tree after manifest verification | Copy and retain the obsolete source | Low: source can be restored from the verified destination. |
| Commit scope | Only output relocation documentation, manifest, and artifact transfer | Include existing Stage 2 code edits | High: it would mix unrelated unreviewed work. |

## Assumptions & open questions

- The primary checkout reported by `git worktree list` at `/Users/xuyin/Documents/Repository/qa-skills` is the intended main worktree.
- This approved change updates documentation and migrates current artifacts; it does not change the general runtime fallback in `lib/output.mjs` or the Stage 2 launchers.
- Existing uncommitted Stage 2 edits remain preserved and unstaged unless they overlap a required documentation-path change.

## Out of scope

- Changing the global `QA_SKILLS_HOME` convention for unrelated skills.
- Re-running Stage 1 gates or regenerating evidence.
- Adding migrated mutable run artifacts to Git.

## Steps

1. Replace every customer-defect-triage design-document reference to the global-home output root with the approved primary-worktree root, including literal commands and evidence paths.
2. Add migration provenance to the customer-defect-triage handoff.
3. Create a SHA-256 manifest, copy the existing artifact tree to the primary worktree, compare manifests and counts, then remove the verified obsolete source tree.
4. Run path-reference, integrity, and redaction scans; stage only the resulting documentation changes and commit them on `codex/customer-defect-triage-s2`.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Remove global-home output references from the design set | `! rg -n '(\\$\\{QA_SKILLS_HOME(?::-[^}]*)?\\}/output/customer-defect-triage|/Users/xuyin/\\.qa-skills/output/customer-defect-triage)' docs/design/customer-defect-triage` | Exit 0. |
| A2 | Preserve artifact contents | `shasum -a 256 -c output/customer-defect-triage/migration-manifest.sha256` | Exit 0 with 140 verified files. |
| A3 | Keep migrated artifacts out of Git | `git check-ignore output/customer-defect-triage/gates/stage-1/gate-result.json` | Exit 0. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Root-path consistency | Read `docs/design/customer-defect-triage/README.md` and one stage command | All examples name the same primary-worktree root; no home-directory root remains | `output/customer-defect-triage/migration-manifest.sha256` |
