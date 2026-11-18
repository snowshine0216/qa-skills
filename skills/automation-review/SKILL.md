---
name: automation-review
description: Review a Jenkins view's failed WDIO jobs into qa-review/v1 cases (stub; V1 in progress).
command: bash skills/automation-review/scripts/run.sh
---

# automation-review (stub)

Work in progress (V1 plan task T5). Only the first stages exist: `run` snapshots the profile's
Jenkins views, fetches the consoles of failed, unstable and aborted jobs, extracts one Case per
failed TC, and renders `report.html` + `review-summary.json` in the run folder (state `rendered`).
Every case is `NOT ASSESSED` ("pending judgment") until rules and judgment land in later tasks
(see `docs/2026-11-18-automation-review/tasks/todo.md`). Set `AUTOMATION_REVIEW_QE` to show a QE
name in the report header.

```bash
bash skills/automation-review/scripts/run.sh run --profile reporteditor [--date YYYY-MM-DD] [--dry-run]
bash skills/automation-review/scripts/run.sh --help
```

- Profiles: `skills/automation-review/profiles/<id>.json` (`afternoon`, `reporteditor`).
- Run folder: `<primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/`
  (`QA_SKILLS_MAIN_ROOT` overrides). It holds `run.json`, `snapshot.json`, `cases/*.json` (full
  form, with secrets, never shared) and `evidence/_consoles/`.
- Jenkins is read only through `skills/jenkins/scripts/jenkins.mjs`, and the profile proxy goes
  only into that child process.
- Output: one JSON line (`apiVersion: automation-review/v1`). Exit 0 ok, 1 usage or validation,
  2 environment (network, lock held).
