# How does an unlinked escaped defect become Refine input?

Type: grilling
Status:
Blocked by: 02, 10

## Question

BCIN-9707 had no parent or `linkedIssues` row to BCIN-9016. Feature-tree JQL, Phase 1 linked-key inventory, GitHub search keys, and a feature-keyed `defects-analysis` run all miss that shape. Linking those two Jira issues is **out of this destination** (operator follow-up). This map still has to say how an unlinked escaped defect becomes Refine input, or explicitly that it cannot without an operator pointer.

[How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md) resolved **no ingest**: QPO never reads a DA report, so there is no report-path into Refine. This ticket is **discovery** when Jira tree membership is empty — operator-passed **defect key** (or equivalent QPO pointer), QPO searches recent defects by text/component (if so, fail-closed bounds), or unlinked defects are out of scope until someone links them. Do not scrape Jira for “similar” bugs as silent evidence. Do not smuggle a DA report path back in.

## Comments
