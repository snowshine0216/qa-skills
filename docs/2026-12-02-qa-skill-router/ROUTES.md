# QA workflow routing rules

Design examples for `qa-workflow`. Users can type these phrases in ordinary chat or after invoking the router. The [canonical routing reference](../../skills/qa-workflow/references/routes.md) governs entry. The skill linked in each row supplies its exact inputs, prerequisites, and approvals.

## How to match requests

1. Treat an explicit skill name or a router verb as the strongest signal. Otherwise match the requested action, the target, and the desired result together. For example, a Jira key can identify a feature plan, customer investigation, RCA, or fix verification.
2. A direct request such as “create a test plan for BCIN-1234” can start an explicitly opted-in entry as described below. A question such as “how do I create a test plan?”, a quoted example, or a status report such as “Jenkins is red” gets guidance. Use the current user's request as the source of intent.
3. Resolve the target from a supplied key, URL, plan, or run reference, including a unique reference from this conversation. Consult canonical artifacts when a feature key needs resolving to a plan or run. Ask for the specific missing input when multiple candidates match. Carry resolved references and the user's original constraints into the selected skill.
4. For a resume request, use the saved run and its current phase. Check the prerequisites of each requested step in a multi-step request. For example, “plan and run” may draft the plan and then wait at the skill's approval checkpoint.
5. Apply each row's entry rule. An owner decision, external publication, or other gated action requires the selected skill's own approval. When the host cannot run an entry while respecting that contract, give the exact direct invocation.

## Primary routes

| Router verb | Example requests | Skill and proposed entry rule |
|---|---|---|
| `plan` | “Create a QA plan for BCIN-1234”, “Create a test plan for BCIN-1234”, “Continue the QA plan for BCIN-1234” | [qa-test-plan](../../skills/qa-test-plan/SKILL.md). A direct request with a feature key can start or resume planning. The owner opens the detailed stage and separately approves the completed plan. |
| `run` | “Execute tests for BCIN-1234”, “Run the approved test plan”, “Resume run 20261202T100000Z” | [qa-test-run](../../skills/qa-test-run/SKILL.md). Resolve the feature and approved plan or existing run. The selected workflow checks approval and owns findings and any follow-up gates. |
| `explore` | “Do exploratory tests for BCIN-1234”, “Explore the report editor after this run” | [qa-test-explore](../../skills/qa-test-explore/SKILL.md). Resolve one relevant completed QA run or an explicit environment and report IDs. Start with the existing dry run. The live route is limited to supported report-editor targets and must pass the skill's environment and account checks. |
| `summary` | “Create a QA summary for BCIN-1234”, “Summarize the QA results for this feature” | [qa-summary](../../skills/qa-summary/SKILL.md). Resolve the feature, plan input, and Confluence destination configuration. Verify it can consume the canonical plan through `PLANNER_PLAN_PATH` as part of wiring this route. Draft and review through the existing workflow. Confluence publishing requires the skill's approval, and Feishu notification follows the approved publish flow. |
| `customer-issue` | “Analyze customer issue BCFR-1234”, “Investigate the customer's reproduction in this ticket” | [customer-defect-analysis](../../skills/customer-defect-analysis/SKILL.md). Resolve one customer Jira ticket. Start intake, then let the skill choose enhancement review or defect investigation. Posting the drafted Jira comment requires human approval. |
| `scorecard` | “Start the scorecard”, “Show the QA harness scorecard”, “Refresh the scorecard” | [harness-scorecard](../../skills/harness-scorecard/SKILL.md). “Start/open dashboard” → loopback `serve`. “Show status” → `status`. “Refresh/collect” → `collect`. Preserve explicit filters. LAN access, scheduling, corrections, and Jira labels use the skill's explicit operator actions. |
| `author-automation` | “Create new WDIO automation for BCIN-1234”, “Automate the selected cases in this QA run” | [qa-wdio-author](../../skills/qa-wdio-author/SKILL.md). Resolve the feature, supplied QA plan or eligible QA run, and automation user through the existing skill. Carry the verbatim request. Enter intake and planning, then wait for approval of the automation contract before authoring. A generic request to “create an automation” may need clarification about whether the user means a WDIO test. |
| `fix-automation` | “Fix the failing LibraryHomePage_WDIO Jenkins job”, “Fix automation-review case X from run Y” | [qa-wdio-fix-jobs](../../skills/qa-wdio-fix-jobs/SKILL.md) for named failed jobs or job URLs. The current skill requires the human to name it and start from a web-dossier session. Provide that direct invocation. An existing review case takes the [automation-review](../../skills/automation-review/SKILL.md) case workflow, whose fix action requires its own approval. |
| `review-automation` | “Review the reporteditor Jenkins failures”, “Classify the latest failed WDIO jobs” | [automation-review](../../skills/automation-review/SKILL.md). Resolve the Jenkins view or configured profile and use its human-invoked review entry. File, hand-check, and fix actions follow the review's existing case and approval rules. |

The first seven rows propose natural-language entry for the named operation once the selected skill opts in and the host test verifies the handoff. The last two rows honor the current human-invoked contracts. For a request like “the tests are failing,” ask whether the user wants review of a Jenkins round, repair of a named WDIO job, or investigation of a product defect. Route application bugs according to the requested QA outcome.

## Other QA workflows and operations

These matches surface the existing skill and its direct invocation. The repository contains some skills outside a given host's discovery links. In that case, use the skill's documented repository entry point.

| Requested outcome | Existing skill | Routing cue and input |
|---|---|---|
| Ingest or reconcile the customer defect backlog | [customer-defect-triage](../../skills/customer-defect-triage/SKILL.md) | Board, queue, or lifecycle population. Use its current stage and evidence requirements. |
| Validate a Ready For Validation fix | [defect-verify](../../skills/defect-verify/SKILL.md) | Issue key or explicit verify queue. Use its direct mode selection. Its auto mode can write Jira comments, mentions, and labels, and can close qualifying passed issues. |
| Check whether a merged fix is present in a build | [build-inclusion](../../skills/build-inclusion/SKILL.md) | Merged PR URL(s) plus target environment, build, or app. Use the check operation. An upgrade takes its own explicit request and gate. |
| Persist a supplied fix-confirmation evidence bundle | [fix-confirmation](../../skills/fix-confirmation/SKILL.md) | Exact-target bundle and supplied observations. Use its manual CLI and review record. |
| Produce a defect risk report | [defects-analysis](../../skills/defects-analysis/SKILL.md) | Issue, feature, epic, JQL, or release, with a risk-report deliverable. |
| Produce a defect-specific testing plan or FC risk analysis | [single-defects-analysis](../../skills/single-defects-analysis/SKILL.md) | One defect key or Jira URL, with a defect-specific test plan or risk-scoring deliverable. |
| Write an RCA document | [rca](../../skills/rca/SKILL.md) | One defect key or Jira URL, with an RCA document as the deliverable. For live customer reproduction and investigation, use the customer-issue route. |
| Run locale validation | [locale-test](../../skills/locale-test/SKILL.md) | Library locale, scenario, or configured locale suite. |
| Run the OCU cross-surface sanity suite | [ocu-sanity-test](../../skills/ocu-sanity-test/SKILL.md) | OCU sanity or signed-in Library, BI Web, and Mobile Server smoke. Check the configured endpoints and accounts. |
| Install, upgrade, or inspect a Library mobile app | [mobile-app](../../skills/mobile-app/SKILL.md) | iOS simulator or Android emulator/device, app build or branch, and requested operation. |
| Provision Library users for language testing | [library-language-users](../../skills/library-language-users/SKILL.md) | Library environment and requested language users under the configured admin account. |
| Diagnose a single-node k3s environment | [k3s-env](../../skills/k3s-env/SKILL.md) | Single-node host and readiness, kubeconfig, or certificate symptom. |
| Operate an EKS Anywhere environment | [eks-env](../../skills/eks-env/SKILL.md) | EKS environment alias and the requested operation. Ask which environment type when the target could be either k3s or EKS. |
| Conduct an employee review | [employee-review](../../skills/employee-review/SKILL.md) | Use the individual skill directly for Workday review from the relevant session. |

## Supporting skills

Use the native skill when that operation is the request itself. Inside a larger QA workflow, the selected workflow chooses its supporting skills.

| Skill | Route when the request is specifically about |
|---|---|
| [strategy-test](../../skills/strategy-test/SKILL.md) | How to perform an ad hoc browser task in Strategy Library, Webstation, or BI Web without a feature QA run. |
| [strategy-object-inventory](../../skills/strategy-object-inventory/SKILL.md) | Finding or recording reusable Strategy test objects in an environment. Use query for lookup. |
| [strategy-knowledge](../../skills/strategy-knowledge/SKILL.md) | Looking up internal product or QA knowledge and prior workflows. |
| [playwright-cli](../../skills/playwright-cli/SKILL.md) | A browser task using Playwright CLI. |
| [agent-browser](../../skills/agent-browser/SKILL.md) | A browser task using agent-browser. |
| [jenkins](../../skills/jenkins/SKILL.md) | Checking a job or build, fetching a console, or an explicitly requested CI action. |
| [jira-cli](../../skills/jira-cli/SKILL.md) | Direct Jira reads or a specifically requested Jira operation. |
| [confluence](../../skills/confluence/SKILL.md) | Publishing Markdown to Confluence when publication itself is the requested operation. |
| [github](../../skills/github/SKILL.md) | Direct GitHub PR, issue, or CI operations. |
