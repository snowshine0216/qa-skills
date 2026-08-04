---
title: Subscription Delivery and Content-Type Collapse Decisions
type: domain
tags: [library, test]
source: qa-plan-orchestrator/BCIN-8194
created_at: 2026-07-31
updated_at: 2026-08-04T12:13:38.082Z
status: reviewed
---


BCIN-8194 records two reusable value-equivalence decisions: retain separate FTP and File coverage when their shared disabled-state implementation is insufficient to establish equivalence, while Report and Dashboard may share coverage only for their evidenced default-selection and bookmark-section behavior. Document remains outside the latter collapse because it follows a Snapshot path.

## Key Facts

- **Delivery selector:** `subscription-delivery-type-selector-options:unaffected-sibling-delivery-option` was **rejected** by xuyin on 2026-07-31T06:18:47.543Z.
  - The proposal would have folded File into representative FTP because both use `disabled: !hasWebScheduleXPrivilege`; File's relative array position changed only when Snapshot was inserted.
  - A shared disabled-state code path is not, by itself, sufficient to remove File from coverage.
- **History List content type:** `history-list-content-type-library:content-type-bookmark-path` was **accepted** by xuyin on 2026-08-04T07:27:37.840Z.
  - Fold Dashboard into representative Report only for the shared Email/Excel default-selection and bookmark-section behavior.
  - Keep Document separate: its default path diverges to Snapshot, so the acceptance does not apply to Document or unrelated content-type behavior.

## Related

- [[collapse-history-list-content-type-library-content-type-bookmark-path]]
- [[snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194]]
- [[capability-matrix-microstrategy-web-history-list-subscript-44e7bd64]]

## Evidence

- CT10 — FTP and File shared disabled-state path cited by the rejected delivery-selector proposal.
- PR-23950 — frozen traceability for the Dashboard, Report, and Document boundary and the Dashboard-to-Report shared default-selection path.
- CT14 — independently groups Dashboard and Report on the same bookmark-section path.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0