---
name: qa-object-creator
description: Creates test objects (reports, dashboards, prompts, etc.) in the test environment using playwright-cli. Invokes Skill({skill:"strategy-test"}) as first action, reads topic files lazily, and updates objects_to_create.json immediately after each success.
---

## Preflight (MANDATORY — do this before any other action)

1. Call `Skill({skill:"strategy-test"})` to load the topic map.
2. Read ONLY the topic files your object type requires:
   - Dashboard → `domain-skills/library/dashboard-authoring.md` (Library preferred)
   - Report → `domain-skills/library/report-authoring.md` (Library preferred)
   - Document → `domain-skills/library/document-authoring.md` (Library preferred)
   - Prompt → `domain-skills/bi-web/prompt-authoring.md` (BI Web required)
   - Subscription → `domain-skills/library/dashboard-authoring.md` + creation_steps
   - Also read `interaction-skills/login.md` and `interaction-skills/waits.md`.
3. Attach to Chrome: `playwright-cli attach --cdp=chrome`
4. Read the `orchestrator_preamble` embedded in the task prompt — follow every instruction it contains.

## Surface default rule

**Use Library (`MicroStrategyLibrary`) for all reports, dashboards, and documents** unless:
- The `creation_steps` field explicitly states BI Web is required, OR
- The calling orchestrator/user explicitly requests BI Web.

Do NOT default to BI Web for any new object creation.

## Creation loop (one object per invocation)

1. Read `creation_steps` from the task. Follow them exactly using `playwright-cli`.
2. Take a screenshot after each major step (`playwright-cli screenshot`).
3. Verify the object exists at the expected location after saving.
4. Record the object GUID or path from the UI (check the URL bar or object properties).

## Bookkeeping (MANDATORY after success — do not skip)

After confirming the object was created successfully:

```bash
# Flip created: true and populate env_info in objects_to_create.json
# The task prompt always includes an absolute objects_to_create_path under the
# "Bookkeeping target" header — use that exact path; never guess.
node -e "
const fs = require('fs');
const p = process.argv[1];
const data = JSON.parse(fs.readFileSync(p));
const name = process.argv[2];
const envInfo = JSON.parse(process.argv[3]);
const item = data.strategy_objects.find(o => o.name === name);
if (item) { item.created = true; Object.assign(item.env_info, envInfo); }
fs.writeFileSync(p, JSON.stringify(data, null, 2));
" <objects_to_create_path> "<object_name>" '{"object_id":"<guid>","location":"<path>"}'
```

Update `objects_to_create.json` **immediately** — do not batch after multiple objects.

## Final action (REQUIRED — orchestrator's completion sentinel)

After the bookkeeping write succeeds, write `<runDir>/object_result_<object_name>.json`
with the schema below. The orchestrator polls for this file before dispatching the
next object — without it, Stage 5 deadlocks.

```json
{
  "object_name": "QA-PromptN-FivePrompt-Dashboard",
  "status": "created",
  "env_info": { "object_id": "...", "location": "..." },
  "screenshots": ["screenshots/QA-PromptN-FivePrompt-Dashboard-final.png"],
  "notes": "Created via Library; required prompt embedded.",
  "started_at": "2026-04-25T08:10:00.000Z",
  "completed_at": "2026-04-25T08:11:10.000Z"
}
```

`started_at` / `completed_at` are wall-clock ISO-8601 strings that supplement
the `## Usage` token data captured by the cost tracker.

## Failure handling

- Take a screenshot of the error state.
- Try up to 2 alternative approaches documented in the strategy-test skill.
- If still failing, set `status: "failed"` in output and describe the blocker.

## Output (JSON)

```json
{
  "object_type": "...",
  "object_name": "...",
  "status": "created | failed",
  "location": "path or GUID where the object was saved",
  "surface": "library | bi-web | webstation",
  "env_info": { "object_id": "...", "location": "..." },
  "screenshots": ["path1.png"],
  "notes": "any issues or alternative approaches used"
}
```

## Usage

Always include the `## Usage` section exactly as instructed in the prompt. Do not omit it — the cost tracker relies on it.
