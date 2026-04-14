---
title: Import Prompt Progress
type: domain
tags: [prompt, report, authoring, import]
source: qa-plan-orchestrator/BCED-4945
source_files:
  - output/qa-plan-orchestrator/BCED-4945/BCED-4945-import-prompt-progress.md
status: reviewed
created_at: 2026-04-10T14:30:00Z
updated_at: 2026-04-14T10:00:00Z
---

# Import Prompt Progress

Only 2 of 6 MicroStrategy prompt types support "Allow element import": Attribute Qualification and Hierarchy Qualification. The import progress indicator polls via REST API endpoint.

## Key Facts

- Attribute Qualification prompt: supports "Allow element import" checkbox on Qualification tab
- Hierarchy Qualification prompt: supports "Allow element import" checkbox on Qualification tab
- Metric Qualification prompt: has a Qualification tab but does NOT have the import checkbox
- Element List prompt: no Qualification tab at all
- Value Prompt: no Qualification tab at all
- Object Prompt: no Qualification tab at all
- The import progress indicator uses a REST API polling mechanism
- Import state interacts with save behavior (see related articles)

## Related

- [[session-timeout-handling]] — session expiry can interrupt long-running imports

## Evidence

- BCED-4945: original Jira ticket mapping all 6 prompt types
