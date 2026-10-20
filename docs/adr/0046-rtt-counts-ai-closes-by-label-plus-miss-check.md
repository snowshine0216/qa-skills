# RTT counts AI closes, found through the `ai-fix-confirmation` label plus a daily miss check

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).
Supersedes: the "supplied, unqualified" rtt-eligible source and the FC-store participation intents (#986 R11).

RTT now means one thing: defects that an AI agent closed after confirming the fix, under the owner's Jira account. Because the AI acts as the owner, neither the transition author nor the comment author can tell it apart from the owner. So the AI adds the Jira label `ai-fix-confirmation` in the same write that closes the defect (D4, D5). Every AI close counts, whatever the resolution, including not-reproducible closes (D6). Separately, a read-only miss-check query lists Done defects the owner's account transitioned that don't carry the label, and the owner says yes or no in the daily batch. No label is ever added after the fact: the four 10-20 closes are counted through the batch only (D7).

**Considered options:** match the comment text "Verified fixed on…" (rejected: free text, not a durable marker); qa-progress's own label writer (rejected: it stays disabled, because the close step already writes to Jira); backfilling labels (rejected, D7).
**Consequences:** the close step in Jira Bot gains one label write. qa-progress's `labels` operation, the participation intents, the FC-store import and the `rtt-eligible` source are retired.
