# What is the halt taxonomy and resume contract?

Type: grilling
Status: resolved
Blocked by: 01

## Question

Which missing or unconfirmed inputs halt, with what code, printed default (or explicit "no default"), and resume flag?

Already standing: feature key required; Automation environment defaults to `u6btx` (listed alternate `pq2sm`); Automation user has **no** username default; Automation plan is a hard halt; missing objects halt (never create); CI job destination prompted and halted only when putting on CI.

Halt **sites** are locked by [What are the reserved phases of qa-wdio-author?](06-reserved-phases.md): `phase_halt` steps on `inputs` (eligible Automation user / `qa_plan_final.md` / **Automation ineligible user** when the plan includes privilege-hide TCs), `bind` (objects), `plan` (always), `ci_job` (job destination / job missing). This ticket owns the `HALT_REASON:` strings and CLI resume flags only — not new reserved stages.

Ineligible-user requirement: [Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md) — missing Web Manage Folder Objects; no printed default.

Lock the `HALT_*` names so `lib/run-trace/operatorHalt.mjs` either already classifies them or we add markers it already understands (`HALT_REASON:` + `NEXT_ACTION:`). Dashboard display-only; resume is CLI.

Do not invent a dashboard form. Do not halt for `test_progress.md` until [Which BCED-5250 artifacts are load-bearing for qa-wdio-author?](01-which-artifacts-are-load-bearing.md) says it is required.

## Answer

Operator-ask halts use QPO `formatStructuredHalt` (`HALT_REASON:` + `PHASE:` + `NEXT_ACTION:`), a `phase_halt` step, and `halt_<stage>.md`. Do not add `ASK_MARKERS`. Dashboard display-only. Spawn and operator-ask both re-enter with `--resume` (plus `--run-id` if two unfinalized runs). Answer flags on the same invocation. Persist per run in `task.json` (not ask-once per feature). First persisted value wins; a different later value is usage exit 1. Fresh start over an unfinalized run refuses. `NEXT_ACTION:` prints the exact command including missing flags.

```
bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env u6btx|pq2sm] \
  --qa-plan <path> --automation-user <name> [--ineligible-user <name>] \
  [--bind-map <path>] [--ci-job <name>] [--request-file <path>] \
  [--resume] [--run-id <id>] [--approve-plan]
```

Exit: **0** success / `SPAWN_MANIFEST:`; **1** usage (missing `FEATURE`, unknown `--env`, first-wins clash, `--approve-plan` before the plan halt); **3** local-red / CI-red / other execution fail; **5** every operator-ask halt (including digest mismatch, which re-halts `plan-unconfirmed`).

Packed: one halt per stage, listing every missing field. `HALT_REASON:` is stage-level kebab, stable whether one field or three is missing. `PHASE:` is the reserved stage id.

| Input | Flag | Default | Halt | Stage / `HALT_REASON` |
|---|---|---|---|---|
| Feature key | positional `FEATURE` | no default | no — usage exit 1 | `init` already has it |
| Automation environment | `--env` | **`u6btx`** → `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` · listed `pq2sm` → `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` | no (unknown token = usage exit 1) | `inputs` |
| Password | none | empty | no | — |
| `test_progress.md` | none | — | no | — |
| `--request-file` | `--request-file` | omit records capture gap | no | `init` |
| `qa_plan_final.md` | `--qa-plan` | **no default** (`NEXT_ACTION` may *hint* latest QPO path) | yes if missing/unreadable or basename ≠ `qa_plan_final.md` | `inputs` / `inputs-unconfirmed` |
| Automation user | `--automation-user` | **no default** | yes if missing | `inputs` / `inputs-unconfirmed` |
| Automation ineligible user | `--ineligible-user` | **no default** | yes iff the QA plan has in-scope Library P0/P1 privilege-hide (BCED-5250: scenario-26); ignored if not required | `inputs` / `inputs-unconfirmed` |
| Bind map | `--bind-map` | **no default** | Tracer: always halt until a **valid** `--bind-map` (standing suffice is later-feature, not this proving run). Validate before persist; invalid does not stamp first-wins. Schema/roles: [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md) | `bind` / `bind-unconfirmed` |
| Automation plan approval | `--approve-plan` | **no default** — always halt | yes always; flag only accepted on that halt with matching digest; earlier use = usage exit 1. Record `{ approved: true, digest, approved_at }`. No `--skip-confirm`, no `--approved-by`. Body: [What does automation_plan.md look like?](14-automation-plan-shape.md) | `plan` / `plan-unconfirmed` |
| CI job destination | `--ci-job` | **no default** | yes at `ci_job` if name missing **or** must-match fails | `ci_job` / `ci-job-unconfirmed` |

`ci_job` must-match: leaf job exists; `scriptPath=libraryTest/Jenkinsfile_web.groovy`; stored `ConfigFile` = suite XML (`ItemInfo_Description.config.xml` for the tracer); stored `Branch=m2021`; stored `tcList` empty. **Not** compared: stored `Tester` / `TestURL` / `Password` (trigger overrides). Skill verifies via the existing jenkins skill.

`local_run` and `ci_run` do not halt (exit 3). No new reserved stages.

## Comments

### Round 1 (agreed)

- **Resume handshake:** QPO copy. `--resume` (plus `--run-id` if two unfinalized runs). Answer flags on the same invocation. Persist into this run’s `task.json` so later resumes do not re-ask. Fresh start over an unfinalized run refuses. Spawn pauses use the same `--resume` after `output_file` is written. Per-run, not ask-once per feature. `NEXT_ACTION:` prints the exact command including missing flags.
- **Same-stage packing:** One `phase_halt` per stage listing every missing field. One `halt_<stage>.md`. One resume can answer all gaps. `ci_job` destination-missing and checklist-fail pack the same way.
- **Ineligible-user detection:** After `qa_plan_final.md` is resolved, `inputs` asks iff that QA plan has in-scope Library P0/P1 privilege-hide scenarios (BCED-5250: scenario-26). If the later Automation plan drops those TCs, the typed name is unused. Detector is the QA plan, not the not-yet-written Automation plan.
- **`--qa-plan <path>`:** required, no default. `NEXT_ACTION` may hint the latest QPO `qa_plan_final.md` for this FEATURE if one exists; the hint is not a default.
- **Bind resume:** `--bind-map <path>` to a credential-free JSON file; copy into the run dir; schema/roles left to [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md). Passable on first invocation to skip the halt. No typed GUID flags.
- **Plan approval:** `--approve-plan` (no value). Digest-bound to the plan bytes the operator saw. A rewrite invalidates approval. No `--skip-confirm`.
- **CI job destination:** `--ci-job <name>`. Halt until that leaf job exists and the checklist holds. Skill verifies via the existing jenkins skill. Name is the flag; checklist is the halt body.
- **Exit code:** all operator-ask halts share exit **5**. Usage (missing feature key) is **1**. Local-red / CI-red / other execution fail is **3**. Spawn still **0**.

### Round 2 (agreed)

- **`HALT_REASON:` tokens:** one kebab per stage, stable whether one field or three is missing: `inputs-unconfirmed`, `bind-unconfirmed`, `plan-unconfirmed`, `ci-job-unconfirmed`. `PHASE:` is the reserved stage id (`inputs` / `bind` / `plan` / `ci_job`). Body lists missing fields + flags. Do not add `ASK_MARKERS`.
- **Flags:** positional `FEATURE`. `--env u6btx|pq2sm` (unknown = usage exit 1; no free-form URL). `--automation-user`. `--ineligible-user` (ignored if privilege-hide is not in the QA plan). `--request-file` omit records a capture gap, not a halt.
- **`ci_job` checklist must-match:** leaf job exists; `scriptPath=libraryTest/Jenkinsfile_web.groovy`; stored `ConfigFile` = suite XML (`ItemInfo_Description.config.xml` for the tracer); stored `Branch=m2021`; stored `tcList` empty. **Not** compared: stored `Tester` / `TestURL` / `Password` (trigger overrides).
- **First answer wins** for `--automation-user` / `--qa-plan` / `--env` / `--ineligible-user` / `--ci-job` / `--bind-map`. Different value refused (usage exit 1). Same value idempotent. New run to change.
- **`--approve-plan` record:** `{ approved: true, digest, approved_at }` on this run. No `--approved-by`. Digest mismatch re-halts `plan-unconfirmed`.

### Round 3 (agreed)

- Locked the printed-default + `HALT_REASON` table in the Answer. `--qa-plan` basename must be `qa_plan_final.md`. `--approve-plan` before the plan halt is usage exit 1. No ADR.

### Amendment from [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md)

- Tracer always requires a valid `--bind-map`. “Standing suffice” does not skip this proving run. Validate before first-wins persist; invalid does not stamp the flag.
