| Gate from shared reader | Dispatch | Repeat / skip rule |
| --- | --- | --- |
| `isPlanApproved(await readPlan(featureDir))`; fresh human run request or plan change | QA-Test Bot | Do not repeat unchanged completed work; wait on in-flight/paused runs |
| `approvedAutomationRows(await readRun(runDir), { actionableOnly: true })` | QA-Automation-Author Bot | Nonblank Spec is complete; dispatch eligible rows only |
| `realDefectRows(await readRun(runDir), { actionableOnly: true })` | Jira Bot | Nonblank Jira is complete; dispatch eligible rows only |

Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine); name the active engine in every dispatch report.
