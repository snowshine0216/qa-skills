**Purpose:** Attach screenshots, then post an API v2 wiki comment so thumbnails render. Never print tokens.
**Related:** [../SKILL.md](../SKILL.md), [../scripts/lib/publish/attach-and-comment.sh](../scripts/lib/publish/attach-and-comment.sh)

## Order: attach, then comment

Jira wiki `!file|thumbnail!` only renders **after** the file is an attachment on the issue. Upload first (API v3 multipart), then POST the comment (API **v2** JSON `{ "body": "<wiki>" }`). API v3 ADF comments will not expand `!file|thumbnail!`.

```bash
# Preview — no curl, no token on stdout
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/root-cause.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png \
  --dry-run

# Post
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/root-cause.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png
```

`--dry-run` prints the attachments URL, the comment URL, and the wiki body. Use it first if you are unsure.

## Paths

`--file` may be absolute (the workspace path `init` prints) or relative. Paths containing `..` are rejected. Names containing `;`, `|`, `!`, or a newline are rejected. Files are preflighted to exist before any Jira POST, including `--dry-run`. Absolute paths do not require `cd` to the repo root. If the comment POST fails after attachments landed, the script warns that those files are already on the ticket (no rollback) and exits non-zero. Wiki thumbnails use the basename when every `--file` name is unique. When two or more share a basename, the uploaded name and thumbnail become `<parent-dir>-<basename>`:

```
!customer-env-shot.png|thumbnail!
!inhouse-shot.png|thumbnail!
```

## Credentials

Sourced from `skills/jira-cli` (`load_jira_env` + `jira_user_email`). Requires `JIRA_API_TOKEN`, `JIRA_BASE_URL`, and a login email. Exit `2` if any is missing. Exit `1` on usage errors.

Never pass the token as a CLI arg. Never `echo` it. `--dry-run` must not print it.

## Skip

If the user forbids posting, stop after `analysis/root-cause.md`. Do not call `publish`.
