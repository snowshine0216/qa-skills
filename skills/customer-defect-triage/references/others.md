# Others scope verdicts

The live dashboard includes a separate **Others** section for admitted BI customer
issues with stored **Out of scope** or **Needs scope review** assessments. Each row
shows the Jira link, summary, original issue type, and evidence-based scope reason.
Project and search filters apply to this section. Ownership uncertainty is not a
technical root-cause conclusion, and a Story remains an enhancement.

Others does not contribute to active triage summaries, QE proposals, or assignment
controls. The existing **Other tickets** grouping continues to hold in-scope
non-attention rows. Scheduled or previously processed managed issues, and managed
BI issues with no authorized roster candidate, do not become Others for those
reasons. Jira BI identity and the existing roster restrictions remain authoritative.

The hourly refresh uses the same persisted scope assessment for the dashboard and
outgoing Teams notice. Notices contain no people tags, mention entities, or QE
suggestions, including mention-shaped text copied from Jira. They use the existing
TEAMS_WEBHOOK_URL configuration and do not read inbound channel messages.

A missing initial projection establishes a silent baseline. An existing empty
projection permits notices for new Others issues. Unchanged assessments do not
repeat because a refresh clock or source revision changed. Material ownership
changes produce the current verdict; an obsolete failed notice is replaced.
Basic scope delivery state and receipts are durably retained at
runtime/hours/scope-notices.json; failed deliveries retry on the next successful
refresh, and delivered notices are deduplicated. Managed transitions return to
normal operational eligibility and its existing notification controls.

Historical source seals and the separate Customer Defect Trends population are
unchanged. These local fixture checks do not authorize production activation,
live notifications, Jira mutations, or release.
