**Purpose:** Attach screenshots, then post an API v2 wiki comment so thumbnails render. Never print tokens.
**Related:** [../SKILL.md](../SKILL.md), [../scripts/lib/publish/attach-and-comment.sh](../scripts/lib/publish/attach-and-comment.sh)

## Order: attach, then comment

Jira wiki `!file|thumbnail!` only renders **after** the file is an attachment on the issue. Upload first (API v3 multipart), then POST the comment (API **v2** JSON `{ "body": "<wiki>" }`). API v3 ADF comments will not expand `!file|thumbnail!`.

```bash
# Preview — no curl, no token on stdout
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/root-cause.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/repro.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/check.png \
  --dry-run

# Post
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/root-cause.md \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/repro.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/check.png
```

`--dry-run` prints the attachments URL, the comment URL, and the wiki body. Use it first if you are unsure.

## Paths

`--file` values must be **relative** (no `..`, not absolute) and are preflighted to exist before any Jira POST, including `--dry-run`. Names containing `;`, `|`, `!`, or a newline are rejected. If the comment POST fails after attachments landed, the script warns that those files are already on the ticket (no rollback) and exits non-zero. Run from the repo root so `output/…/shot.png` is legal. Wiki lines use the basename:

```
!repro.png|thumbnail!
!check.png|thumbnail!
```

## Credentials

Sourced from `skills/jira-cli` (`load_jira_env` + `jira_user_email`). Requires `JIRA_API_TOKEN`, `JIRA_BASE_URL`, and a login email. Exit `2` if any is missing. Exit `1` on usage errors.

Never pass the token as a CLI arg. Never `echo` it. `--dry-run` must not print it.

## Skip

If the user forbids posting, stop after `analysis/root-cause.md`. Do not call `publish`.
