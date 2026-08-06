# Design evidence: BCIN-8194 — Snapshot subscriptions with optional email notification

Source: Confluence page **BCIN-8194; Allow to create snapshot subscriptions with the option to enable or disable email notifications** (ID 6479348189, TPAC), fetched with `confluence read 6479348189 --format markdown` on 2026-08-04. The returned Markdown was checked for collapsed `*wide<width>` code-render tokens; none were present.

## §1. Introduction

The design moves the snapshot option from Format to Type, adds an option to create Snapshot subscriptions with email notification enabled or disabled, shows Snapshot in the subscription list, permits switching a subscription between Email and Snapshot, and adds Snapshot-related list filtering. The design-assumption/scope line contains no additional requirements.

## §2. Prerequisite

### §2.1 Components Ownership

The page provides a component-ownership placeholder only.

### §2.2 Support

The supported deployment list is VMWare internal testing/container, MEP OnPrem, MCE VM, MCE container, CMC container, and MCG FedRAMP container.

### §2.3 Branching

Engineering work is to use a development branch before trunk merge.

### §2.4 Feature Flag

The design calls for feature flags to control functions/code; it does not name a concrete flag or activation rule.

## §3. Design

The page labels §3 as guidance to track critical/important components. Its detailed implementation scope is Web Library and Android; the iOS section contains no feature behavior.

### §3.1.1 Web Library

Web Library adds Snapshot as a UI-level specialization of Email delivery. The intended surfaces are creation, list/filtering, and editing. Snapshot selection is maintained as UI state, while persisted delivery mode remains Email.

#### §3.1.1.1 Create Subscription

Opening the create/edit dialog derives `isSnapshotType` from Email delivery plus either Snapshot format or `email.sendContentAs = LibrarySnapshot`; the reducer state includes `fileLocationFromType: undefined` and `isSnapshotType: false`. A `SET_SNAPSHOT_TYPE` action and `selectIsSnapshotType` selector manage this UI-only state.

The delivery-type selector presents Email and Snapshot. When editing an existing Email subscription, it restricts the choices to those two; otherwise FTP and File remain available but are disabled according to their respective schedule privileges. Selecting Snapshot persists delivery as Email, deletes the obsolete `notificationEnabled` flag, preserves/changes recipients according to the delivery mode, and synchronizes the format.

For a Snapshot, content personalization keeps the bookmark section only and hides the other personalization controls. Snapshot format becomes available only when both the feature gate predicate and Snapshot delivery state are true. `EmailDeliverySettings.notSendEmail` is the new persisted setting: its toggle is enabled when `notSendEmail !== true`; toggling on removes the field and toggling off writes `true`. The toggle renders in delivery settings only for Snapshot type, while standard send options are hidden when the format is Snapshot.

#### §3.1.1.2 Subscription List

The list maps Snapshot to its own display label and includes it in both filter arrays. Stored Email subscriptions whose `email.sendContentAs` is Snapshot are normalized to `DeliveryMode.SNAPSHOT`, allowing display and filtering as Snapshot. The search-filter model adds option code `SNAPSHOT: 10`, maps it to the Snapshot descriptor and delivery mode, and places it after Email in filter items.

#### §3.1.1.3 Edit Subscription

The edit dialog repeats Snapshot detection from stored Email + format/send-content-as state. Non-Email subscriptions and Document content lock delivery-type changes; existing Email subscriptions may move only between Email and Snapshot. Entering Snapshot forces Snapshot format; leaving Snapshot for Email chooses the first available non-Snapshot format. The Snapshot email-notification toggle follows `isSnapshotType` in edit mode.

### §3.1.2 Android

When creating a Snapshot-format subscription, Android shows Email Notification and Note if the user has email privilege and hides both otherwise. Email Notification requires Library server version 26.08 or later; if it is disabled, Note is hidden. In the subscription list and view dialog, Snapshot-format entries display as Snapshot rather than Email. The sort/filter UI adds Snapshot under Email and filters Snapshot-format entries when selected. The stated implementation classes are `CreateSubscriptionView`, `SubscriptionRequestBody`, and `SubscriptionSortFilterHelper`.

### §3.1.3 iOS

No iOS feature details are specified.

### §3.2 Shared Components Design

The page says existing RC components are reused and new shared components are created, without a component inventory or interaction contract.

### §3.3 Non-functional Requirements

Security, performance/stability, accessibility, application-feature, embedding SDK, internationalization, OSCAR, and Pendo headings are present as review placeholders. The only concrete statement is that frontend features should be reviewed for Pendo.

## §4. API Design

A new `notSendEmail` flag is added to the POST subscription API; all other parts remain unchanged. The supplied `POST /MicroStrategyLibrary/api/subscriptions` payload demonstrates a Snapshot delivery stored as `mode: "EMAIL"`, `sendContentAs: "library_snapshot"`, and `notSendEmail: true`.

## §5. Testing

### §5.1 Testing Suggestions

The section is a placeholder and contains no test suggestions.

### §5.2 Unit Test & Automation

The section is a placeholder and contains no unit/automation cases.

## §6. Discussion

The page provides only a prompt to list design decisions; no decisions are recorded.
