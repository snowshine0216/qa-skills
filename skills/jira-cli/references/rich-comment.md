# HTML evidence comments

Use this cookbook when posting validation results to Jira. The body is **Atlassian HTML**, not Markdown and not Confluence storage XML. `build-adf.sh` stays on **issue descriptions**. Evidence comments always go through `addOrEditJiraIssueComment` with `contentFormat: html`.

When a shape is in doubt, fetch the live guide once:

```text
executeRead({
  cloudId,
  name: "getContentFormatGuide",
  inputs: { toolName: "addOrEditJiraIssueComment" }
})
```

`cloudId`: call `getAccessibleAtlassianResources` **once per session** and reuse it.

Editing an existing comment that already contains media must stay on HTML. Markdown drops mentions, panels, and figures.

## Comment structure

Read well in Jira as:

1. Greeting + real mentions (`Hi @Name, … cc @Name`).
2. One-line verdict panel (Pass/Fail lozenge + short summary).
3. Env / build / fixture / PR as one paragraph (codes + one GitHub smart link).
4. Tables for the primary bug and extra tests.
5. Screenshots in test order. Captions state the outcome.

Build the fragment with:

```bash
bash skills/jira-cli/scripts/build-comment-payload.sh input.json [output.html]
```

JSON keys: `to`, `cc`, `opening`, `verdict`, `contextParagraphs`, `tables`, `screenshots`. The builder html-escapes text, rejects a denylist of home/temp paths and common `password=`/`token=`/`webhook.office.com`/`hooks.slack.com` substrings, and emits a fragment (no `<html>`, no `<body>`, no markdown fences).

`contextParagraphs` part `type` values (`text|strong|code|smartLink|mention|status|br`). Table cell objects (`string|{status}|{mention}|{code}|{href}`).

## HTML primitives (Jira-safe)

No layout columns. No `<ac:…>` Confluence XML.

**Mention** — real `accountId` only (24-hex or `digits:uuid`). Unresolved people stay as plain `[@Name]` text, not a mention span.

```html
<span data-type="mention" data-user-id="557058:b64c7bdb-467c-45c2-b768-25e219dec3cc">@Mengya Peng</span>
```

**Status lozenge** — colors: `neutral`, `purple`, `blue`, `red`, `yellow`, `green`.

```html
<span data-type="status" data-color="green" data-status-style="bold">Pass</span>
```

**Panel** — types: `info`, `note`, `warning`, `success`, `error` (`tip` maps to `info`).

```html
<div data-type="panel-success"><p><strong>Result:</strong> <span data-type="status" data-color="green" data-status-style="bold">Pass</span> summary</p></div>
```

**Smart link** — empty body; `http(s)` only. Appearances: `inline`, `block`, `embed`.

```html
<a href="https://github.com/org/repo/pull/1" data-card-appearance="inline"></a>
```

**Table**

```html
<table><thead><tr><th>Step</th><th>Result</th></tr></thead><tbody><tr><td>Single-click</td><td>Pass</td></tr></tbody></table>
```

**Figure (uploaded media)** — pair `data-width` with `data-width-type="percentage"`. Screenshots prefer width `60`. Keep the media div as the figure's only child, then put caption prose in an ordinary paragraph immediately after the figure. A converted ADF `caption` node can render successfully while Jira Edit opens blank with `Unknown node type: caption`.

```html
<figure data-type="media-single" data-layout="center" data-width="60" data-width-type="percentage">
  <div data-type="media" data-media-type="file" data-id="FILE_ID" data-collection="COLLECTION" data-alt="alt"></div>
</figure>
<p>caption stating the outcome</p>
```

## Repair an existing captioned comment

Edit the existing comment by its comment ID. Keep every media `data-id`, `data-collection`, layout, width, and relative order. Move each caption's prose to a normal paragraph immediately after its figure, and do not add mentions as part of the repair.

After the edit, read the same comment back and open it in Jira's Edit UI. The repair is complete when the editor loads the full formatted comment with its media and caption paragraphs; cancel the verification without saving. Successful API readback and rendered display alone are insufficient.

## Two-phase media

Phase 1 — upload only. Atlassian `uploadAttachmentToJiraIssue` with `filePath` and `issueIdOrKey`. Run the returned upload command. Keep `fileId` + `collection` for the figure.

Embedding already attaches the file. **Do not also** run phase 2 (that attaches a duplicate standalone file). Omit `inlineFileId` on `addOrEditJiraIssueComment` when figures are already in the HTML body.

## Post

`addOrEditJiraIssueComment`: `contentFormat: html`, `commentBody` = the fragment from `build-comment-payload.sh`. After posting, read the comment back, confirm Jira's Edit UI loads its full content, then cancel without saving.
