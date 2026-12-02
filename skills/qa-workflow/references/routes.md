# QA workflow routes

## Match rules

1. Prefer an explicit skill name or router verb. Otherwise match the requested
   action, target, and deliverable together.
2. Informational questions, quotations, status reports, and ambiguous targets
   are guidance-only. A polite action request remains actionable even when it
   ends in a question mark.
3. Resolve keys, URLs, plans, runs, environments, reports, and jobs from the
   request or a unique reference in the conversation. Ask for a missing value
   when more than one candidate remains.
4. Resume saved work at its current phase. In a multi-step request, stop at each
   selected skill's approval gate.
5. Never treat routing as approval. The child workflow owns prerequisites,
   permissions, approvals, metrics, artifacts, and external effects.

Resolve the physical router path before resolving a sibling skill. If a child
is absent from the host registry, read it from the owning repository's
`skills/<name>/SKILL.md`. Give its executable entry when it has one. For a
doc-only skill, give the canonical file and its relevant documented invocation,
never the placeholder `echo` command.

## Opted-in handoffs

These seven routes may enter the child workflow after a direct user action
request. Read the selected relative skill link from this reference, then require its
`## QA workflow entry` section before following it.

| Verb | Example request | Canonical skill | Required input and first boundary |
|---|---|---|---|
| `plan` | Create a QA plan or test plan for BCIN-1234 | [qa-test-plan](../../qa-test-plan/SKILL.md) | Feature key. Planning stops at its owner gates. |
| `run` | Execute the approved tests for BCIN-1234 | [qa-test-run](../../qa-test-run/SKILL.md) | Feature key, approved plan, or existing run. The child checks approval. |
| `explore` | Do exploratory tests after this run | [qa-test-explore](../../qa-test-explore/SKILL.md) | One completed QA run, or supported environment and report IDs. Begin with dry run. |
| `summary` | Create a QA summary for BCIN-1234 | [qa-summary](../../qa-summary/SKILL.md) | Feature, plan, and configured Confluence target. Publishing stays approval-gated. |
| `customer-issue` | Analyze customer issue BCFR-1234 | [customer-defect-analysis](../../customer-defect-analysis/SKILL.md) | One customer Jira issue. Jira posting stays approval-gated. |
| `scorecard` | Start, show, or refresh the QA scorecard | [harness-scorecard](../../harness-scorecard/SKILL.md) | Start/open uses loopback `serve`, show uses `status`, refresh uses `collect`. |
| `author-automation` | Create WDIO automation from this plan | [qa-wdio-author](../../qa-wdio-author/SKILL.md) | Feature, QA plan or eligible run, and automation user. The child resolves environment. Contract approval precedes authoring. |

## Direct-only automation routes

| Alias | Target | Direct-only route |
|---|---|---|
| `review-automation` | Configured Jenkins view or profile | Invoke [automation-review](../../automation-review/SKILL.md) and preserve its review stages. |
| `fix-automation` | Named Jenkins job or URL | Invoke [qa-wdio-fix-jobs](../../qa-wdio-fix-jobs/SKILL.md) from a web-dossier session. |
| `fix-automation` | Existing automation-review case and run | Invoke [automation-review](../../automation-review/SKILL.md) and use its approved case fix path. |

- [automation-review](../../automation-review/SKILL.md). `automation-review` remains direct-only.
  Use `$automation-review ...` in Codex or `/automation-review ...` in Claude
  Code and Copilot CLI for a configured Jenkins view or profile. Its hand-check,
  ticket, and fix actions keep their case approvals.
- [qa-wdio-fix-jobs](../../qa-wdio-fix-jobs/SKILL.md). `qa-wdio-fix-jobs` remains direct-only.
  From a web-dossier session, use `$qa-wdio-fix-jobs` in Codex or
  `/qa-wdio-fix-jobs` in Claude Code and Copilot CLI with named jobs or URLs.

"Jenkins is red" is guidance-only. Ask whether the user wants a review of a
configured view, repair of named WDIO jobs, or investigation of a product issue.

## Other workflows

| Requested outcome | Skill and input |
|---|---|
| Ingest or reconcile the customer defect backlog | [customer-defect-triage](../../customer-defect-triage/SKILL.md), using its governed stage and evidence entry. |
| Validate a Ready For Validation fix | [defect-verify](../../defect-verify/SKILL.md), with an issue key or explicit queue and mode. |
| Check whether a merged fix reached a build | [build-inclusion](../../build-inclusion/SKILL.md), with PR URLs and a target environment, container, or app. |
| Persist supplied fix-confirmation observations | [fix-confirmation](../../fix-confirmation/SKILL.md), with an exact-target evidence bundle. |
| Produce a defect risk report | [defects-analysis](../../defects-analysis/SKILL.md), with an issue, feature, epic, JQL, or release. |
| Produce a single-defect testing plan or FC risk score | [single-defects-analysis](../../single-defects-analysis/SKILL.md), with one defect key or Jira URL. |
| Write an RCA document | [rca](../../rca/SKILL.md), with one defect key or Jira URL. |
| Validate locales | [locale-test](../../locale-test/SKILL.md), with a locale or configured suite. |
| Run cross-surface OCU sanity | [ocu-sanity-test](../../ocu-sanity-test/SKILL.md), with configured Library, BI Web, Mobile Server, and accounts. |
| Install, upgrade, or inspect a Library mobile app | [mobile-app](../../mobile-app/SKILL.md), with platform, device, build or branch, and operation. |
| Provision Library language users | [library-language-users](../../library-language-users/SKILL.md), with environment and requested languages. |
| Diagnose a single-node k3s host | [k3s-env](../../k3s-env/SKILL.md), with host and readiness, kubeconfig, or certificate symptom. |
| Operate an EKS Anywhere environment | [eks-env](../../eks-env/SKILL.md), with environment alias and operation. |
| Conduct an employee review | [employee-review](../../employee-review/SKILL.md), from its required Workday session. |

## Supporting operations

The selected workflow may choose these itself. Route directly when the operation
is the user's requested outcome.

| Operation | Skill |
|---|---|
| Ad hoc Strategy Library, Webstation, or BI Web browser guidance | [strategy-test](../../strategy-test/SKILL.md) |
| Find or record reusable Strategy test objects | [strategy-object-inventory](../../strategy-object-inventory/SKILL.md) |
| Search internal QA knowledge | [strategy-knowledge](../../strategy-knowledge/SKILL.md) |
| Automate a browser task with Playwright CLI | [playwright-cli](../../playwright-cli/SKILL.md) |
| Automate a browser task with agent-browser | [agent-browser](../../agent-browser/SKILL.md) |
| Read a Jenkins job, build, or console | [jenkins](../../jenkins/SKILL.md) |
| Perform a direct Jira operation | [jira-cli](../../jira-cli/SKILL.md) |
| Publish Markdown to Confluence | [confluence](../../confluence/SKILL.md) |
| Perform a direct GitHub operation | [github](../../github/SKILL.md) |
