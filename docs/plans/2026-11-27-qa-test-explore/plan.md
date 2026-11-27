# Plan: qa-test-explore V1

Spec: [SPEC.md](SPEC.md) (approved 2026-11-27) · ADR: [0061](../../adr/0061-qa-test-explore-skill.md) · Tasks: [todo.md](todo.md)

## Approach

Pure modules first (inputs, run plan, violation classes, known match, run record, live cap), built in parallel and tested
offline on the pilot's recorded traces. Then move the pilot's Bombadil profile into the skill and add the save fence
and the two save checks. Then the REST edge for the exploration account (run folder, copies, changed-objects check,
deletion, report-mode app), the `explore.mjs run` orchestration with postflight and STOP, the improvement loops,
metrics and scorecard, SKILL.md and README. Last, one supervised live run.

## Order

```
X1 inputs+plan ─┐
X2 classes ─────┼─→ X5 runner+postflight ─→ X6 loops A–C ─→ X7 metrics+scorecard ─→ X8 SKILL/README ─→ X9 live run
X3 record+cap ──┘        ↑
X4 profile move + save fence ─ X4b REST edge
```

X1–X3 run in parallel (separate files, no shared state). X4 and X4b can run beside them. The pilot
(`docs/plans/2026-11-25-formal-integration/pbt`) must keep passing `tests/formal_integration_pbt_run.sh` and
`skills/qa-test-explore/profiles/report-editor/spec/check.sh` after X4.

## Risks

| Risk | Mitigation |
|---|---|
| Save As lands outside the run folder (the account has bypass privileges) | The fence allows the Save As confirm only when the dialog's folder is the run folder; postflight lists every object the account changed in the run window and fails on any outside the folder. |
| Deleting the run folder deletes something else | Delete only object ids found under the run folder by REST, re-read each object's ancestors before deleting. |
| Over-split classes waste the replay budget | Normalised items; at most one class per property per run in the replay pick. |
| Moving the pilot code breaks the pilot | The pilot imports from the skill's profile; both checks run in X4. |
| An empty password cannot be scanned for | The scan covers the other secrets and records that the account's password is empty. |

## Checkpoints

1. After X1–X3: `npx vitest run skills/qa-test-explore` green; classes over the pilot traces reviewed.
2. After X4–X5: pilot checks green; `bash tests/qa_test_explore_dry.sh` green.
3. After X7: scorecard tests green; Playwright evidence of the scorecard view.
4. After X9: live run record valid, safety clean, results noted.
