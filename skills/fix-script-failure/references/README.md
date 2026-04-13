# fix-script-failure — References Index

Read the relevant file at the start of each phase. These files grow organically
from fix sessions — new patterns are appended after each successful fix.

**Browser tool:** All reference files use gstack browse (`$B`) as the primary
browser tool, with MCP tool fallback notes in each section. Run the Browser Tool
Detection check in SKILL.md before Phase 3 to set `BROWSER_MODE`.

| File | Phase | Contents |
|------|-------|----------|
| [phase3a-login.md](phase3a-login.md) | 3a | Login form interaction, SSO handling, success detection |
| [phase3b-navigation.md](phase3b-navigation.md) | 3b | Dossier URL building, 8s grid wait, spinner retry |
| [phase3c-report-step-actions.md](phase3c-report-step-actions.md) | 3c | Spec method → browser action mapping (report/grid specs) |
| [phase3-alt-api-setup.md](phase3-alt-api-setup.md) | 3-alt | curl commands: auth token, setTemplate, createCustomApp, cleanup |
| [phase4-playwright-snippets.md](phase4-playwright-snippets.md) | 4 | Tooltip hover, context menu extraction, screenshot, before/after diff |
| [credentials-lookup.md](credentials-lookup.md) | 1/3a | Finding mstrUser and password from spec imports |
| [fix-rubrics.md](fix-rubrics.md) | 2 | Error pattern diagnosis, decision tree, confidence thresholds |
