# Plan: Customer defect triage output relocation

## Context

Commit `a6bd5b384612764636a973c64f3ed6ed453068e3` relocates the customer-defect-triage artifact tree to its canonical root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. The migration manifest has exactly 140 entries and SHA-256 `fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e`.

Task 2.6 implementation candidate `aa3fcac62f615376f32855391ac3b79b50a7275a` is a direct child of that relocation baseline. Its exact fourteen-path implementation delta validates the relocated corpus before transition writes and binds the complete 28-path protected successor surface.

The former home-root identity is forbidden for customer-defect-triage filesystem resolution. It is historical provenance only, never a read or write target. Runtime canonical-root binding is part of Task 2.6.

## Decisions likely to change

| Decision | Chosen | Reversal cost |
|---|---|---|
| Artifact root | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` | High: requires a new reviewed migration and successor transition. |
| Runtime binding | Customer-defect runtime accepts only the canonical root | High: affects sealed trust validation and tests. |
| Transfer proof | Exact manifest digest/count plus full rehash at the canonical root | Low: repeat read-only verification. |
| Git baseline | `a6bd5b384612764636a973c64f3ed6ed453068e3` | High: successor review must be rebased and repeated. |

## Scope

- Preserve the complete 140-file hierarchy and bytes at the canonical root.
- Bind the exact relocation state into Task 2.6 Stage 1 validation before any canonical-output write.
- Preserve the original Stage 1 promotion closure and seal bytes while changing their filesystem location.
- Treat the former root embedded in the signed closure as historical identity only. The frozen legacy `run.sh require-gate --stage 1` adapter is not executable authority after relocation because it resolves that former root; canonical read-only relocation validation before capture and the sealed `stage-trust.mjs require-entry --stage 2` command after review replace it.

## Out of scope

- Changing output behavior for unrelated skills.
- Regenerating Stage 1 evidence.
- Adding mutable artifacts to Git.

## Required sequence

1. Read-only validate `a6bd5b38`, the manifest digest/count, all 140 listed file hashes, and the original closure/seal hashes.
2. Add runtime tests that reject any non-canonical customer-defect output root before writing.
3. Implement only after the read-only checks are green; preserve the full existing Task 2.6 protected surface even if `a6bd5b38` makes the changed-path delta smaller.
4. Obtain exact-OID Standards and Spec reviews. Do not write canonical gate output before both reviews approve.
5. Only then capture/verify the successor transition and stop again for its separate human approval.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact migration baseline | `test "$(git rev-parse a6bd5b38)" = "a6bd5b384612764636a973c64f3ed6ed453068e3"` | Exit 0. |
| A2 | Manifest identity | `test "$(shasum -a 256 output/customer-defect-triage/migration-manifest.sha256 | awk '{print $1}')" = "fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e" && test "$(wc -l < output/customer-defect-triage/migration-manifest.sha256 | tr -d ' ')" = 140` | Exit 0. |
| A3 | Rehash migrated tree | `(cd output/customer-defect-triage && shasum -a 256 -c migration-manifest.sha256)` | Exit 0 with 140 verified files. |
| A4 | Preserve Stage 1 promotion authority | `test "$(shasum -a 256 output/customer-defect-triage/gates/stage-1/promotion/closure.json | awk '{print $1}')" = "c789aa53f72e1983a2493c4de4ec5f4ce6846a996e4afe4ee9d5b0f05a60eb84" && test "$(shasum -a 256 output/customer-defect-triage/gates/stage-1/promotion/seal.json | awk '{print $1}')" = "8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a"` | Exit 0. |
| A5 | Root contract | `rg -n 'QA[_]SKILLS_HOME|/Users/xuyin/[.]qa-skills' docs/design/customer-defect-triage/structured-layout.md docs/handoffs/2026-08-10-customer-defect-triage.md docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md docs/superpowers/plans/2026-08-12-customer-defect-triage-output-relocation.md` | Exit 1: no deprecated customer-defect root remains. |

### Review gate

No command may write canonical customer-defect gate output until the exact successor OID has both required reviews. The runtime test suite must prove the canonical root is accepted and every other root is rejected before filesystem mutation.
