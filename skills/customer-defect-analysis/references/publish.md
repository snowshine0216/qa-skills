**Purpose:** Attach screenshots, then post an API v2 wiki comment so thumbnails render. Never print tokens.
**Related:** [../SKILL.md](../SKILL.md), [./jira-comment.md](./jira-comment.md), [../scripts/lib/publish/attach-and-comment.sh](../scripts/lib/publish/attach-and-comment.sh)

Draft lives at `analysis/jira-comment.md` as **markdown** (headings, bold, code) and must follow [jira-comment.md](./jira-comment.md). Do not put `!file|thumbnail!` thumbnail lines in the findings file — live and dry-run `publish --file` appends them. Stage 3 dry-runs it. Stage 4 is live `publish` only after explicit chat approve (`post it` / `approve`).

## Stage 3 — dry-run the draft

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/jira-comment.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png \
  --dry-run
```

`--dry-run` prints the attachments URL, the comment URL, and the wiki body. No curl. No token on stdout. Show the human the draft path and wait.

## Stage 4 — live publish after approve

Only after explicit `post it` / `approve`. Same command without `--dry-run`:

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/jira-comment.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png
```

If the human declined, leave `analysis/jira-comment.md` on disk.

## Order: attach, then comment

Jira wiki `!file|thumbnail!` only renders **after** the file is an attachment on the issue. Upload first (API v3 multipart), then POST the comment (API **v2** JSON `{ "body": "<wiki>" }`). API v3 ADF comments will not expand `!file|thumbnail!`.

## Paths

`--file` may be absolute (the workspace path `init` prints) or relative. Paths containing `..` are rejected. Names containing `;`, `|`, `!`, or a newline are rejected. Files are preflighted to exist before any Jira POST, including `--dry-run`. Absolute paths do not require `cd` to the repo root. If the comment POST fails after attachments landed, the script warns that those files are already on the ticket (no rollback) and exits non-zero. Wiki thumbnails use the basename when every `--file` name is unique. When two or more share a basename, the uploaded name and thumbnail become `<parent-dir>-<basename>`:

```
!customer-env-shot.png|thumbnail!
!inhouse-shot.png|thumbnail!
```

## Credentials

Sourced from `skills/jira-cli` (`load_jira_env` + `jira_user_email`). Requires `JIRA_API_TOKEN`, `JIRA_BASE_URL`, and a login email. Exit `2` if any is missing. Exit `1` on usage errors.

Never pass the token as a CLI arg. Never `echo` it. `--dry-run` must not print it.
