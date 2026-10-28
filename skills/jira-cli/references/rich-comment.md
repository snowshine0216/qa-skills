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

## Done / validation comment (BCIN-10451 shape)

Use this shape whenever the user asks to post validation / Done / fix-confirmation results on a defect. Canonical live example: [BCIN-10451 comment 1065207](https://strategyagile.atlassian.net/browse/BCIN-10451?focusedCommentId=1065207).

`opening` must be: `validation completed on YYYY-MM-DD.` (date in Asia/Shanghai).

`verdict` panel stays one line: Pass/Fail lozenge + short fixed-on-env summary.

`contextParagraphs` must appear in this order when the info exists (omit only when truly unavailable, and say so in Scope):

1. **Environment:** product / project; browser and viewport; Jira release; build or binary revision if known.
2. **Original report:** fixture name and object id(s) from the ticket.
3. **Fix reference:** GitHub PR as a smart link.
4. **UI path:** the exact path QA used when it differs from the ticket steps (menus, paused data retrieval, etc.).
5. **QA copy:** Save As name, folder path, and Library smart link. State that the original was not overwritten when that is true.
6. **Scope:** what was covered and what was not (for example normal/cube/subset/XML paths not rerun). Never silently drop SE or PR cases that were listed but not run — name them here as out of scope.

`tables` must include one section headed `Verification results` with headers `Test | Observed result | Verdict`. Rows are the cases the user approved before testing (see strategy-test workflow `issue-confirmation`). Each Verdict cell is a Pass/Fail/Blocked status lozenge.

Screenshots follow in the same order as the table rows. Captions state the outcome, not just the step name.

JSON sketch:

```json
{
  "to": [{"id": "…", "name": "Haocan Xu"}],
  "cc": [],
  "opening": "validation completed on 2026-10-28.",
  "verdict": {
    "tone": "success",
    "status": {"text": "Pass", "color": "green"},
    "summary": "Verified fixed on tec-l-1183620. The reported derived-element formatting error did not reproduce."
  },
  "contextParagraphs": [
    [
      {"type": "strong", "text": "Environment:"},
      {"type": "text", "text": " MicroStrategy Library / MicroStrategy Tutorial; Chrome, 1680×1050. Jira release: 26.11."}
    ],
    [
      {"type": "strong", "text": "Original report:"},
      {"type": "text", "text": " "},
      {"type": "code", "text": "RPT_BCIN152_TC10_DEFormatting"},
      {"type": "text", "text": " (E400BAF3…)."}
    ],
    [
      {"type": "strong", "text": "Fix reference:"},
      {"type": "text", "text": " "},
      {"type": "smartLink", "href": "https://github.com/mstr-kiai/server/pull/14602"}
    ],
    [
      {"type": "strong", "text": "UI path:"},
      {"type": "text", "text": " Entered Edit, paused data retrieval, then Category grid-header context menu > Derived Elements > …"}
    ],
    [
      {"type": "strong", "text": "QA copy:"},
      {"type": "text", "text": " "},
      {"type": "code", "text": "QA_BCIN10451_Verify_…"},
      {"type": "text", "text": " in Public Objects > Shared Reports > BCIN-152. Original report was not saved over. "},
      {"type": "smartLink", "href": "https://tec-l-….com/…"}
    ],
    [
      {"type": "strong", "text": "Scope:"},
      {"type": "text", "text": " Original working-set report, repeat edit, edit after reopen, save/reopen persistence. Normal/cube/subset/XML paths were not rerun."}
    ]
  ],
  "tables": [
    {
      "heading": "Verification results",
      "headers": ["Test", "Observed result", "Verdict"],
      "rows": [
        [
          "Original report: set header formatting; click Done",
          "Dialog closed without target error. PUT/GET returned HTTP 200.",
          {"status": {"text": "Pass", "color": "green"}}
        ]
      ]
    }
  ],
  "screenshots": []
}
```

Do not invent mentions. Resolve `to`/`cc` from the ticket or `resolve-jira-user.sh`. Keep credentials and local filesystem paths out of the JSON.

## Repair an existing captioned comment

Edit the existing comment by its comment ID. Keep every media `data-id`, `data-collection`, layout, width, and relative order. Move each caption's prose to a normal paragraph immediately after its figure, and do not add mentions as part of the repair.

After the edit, read the same comment back and open it in Jira's Edit UI. The repair is complete when the editor loads the full formatted comment with its media and caption paragraphs; cancel the verification without saving. Successful API readback and rendered display alone are insufficient.

## Two-phase media

Phase 1 — upload only. Atlassian `uploadAttachmentToJiraIssue` with `filePath` and `issueIdOrKey`. Run the returned upload command. Keep `fileId` + `collection` for the figure.

Embedding already attaches the file. **Do not also** run phase 2 (that attaches a duplicate standalone file). Omit `inlineFileId` on `addOrEditJiraIssueComment` when figures are already in the HTML body.

## Post

`addOrEditJiraIssueComment`: `contentFormat: html`, `commentBody` = the fragment from `build-comment-payload.sh`. After posting, read the comment back, confirm Jira's Edit UI loads its full content, then cancel without saving.
