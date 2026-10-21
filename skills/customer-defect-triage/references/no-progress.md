# Confirmed responsible QE no-progress view

Open the operational service at `/?view=no-progress`. The service retains a complete projection as a content-addressed snapshot, displays its as-of instant, and pins that snapshot in the URL. This is a read-only view: expanding groups, searching, and paging never changes Jira or sends notifications.

Only a confirmed current Jira assignee found in the verified live QE identity directory supplies a responsible QE. Proposals, project notification leads, previous processors, and pending assignment targets do not. Support, unknown, and missing assignees appear under **QE not assigned**, with their available current-assignee details preserved.

Membership uses the existing lifecycle meaningful-progress clock at the snapshot's instant: at least fourteen times twenty-four hours, including weekends. A new lifecycle entry, meaningful progress, closure, or triage exit recovers the state. Cosmetic activity does not. In-scope BI issues participate; Others do not. The live tab's no-progress count uses the same predicate. The older comment-age evidence remains a separate source DTO and does not control this view.

Groups start collapsed. Expand one owner at a time; the selected owner remains in the URL. Search uses a case-insensitive substring of the issue key and summary. Each group shows its full count, longest inactivity, matching count, and 25-row pages ordered by longest inactivity and issue-key tiebreaker. Jira links open the issue directly. Keyboard activation preserves focus on the group control.

A link uses `view=no-progress`, `responsibleQe=<stable Jira account ID>` (or `unassigned`), and `snapshot=<64 lowercase hexadecimal characters>`. Optional `q` and `page` survive paging. The broad `qe` selector continues to serve the other operational views; it is not the confirmed-owner selector.

The service stores immutable snapshots below `<service-output>/snapshots/no-progress/v1/`. Normal service startup resolves the existing canonical Customer Defect Triage output root; `--output-dir` injects isolated fixture storage. A malformed, unreadable, missing, or no-longer-retained token displays **Snapshot unavailable**. It never silently substitutes a newer population. “Open latest complete snapshot” deliberately starts a new snapshot journey.

The hourly reader requires a successful complete publication with valid as-of time, unique issue identities, and usable lifecycle clocks for active rows. Historical links retain their original as-of instant, owners, rows, and ages; they do not claim current freshness. No scheduler, reminder preference, or delivery behavior is introduced here.
