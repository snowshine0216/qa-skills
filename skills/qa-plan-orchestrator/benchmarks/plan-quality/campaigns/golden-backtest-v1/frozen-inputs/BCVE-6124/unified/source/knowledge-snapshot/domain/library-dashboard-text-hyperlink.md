---
type: domain
title: "Library dashboard Text/Rich-Text widgets: make text clickable via the Edit Link context menu"
status: published
created_at: 2026-07-25
source: "qa-browser-test BCDA-10101 scenario-30 (product-owner confirmed re-run)"
applies_to_keywords: [dashboard, text, rich text, hyperlink, edit link, url, clickable, link, folder url, library, authoring, consumption]
tags: [library, dashboard-authoring, hyperlink, consumption]
---

## Fact

In MicroStrategy Library (verified build 26.07), a dashboard **Text** or **Rich Text**
widget is made into a clickable hyperlink through the widget's **right-click context menu
→ "Edit Link..."** — **not** by pasting or typing a raw URL into the text body (a raw URL
stays inert plain text).

This corrects an earlier incorrect finding that claimed Text/Rich-Text widgets have "no
insert-link affordance." That claim only ever probed plain-text paste and the Format pane;
it never opened the context menu, so it was wrong.

## How to configure (authoring)

1. Select the Text (or Rich Text) widget and give it display text.
2. **Right-click** the widget → choose **"Edit Link..."**
   (the context menu lists: `Format`, `Copy Formatting`, `Paste Formatting`, `Edit Link...`).
3. In the **Edit Link** dialog, set the **URL** field (placeholder `http://`) to the target
   URL. The dialog also exposes **Tooltip** (placeholder "Hyperlink") and **"Open in new
   tab"** (default **ON**).
4. **Save** the dialog, then **Save** the dashboard.

The link **persists across editor reloads** (re-opening Edit Link re-reads the saved URL).

## Consumption behavior (test oracle)

- In consumption mode the linked text gains `cursor: pointer` (via a mstrmojo click
  handler). There is **NO `<a>` anchor**, no underline, and no link-color — so an
  **anchor-only probe falsely reads it as inert**. Assert on `getComputedStyle(el).cursor
  === 'pointer'`, not on the presence of an `<a>` tag.
- Clicking the linked text **navigates to the URL, opening in a NEW tab by default**
  (the "Open in new tab" option).
- When the URL is a folder deep-link, first navigation may hit the known transient
  `Server Error`; dismiss + wait ~8s + re-navigate the same URL (documented single retry).

## Evidence

qa-browser-test BCDA-10101, scenario-30 product-owner re-run (2026-07-25), Library 26.07
`tec-l-1265449` as `aexpm`, dashboard `DSH_FolderLinkText`. Applied a folder deep-link to
a Text widget via Edit Link; consumption-mode click opened the target folder in a new tab;
direct address-bar open of the same URL landed on the identical folder. Related surface:
`[[library-folder-browsing-copy-url]]` (folder "Copy Link" produces the deep-link URL).
