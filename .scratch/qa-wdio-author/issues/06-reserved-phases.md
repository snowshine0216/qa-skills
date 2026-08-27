# What are the reserved phases of qa-wdio-author?

Type: grilling
Status: resolved
Blocked by: 04

## Question

What ordered, reserved stages does `qa-wdio-author` register so the run dashboard shows every phase, run or not?

Must include, in some order: mint run, resolve inputs (with printed defaults), bind artifacts, Automation plan, plan halt, author WDIO files, local run, local-green gate, CI job destination prompt, job-exists halt, trigger CI, CI-green gate, finalize. Which of those are stages vs gates vs steps? What are the halt codes and resume flags?

Do not skip a phase that will exist on the proving run. Do not add object-creation or user-creation stages.

## Answer

One vocabulary, QBT-style: `gate === stage` for every row. No QPO dual ids. No `post_completion` rows. Completeness oracle is `cost_events.jsonl` joined on `<stage>::<attempt>`.

Reserved `TRACE_PIPELINE` (index, stage id, label):

| index | stage | label | note |
|---|---|---|---|
| 0 | `init` | A1 | Mints `output/qa-wdio-author/<FEATURE>/runs/`, writes `run.json` and `task.json`, captures `operator_request`. Feature key is already a CLI argument. |
| 1 | `inputs` | A2 | Resolves Automation environment (printed default `u6btx`, listed alternate `pq2sm`), Automation user (no default), and required `qa_plan_final.md`. `test_progress.md` is optional and never a halt. |
| 2 | `bind` | A3 | Binds objects on the Automation environment. Never creates objects. |
| 3 | `plan` | A4 | Writes the Automation plan. |
| 4 | `author` | A5 | Writes spec, page-object getters, `pageBuilder` registration, and config XML into web-dossier as **one** stage. |
| 5 | `local_run` | A6 | Runs WDIO locally. Pass/fail is a `gate` event on this stage ([What does local-green mean for the Tracer suite?](10-local-green-definition.md) owns the command). |
| 6 | `pr` | A7 | Opens the web-dossier PR (jenkins-config only if Groovy changed). [What is the multi-repo branch and PR convention?](09-multi-repo-branch-and-pr.md) fills how. |
| 7 | `ci_job` | A8 | Prompted once when putting the suite on CI. Does not create the job. |
| 8 | `ci_run` | A9 | Triggers `web_dossier_ci`. Pass/fail is a `gate` event ([What does CI-green mean for the Tracer suite?](11-ci-green-definition.md)). |
| 9 | `finalize` | A10 | Writes `run_report.json` plus the durable twin, stamps `finalized_at`, points `latest`. Required for completeness — not post-completion. |

**Stages vs gates vs steps.** A reserved **stage** is one TRACE_PIPELINE row (cost `start`/`end` when it actually runs). Dashboard **gate** id equals that stage id. Pass/fail **gate events** live on `local_run` and `ci_run` only — there are no `local_green` / `ci_green` rows. Operator waits are `phase_halt` (and `spawn_pause` if a subagent is dispatched) **steps on the parent stage**, cost left open until CLI resume. Do not reserve `plan_halt` / `job_halt` rows.

**Halt sites (tokens and resume flags are [What is the halt taxonomy and resume contract?](12-halt-taxonomy.md)):**

- `inputs` — Automation user missing; `qa_plan_final.md` missing. Env does not halt (default `u6btx`).
- `bind` — needed object not visible and no bind map.
- `plan` — always, until the operator approves.
- `ci_job` — CI job destination missing, or the named leaf job does not exist with `ConfigFile` set.

No user-creation or object-creation stages.

**Failed `local_run`:** that stage **fails**; `pr` / `ci_job` / `ci_run` / `finalize` stay `not_run` (not skip). The run is not finalized-green.

**`pr` is reserved now**, even though ticket 09 is open. If 09 later says the operator opens PRs, `pr` is skip-with-reason, still a traced stage.

Register `pipeline` + these `phaseNotes` + `costEvents: 'cost_events.jsonl'` as one fact in `tools/run-dashboard/skillRegistry.mjs`. Notes are plain text (QBT style), not QPO HTML.
