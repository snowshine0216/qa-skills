# Fix plan

Job: `<job>`
Build: `<build>`
Branch (extracted): `<extracted-branch>`
Fix branch (web-dossier): `<web-dossier-fix-branch>`
Source revision: `<full commit id inspected before edits>`

## Diagnosis

| TC      | Purpose (the product behavior) | Why it failed                                                                   | Snapshot needed?          | Stable oracle |
| ------- | ------------------------------ | ------------------------------------------------------------------------------- | ------------------------- | ------------- |
| TCxxxxx |                                | isolation leak / frozen inventory/catalog / redundant snapshot / real wait/auth | no / chrome-or-panel only |               |

Do not implement until this table is approved.

## Page-object reuse decision

Read the applicable WDIO instructions. Search similar specs by behavior, inspect
their calls and wiring, then inspect candidate owners and inherited methods.
Write the full evidence to `context/page_object_reuse.json`.

| Operation / case step | Searches and similar specs | Candidates and semantic comparison | Decision                                                                | Approved owner / method | Minimal change or new-surface evidence |
| --------------------- | -------------------------- | ---------------------------------- | ----------------------------------------------------------------------- | ----------------------- | -------------------------------------- |
| `TCxxxxx#1`           |                            |                                    | `reuse_existing` / `extend_existing` / `new_surface` / `not-applicable` |                         |                                        |

`reuse_existing` uses an equivalent method. `extend_existing` adds the smallest
missing behavior to the current owner. `new_surface` requires evidence that the
UI surface itself is new. Every canonical UI step needs an operation mapping;
API/data-only steps use `not-applicable`.

## Machine authorization

Create `work/fix_plan.json` beside this file. This is the exact path/operation
and case-step projection reviewed with the Markdown plan:

```json
{
  "version": "qa-wdio-fix-plan/v1",
  "authorization": {
    "source_revision": "<full commit id>",
    "spec_paths": ["tests/wdio/specs/<path>.spec.js"],
    "config_path": "<tests/wdio/...xml or empty string>",
    "declared_changes": [
      { "path": "tests/wdio/specs/<path>.spec.js", "action": "modify" },
      { "path": "tests/wdio/pageObjects/<owner>.js", "action": "modify" }
    ],
    "selected_cases": [
      {
        "id": "TCxxxxx",
        "procedure": {
          "steps": [
            {
              "action": "<UI or API action>",
              "expected": "<observable result>"
            }
          ]
        }
      }
    ]
  },
  "approval": {
    "approved": true,
    "approved_at": "<ISO-8601 time after the human approves>",
    "authorization_digest": "sha256:<canonical authorization digest>",
    "human_plan_sha256": "sha256:<exact fix_plan.md byte digest>",
    "reuse_digest": "sha256:<canonical page_object_reuse.json digest>"
  }
}
```

Keep `approval.approved` false or omit approval values until the human approves
the displayed Markdown, machine authorization, and reuse table. After approval,
record current digests; never copy an earlier approval across changed artifacts.
Actions are `create`, `modify`, or `delete`. List every permitted change,
including specs/configs and each approved page-object extension.

## Local runs

Cwd: web-dossier `tests/wdio`. Run the extracted `tcList` at least twice against the extracted `--baseUrl`.

```
HEADLESS=1 npm run regression -- \
  --baseUrl=<extracted-baseUrl> \
  --params.credentials.username=<extracted-tester> \
  --params.credentials.password= \
  --tcList=<extracted-failed-tcs>
```

Pass = those TCs `👉✅` on both runs.

## CI retrigger

All HTTP through `skills/jenkins/scripts/jenkins.mjs` (never curl).

```
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci build --job "<job>" --params '<json>'
```

| Field             | Value                                                      |
| ----------------- | ---------------------------------------------------------- |
| Branch            | `<web-dossier-fix-branch>`                                 |
| tcList            | `<extracted-failed-tcs>`                                   |
| ExtraArgs         | `<stored ExtraArgs; empty string if stored default empty>` |
| ConfigFile        | `<extracted ConfigFile>`                                   |
| webServerUsername | `<extracted webServerUsername>`                            |

`buildTriggerParams` always sends `ExtraArgs` (Jenkins Binding). Watch `SUCCESS`, then retrigger once more with the same params.

## Required fresh validation

From the primary qa-skills checkout, require hook status at setup/resume and run
validation before implementation completion, before each local run, before each
CI trigger, and before commit or push:

```bash
bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status --worktree <web-dossier-path>
bash skills/qa-wdio-fix-jobs/scripts/run.sh validate \
  --worktree <web-dossier-path> \
  --spec tests/wdio/specs/<path>.spec.js \
  --reuse-evidence <run-dir>/context/page_object_reuse.json \
  --plan <run-dir>/work/fix_plan.json
```

Repeat `--spec` for each authorized spec. Both commands must exit 0.
