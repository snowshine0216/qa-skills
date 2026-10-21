# Individual defect alert project leads

Eligible individual Defect attention alerts use the project lead for the Jira
project key, regardless of the current CSS contact or assignee. BCVE, BCDA and
BCFR route to yaoli (`yaolli`); BCED, BCIN and BCSA route to Shuai (`sxiong`).
An accepted QE proposal may add a second mention. Duplicate account identities
appear once, and a conflicting CSS alias does not add another CSS lead.

The mention directory must validate before a mapped-project alert is sent. An
optional approval, when present, must be approved for the current directory
version; an absent approval remains permitted by the existing control. If the
required lead cannot be resolved, refresh records a failed, retryable outbox
attempt and withholds the card; it does not count as a successful untagged
delivery.

This routing is limited to eligible individual Defect cards. It does not change
source eligibility, QE assignment or ownership, unmapped projects such as QAC,
or BI's existing assignee-derived scope-notice behavior. Scheduled reminders
and their detail cards remain mention-free.
