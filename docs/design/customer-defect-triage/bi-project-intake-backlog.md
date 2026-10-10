# BI customer intake ticket breakdown

Status: approved and published. The user replied `approve` to the four-ticket
breakdown. All tickets are open, unassigned and labelled `ready-for-agent`.
Parent requirements: [spec #915](https://github.com/xuyin_mstr/qa-skills/issues/915).
The parent body was reread, matched the local specification, had no comments and
no existing sub-issues at drafting time. Scope and workflow/browser test boundaries
remain accepted; ticket granularity and dependency edges are now approved.

## Published frontier

| Ticket | Title | Blocked by | Complete visible behavior |
| --- | --- | --- | --- |
| [#916](https://github.com/xuyin_mstr/qa-skills/issues/916) (T1) | BI customer Defects through normal triage | None | Jira discovery → shared verdict/persistence → normal triage → existing eligible attention output, without new QE authority. |
| [#917](https://github.com/xuyin_mstr/qa-skills/issues/917) (T2) | BI customer enhancement Stories and safe analysis | #916 | Customer Stories through the same workflow, preserving enhancement identity in dashboard/cards and individual analysis. |
| [#918](https://github.com/xuyin_mstr/qa-skills/issues/918) (T3) | Others scope verdicts without people tags | #916 | Outside/unclear customer records → Others dashboard section → actual untagged Teams notice with the same short verdict. |
| [#919](https://github.com/xuyin_mstr/qa-skills/issues/919) (T4) | Reliable BI scope, closure and delivery reconciliation | #917, #918 | Both issue types across ownership changes, closure/customer-evidence removal, durable notification retries and complete integrated acceptance. |

T1 (#916) is the current ready frontier. T2 and T3 can proceed in
parallel in separate owned worker checkouts; their common record/type/verdict
interface is established by T1. T3 does not require Story admission because it
handles any already-admitted record and has a complete BI Defect journey. T4
requires both admission types and the real Others behavior. Its dependency on T1
is transitive, so no redundant direct edge is proposed.

The thin refresh-orchestration prefactor, if necessary, is the first TDD substep
inside T1 with unchanged legacy behavior. No standalone horizontal refactor or
QA-only ticket is proposed. Each slice retains existing cursor, last-known-good,
and delivery guarantees; T4 adds the combined multi-refresh behavior and final
whole-feature evidence.

## Published issue bodies

- [T1](bi-project-intake-tickets/01-bi-customer-defects.md)
- [T2](bi-project-intake-tickets/02-bi-customer-enhancements.md)
- [T3](bi-project-intake-tickets/03-others-verdicts.md)
- [T4](bi-project-intake-tickets/04-bi-reconciliation.md)

The local bodies match their published issues. References use real issue
identifiers. Native parent/sub-issue relationships and all four native blocking
edges were created and read back; dependent issue bodies omit redundant Blocked
by sections. The parent issue's body, title, labels and state were verified
unchanged, and no comments were added to it.

## Spec coverage

User stories use their parent-spec numbering. T4's combined acceptance covers the
complete parent matrix; focused behavior ownership below keeps each slice narrow.

| Ticket | Primary user-story coverage |
| --- | --- |
| T1 | 1–4, 6–7, 9–11, 16–18, 33–34 |
| T2 | 8, 15, 31–32 |
| T3 | 12–14, 19–25, 30 |
| T4 | 5, 26–29; combined replay of all parent acceptance cases |

The approved highest test boundary is the real refresh workflow through durable
projection and queued/final Teams payloads, using existing boundary substitutes
and temporary state. Browser coverage is attached to each changed UI flow and
completed as a multi-refresh desktop/mobile journey in T4. Strong QE/assignee/CSS
fixtures must prove both empty Teams mention entities and no generated people
tags on every Others path, including updates/retries.

## Draft validation

- Four separate tracker-template issue bodies have 51 executable acceptance
  checkboxes in total and no implementation file paths or code snippets.
- The graph is acyclic with only the genuine edges T1→T2, T1→T3, T2→T4 and
  T3→T4. Every one of the parent spec's 34 user stories has a primary slice.
- Local draft references and whitespace checks passed. This is ticket-draft
  validation, not execution of the feature's future tests.
- A bounded planning review confirmed the vertical slices and edges. Its two
  clarifications are reflected in T1: preserve all three verdicts from a broad
  open-customer scan, and test complete pagination/duplicate-key deduplication.

## Publication verification

- All four issues are native children of #915, with the approved dependency graph
  and no extra blockers. #916 alone is currently ready to start.
- Issue titles, bodies, open state and `ready-for-agent` labels were read back and
  checked. Local body hashes match the durable publication ledger.
- Durable publication record:
  [publication.json](/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/bi-project-intake/runs/20261010-ticket-publication/ledger/publication.json).
- Implementation has not started. No Jira writes or live Teams campaign notices
  were sent as part of ticket publication.

## Resume

- Current branch/check-out retains the accepted discovery/spec documentation.
- Scope, examples, test boundaries, ticket granularity and dependencies are
  accepted. No repeated product-scope or ticket-breakdown interview is required.
- Next implementation route: explicitly invoked
  `$mattpocock-skills:implement-spec` for #915 and its full linked approved backlog.
  Start with #916; after integration release #917 and #918, then #919. Ticket
  drafting/publication alone does not activate production or invoke Ship.
