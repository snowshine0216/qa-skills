---
title: Copy Selectors and Copy Groups Cross-Page (BCED-4819)
type: domain
tags: [dashboard, library, authoring, selector, regression, i18n, accessibility]
source: qa-plan-orchestrator/BCED-4819
source_files: []
created_at: 2026-05-18T10:01:13.210Z
updated_at: 2026-05-18T10:01:13.210Z
status: draft
---


BCED-4819 (Wells Fargo, target release 26.07) extends Library Web's existing single-selector / single-group copy to support copying a Selector or Group across pages and chapters. The feature exposes the new "Copy Selector" / "Copy Group" command from three distinct entry points — canvas right-click context menu, the group header menu (kebab on the group title bar), and the Layers panel right-click context menu — and must work in both free-form and responsive layouts. The clipboard payload preserves the source's targets, child visualizations, formatting, and (where applicable) selector-to-target wiring so that Paste on a different page reproduces an equivalent group/selector. The feature is authoring-only (Library Web consumption + Workstation/Dossier editor); Document mode and Library Mobile are out of scope for 26.07.

## Key Facts

- Two distinct surfaces are in scope: **Copy Selector** (single selector control) and **Copy Group** (a group container plus all nested vizzes/selectors); both must work cross-page, cross-chapter, and within the same page.
- Three entry points must each surface the new command and must be kept in sync: (1) canvas context menu on the selector/group, (2) the group header kebab/overflow menu, (3) the Layers panel context menu — regression must cover all three because they are wired through separate menu builders.
- Layout matrix: free-form layout and responsive layout behave differently for sizing/anchoring on paste — verify both. Paste into a layout type different from the source (free-form → responsive and vice versa) is an explicit edge case.
- Selector targeting on paste: a copied Selector retains its target list by object ID; if the target viz exists on the destination page, the wiring is restored, otherwise the selector pastes "unwired" and must surface no-targets state without errors.
- Group copy preserves child z-order, relative positions, formatting, and per-child target wiring; nested groups inside the copied group are supported.
- Clipboard scope: copy/paste works within the same dossier across pages and chapters. Cross-dossier copy is out of scope for 26.07 but must not crash (degrade gracefully).
- Undo/redo must restore both the paste insertion and any selector re-wiring as a single user-visible step.
- i18n: command label appears in all supported Library locales; verify menu width does not clip long translations (de-DE, ja-JP, zh-CN tested).
- Accessibility: the new menu item must be keyboard-reachable from all three entry points, expose an accessible name, and announce on screen readers; the Layers panel context menu requires Shift+F10 / context-menu key parity with right-click.
- Permissions: copy is allowed wherever edit/author is allowed on the dossier; consumer-only sessions must not see the command.
- Performance guard: copying a Group containing many nested vizzes (10+) must not block the UI thread; paste should complete under the standard authoring action budget.
- Regression risk surfaces: existing single-selector copy, existing single-viz copy, group resize/anchor logic, and Layers panel selection state — all must be re-verified because the new command shares menu plumbing.
- Out of scope for 26.07: Document (Dossier classic) mode, Library Mobile, cross-dossier paste, and copying Panel Stacks as a whole.

## Related

- [[report-editor-selectors]]
- [[browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624]]
- [[import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945]]

## Evidence

- `output/qa-plan-orchestrator/BCED-4819/context/jira_issue_BCED-4819.md` — feature title, Wells Fargo customer driver, 26.07 target release, scope of "copy a group of contents cross pages".
- `output/qa-plan-orchestrator/BCED-4819/context/confluence_design_BCED-4819.md` — design spec describing the three entry points (canvas context menu, group header menu, Layers panel context menu) and free-form vs responsive layout handling.
- `output/qa-plan-orchestrator/BCED-4819/context/figma_design_BCED-4819.md` — menu placement and label specifications for Copy Selector / Copy Group commands.
- `output/qa-plan-orchestrator/BCED-4819/context/jira_related_issues_BCED-4819.md` — related selector/group copy stories that establish regression surfaces.
- `output/qa-plan-orchestrator/BCED-4819/qa_plan_final.md` — consolidated scenario matrix covering entry-point parity, layout matrix, target-wiring preservation, undo/redo, i18n, a11y, permissions, and performance.

## Usage

(reserved for cost tracker)