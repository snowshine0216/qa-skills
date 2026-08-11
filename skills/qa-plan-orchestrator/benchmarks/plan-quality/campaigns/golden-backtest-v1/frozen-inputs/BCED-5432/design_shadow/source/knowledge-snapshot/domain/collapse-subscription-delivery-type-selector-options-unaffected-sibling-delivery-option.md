---
type: domain
title: "Collapse decision: subscription-delivery-type-selector-options:unaffected-sibling-delivery-option — REJECTED"
status: reviewed
created_at: 2026-07-31
source: qa-plan-orchestrator BCIN-8194 phase2.5 collapse gate
applies_to_keywords: [subscription-delivery-type-selector-options, unaffected-sibling-delivery-option, collapse, equivalence, value equivalence, FTP, File]
tags: [test]
updated_at: 2026-08-01T01:17:51.502Z
---


## Decision

`subscription-delivery-type-selector-options:unaffected-sibling-delivery-option` was **REJECTED** by xuyin on 2026-07-31T06:18:47.543Z.

## Rationale

(no rationale recorded)

## What was proposed

Fold the following into representative **"FTP"**:

- "File" — Shares the identical `disabled: !hasWebScheduleXPrivilege` code path as FTP; only its relative array position shifted because Snapshot was inserted ahead of it — same code path, not touched by this feature's logic (evidence: CT10)

## Evidence cited

(none recorded)
