---
pattern_id: xf_acl_gated_browse_parity_with_legacy_reference_surface
title: Permission/ACL-gated browse paths must match the legacy reference surface — a partial-permission case must not be more restrictive than the parity reference
applies_when: feature reimplements a browse path on a new surface for which a legacy/reference surface exists AND browsing can hit objects whose access is governed by permissions/ACLs that may differ between an object and its parent container (shortcut inside a folder the user cannot browse)
skip_if: feature has no permission/ACL-gated browse OR there is no legacy/reference surface to match against
scenario_template: "As a user with <restricted_acl_configuration> (e.g. browse permission on a shortcut/object but not on its parent container), browse to <gated_target> on the new surface. Compare the outcome against the legacy/reference surface for the identical user and target. Expectation: the new surface lets the user reach the object exactly as the reference surface does — a permission the user holds on the object is not blocked merely because they lack permission on an ancestor the reference surface does not require."
placeholders: [restricted_acl_configuration, gated_target]
acceptance_invariants: [A user who can access an object on the reference surface can access it identically on the new surface, Lacking browse permission on a parent container does not block access to a shortcut/object the user is independently permitted to browse, when the reference surface allows it, Permission-denied outcomes match the reference surface exactly — neither more nor less restrictive, The partial-permission (object-yes / parent-no) case is exercised, not only the full-permission and full-deny cases]
target_category: Shortcut Folder / ACL Browse Parity
applies_to_scenario_keywords: [acl, permission, shortcut, browse, parent folder, restricted, parity]
applies_to_feature_keywords: [object browser, tree view, folder, shortcut, bi web, report editor]
tier: domain_tagged
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

When a feature reimplements a browse path that already exists on a legacy/reference surface, the new surface must enforce permissions identically. A subtle failure mode is over-restriction: the new code requires browse permission on a parent container before it will open an object inside it, even though the user independently holds permission on that object and the reference surface lets them through. A shortcut inside a folder the user cannot browse is the canonical case — BI Web opens it, the new tree view blocks it.

## Why the QA plan typically misses it

The plan tests browse with a fully-permitted user and tends to assert parity for behavior, not for the partial-permission ACL matrix. The object-yes / parent-no case requires a specially provisioned restricted user and is rarely enumerated, so an over-restrictive ancestor check slips through.

## How to apply

Provision a user with permission on a shortcut/object but not on its parent container, browse to it on both the new surface and the reference surface, and assert the outcomes match exactly. Cover full-permit, full-deny, and the partial object-yes / parent-no case.