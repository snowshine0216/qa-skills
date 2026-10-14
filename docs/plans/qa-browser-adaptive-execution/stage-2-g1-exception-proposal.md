# Proposed Stage 2 G1 workflow exception

Status: **proposed; not approved**. Scope: Stage 2 (`S2.1`, `S2.2`) of the qa-browser-test adaptive execution roadmap. This proposal follows the Stage-1-only exception's controls. It does not extend that prior approval.

| Approval-bound artifact | SHA-256 |
|---|---|
| `stage-2-plan.md` | `1720268ea18ced1a6402848f10c9209ebc9f7698a53e7ff3b5761a6c37ff7b90` |
| `stage-2-contracts.md` | `5efc356150458de2add89d15d1eb98d2618214ecaa5015eb5b42e208176c3de4` |
| `stage-2-work-items.json` | `eecc286ffd745cf3f3aff48dd2cdaf41cbf9dc889b728284dea822e4302d1ce2` |
| `stage-2-readiness-review.md` | `cad28a636c6246d0088728ee8202938bbbdfb8cf15e60a2f24442343f2dbe655` |

## Scoped replacement

For this Stage 2 only, replace the repository's CDT-specific `cdt-stage-dispatch/v1` packet and CDT closure hook requirement. That installed hook binds CDT branch, plan, contract, receipt and evidence paths and cannot validate QBT by renaming inputs. This proposal does not authorize a reusable gate implementation, a fabricated hook result, any Stage 3 work, or a protected-branch merge.

## Retained controls

- Execute exactly S2.1 then S2.2 from the four hash-bound documents above on `codex/qbt-adaptive-execution-s2`, with implementer delegation per bounded code slice and RED before GREEN.
- Limit ownership to declared Stage 2 paths, protect the historical primary-checkout artifacts, and leave the foreign QPO evidence paths unstaged and untouched.
- Retain the independent cold and cross-stage reviews, exact named verification, full-run deviation disclosure, real charter/browser evidence under the primary checkout, and an auditable source/evidence digest packet.
- Obtain explicit user acceptance of the completed Stage 2 evidence before integration. Use `ship` for commit/push/PR, `stage-done` to close into `codex/qbt-adaptive-execution`, refresh the handoff, and stop before Stage 3.

A material change to these documents, behavior, ownership, verification or integration target requires a new approval decision. The exception becomes active only if the user explicitly approves this exact proposal and the Stage 2 plan.
