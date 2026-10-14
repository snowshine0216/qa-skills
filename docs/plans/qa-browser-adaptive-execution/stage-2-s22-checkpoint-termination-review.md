# S2.2 checkpoint and termination amendment review

Reviewed: 2026-09-24. Independent read-only source review and re-review of [the scoped amendment](stage-2-s22-checkpoint-termination-amendment.md), approved Stage 2 contracts, and current checkpoint/dispatch/termination implementation.

| Issue | Source evidence | Disposition |
|---|---|---|
| CT-1 | `recordedStageLifecycle` drops the validated termination when calling `onExhausted`; external-intent finalize and resume have the same seam. | Resolved: fourth callback argument carries exact validated termination authority through capture/apply/finalize/resume/replay without changing legacy first three arguments. |
| CT-2 | Synthetic auxiliary exhaustion lacks exploration source/action fields; `active_seconds:null` cannot use measured settlement. | Resolved: exact cancelled result fields and termination-authorized full-charge/no-refund settlement are specified, including in-flight permit disposition. |
| CT-3 | Generic auxiliary first stall retries generation 2, which the frozen exploration charter does not authorize. | Resolved: subtype marker plus pointer validation at every lifecycle path makes confirmed exploration stall terminal in the existing exhausted bucket; legacy subtype retry rules remain. |
| CT-4 | Initial verification described affected suites without runnable commands and omitted crash boundaries. | Resolved: literal commands and named REDs cover checkpoint CLI, stall/finalize/resume, termination fences, full charge, journal idempotence and legacy compatibility. |
| CT-5 | Booked exploration deadline may precede confirmed termination receipt; current auxiliary commit rejects late cancelled results. | Resolved: exact termination-authorized late `cancelled` exception, with after-deadline acceptance/rejection RED; late passed/failed or unverified cancelled remain rejected. |

Final reviewer disposition: no remaining material gap in this amendment. This review does not approve the three additional production paths; user approval of the exact amendment remains required before implementation.
