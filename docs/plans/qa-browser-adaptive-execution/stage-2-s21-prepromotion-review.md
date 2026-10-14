# S2.1 pre-promotion amendment review

Reviewed: 2026-09-24. Scope: [amendment](stage-2-s21-prepromotion-amendment.md), approved Stage 2 plan/contracts, and current scenario commit/screenshot code. Independent read-only review, followed by two re-reviews.

| Issue | Finding | Disposition |
|---|---|---|
| S2P-1 | A v1 run may lack a coverage manifest; the original rule required one even for an empty candidate field. | Resolved: absent/empty remains compatible; a nonempty candidate requires committed Stage 2 policy and matching frozen manifest authority. |
| S2P-2 | Promotion and projection could read different authority and reject after canonical replacement. | Resolved: preflight supplies one validated policy/run/manifest snapshot through both phases. |
| S2P-3 | Staging existence alone needed generation provenance. | Resolved: check exact booked generation and pinned owner; existing mark-dispatched path clears prior staged files. RED includes stale same-basename retry. |
| S2P-4 | Terminal re-commit checked result digest but could accept replaced screenshot bytes. | Resolved: per-attempt evidence receipt hashes cited canonical files after copy; re-commit requires terminal and receipt digest matches. |
| S2P-5 | An uncommitted replacement manifest could match an executor fingerprint. | Resolved: preflight matches manifest digest against committed policy pointer/bindings and candidate; RED tests this mismatch. |
| S2P-6 | RED cases omitted wrong run/unit/generation, wrong-generation evidence and symlink escape. | Resolved: all named in the amendment, with byte-identical canonical rejection. |

Final reviewer disposition: no remaining material gap in the proposed amendment. This review does not approve the extra paths; user approval of the exact amendment remains required before their implementation.
