---
title: Modern Grid Row Sets — Outline Compact Multi-Row-Set Authoring (BCIN-3830)
type: domain
tags: [report, workstation, dashboard, authoring, save, export, api]
source: qa-plan-orchestrator/BCIN-3830
source_files: []
created_at: 2026-05-23T06:56:40.763Z
updated_at: 2026-05-23T06:56:40.763Z
status: draft
---


Modern Grid Row Sets (BCIN-3830) introduce a multi-row-set authoring surface that is hosted exclusively in the Outline Compact display mode. Each row set behaves as an independent sub-grid with its own dataset binding, filters, manipulations, formatting, and header visibility, while sharing only a vertical column stack with its peers. The feature is mutually exclusive with the older "advanced" Modern Grid column-side controls (column sets, action buttons, microcharts) and is exposed via a new two-tier Format Panel scope selector (Top Section / Bottom Section). The change ripples into the iOS client (capability-disabled with user-visible message) and into the Excel and Google Sheets plugins (which now consume an extended row-set response payload).

## Key Facts

- **Host mode is Outline Compact only.** Modern Grid row sets cannot be authored or rendered in any other Modern Grid display mode; switching display mode hides/disables the row-set affordances. Other display modes (Standard/Outline) ignore row-set definitions in the document model.
- **Mutex with advanced column controls.** Row sets and the following column-side features are mutually exclusive on the same grid: column sets, action buttons, and microcharts. Authoring entry points for those features are disabled when row sets exist (and vice versa); the UI surfaces an explicit "not available when row sets are configured" affordance.
- **Format Panel uses a two-tier scope selector.** The Format Panel exposes a Top Section / Bottom Section selector at the top tier; the lower tier then targets the individual row set within the chosen section. All format changes are scoped to the active selection — they do NOT propagate to peer row sets.
- **Per-row-set independence.** Each row set owns its own: dataset binding, filter set, manipulations (sort/limit/drill), formatting (banding, fonts, conditional formatting), and header visibility toggle. There is no implicit inheritance between row sets, even when they share columns.
- **Shared columns must stack vertically.** The only structural sharing between row sets is the column layout: row sets stack vertically and share the column axis. Horizontal/side-by-side row sets are not supported, and column widths are governed by the host grid rather than per-row-set.
- **iOS handling: disabled with message.** The iOS client does not render row-set grids. When a dossier containing row sets is opened on iOS, the visualization is replaced with a localized disabled-state message rather than partial-rendering or silently dropping row sets.
- **Excel and Google Sheets plugins consume an extended payload.** The row-set response payload is a new shape; both the Excel add-in and the Google Sheets plugin were updated to parse multi-row-set responses and emit them as separate ranges/sheets. Older plugin builds will not interpret the new payload correctly — plugin version compatibility must be checked.
- **Save semantics are per-row-set atomic.** Each row set's dirty state is tracked independently but persisted in a single atomic save of the host dossier; partial save of one row set is not supported.
- **Display-mode guardrail on document open.** If a document with row sets is opened in a non-Outline-Compact mode (e.g., via legacy link), the renderer falls back to displaying the first row set's dataset as a flat grid; row-set structure is not lost from the model but is not visualized.

## Related

- [[xf_post_save_dirty_flag_clearing_atomic_with_persistence]] — per-row-set dirty tracking still resolves via a single atomic dossier save
- [[modern_grid_display_modes]]
- [[modern_grid_column_sets_and_action_buttons]]
- [[dossier_ios_capability_gating]]
- [[excel_plugin_response_payload_contract]]
- [[google_sheets_plugin_response_payload_contract]]
- [[format_panel_scope_selector]]

## Evidence

- `knowledge/raw/qa-plan-orchestrator/BCIN-3830/` — QA plan orchestrator run output for BCIN-3830 (Modern Grid Row Sets), including scenarios for Outline Compact host-mode gating, mutex against column sets / action buttons / microcharts, Format Panel Top/Bottom Section scope, per-row-set filter and manipulation independence, iOS disabled-state messaging, and Excel + Google Sheets plugin payload consumption.
- BCIN-3830 acceptance criteria: Outline Compact as sole host mode; advanced column-control mutex; two-tier Format Panel scope; per-row-set independence with vertical shared-column stacking; iOS capability message; plugin payload shape update.

## Usage

This article documents reusable domain knowledge for future engineers working on Modern Grid row sets, Outline Compact display mode, Format Panel scoping, and the Excel/Google Sheets plugin payload contract.