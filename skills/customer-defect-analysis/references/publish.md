**Purpose:** Attach screenshots, then post an API v2 wiki comment so thumbnails render. Never print tokens.
**Related:** [../SKILL.md](../SKILL.md), [./jira-comment.md](./jira-comment.md), [../scripts/lib/publish/attach-and-comment.sh](../scripts/lib/publish/attach-and-comment.sh)

Draft lives at `analysis/jira-comment.md` as **markdown** and must follow
[jira-comment.md](./jira-comment.md). The structured authority is
`analysis/causation.json`; `analysis/root-cause.md` is the readable ledger projection.
New comments use the compact summary and sections in [jira-comment.md](jira-comment.md).
Existing Investigation result/Regression assessment drafts retain their exact legacy
projection checks. Do not put `!file|thumbnail!` lines in the findings file.

Both dry-run and live publish run the same causal preflight before loading Jira
credentials, resolving attachment uploads, or calling Jira. Both formats retain ledger,
controls, history, propagation, scope, evidence containment/identity, attachment, intake,
object selection, runtime, failure-layer and equivalent-reproduction gates. Compact
presentation changes no evidence requirement. reproduce-and-diagnose requires valid
`logins` rows in `analysis/repro-status.json`, matching Environment URLs/projects, and
verified Library/iServer builds. Usernames are optional; Environment passwords and all
credential-bearing comment fields are rejected. Classification lives in sidecars;
compact comments explain the result, supported code path and ownership, concrete actions
and limits without copying internal axes or evidence inventories.

Every proof-bearing evidence entry is a run-root-relative captured artifact path. A URL
is allowed only when the same evidence field also contains a local capture. Preflight
derives the run root from the findings and causation paths, strips `:line` or `#anchor`
before resolution, reads every artifact, and rejects missing or empty files, traversal,
absolute paths, symlinks that escape the run root, and evidence that points back to the
findings or causation file. Findings and causation must be files in the same directory
named `analysis`; the run root is exactly that directory's parent. An explicit run root
cannot relax this identity check. Discriminating and counterfactual evidence must be
independent artifacts, not the causation ledger itself.

Evidence nested under discriminating-test `controls` uses the same boundary. Changed-variable,
held-constant, initial-state, and observational `traceEvidence` locators must resolve to
nonempty local captures, cannot escape the run, and cannot cite the findings or causation
artifacts. Remote-only nested proof is rejected. Current render, dry-run, and live publish
reject an `established` ledger unless one linked test has qualifying controls. Archived
bytes remain unchanged; there is no automatic downgrade or backfill.

Artifact existence and readability are necessary controls, not semantic proof. Before
approval, the human must inspect the generated evidence mapping and source artifacts to
confirm that each artifact actually supports the statement attached to it. No mechanical
gate can guarantee that an artifact is truthful or interpreted correctly.

Findings and causation are each capped at 5 MiB and rejected before being read. Evidence
files are checked for nonzero size and readability with a bounded one-byte probe, so
binary screenshots are not loaded or decoded during proof preflight.

On success, preflight emits the exact validated findings bytes into a secure temporary
validated snapshot. Markdown-to-wiki conversion reads only that snapshot; it never
rereads the original findings path after validation. The original findings and causation
paths still determine run identity and remain forbidden as self-evidence. The snapshot is
removed automatically on every exit path.

## Stage 3 — dry-run the draft

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/jira-comment.md \
  --causation output/customer-defect-analysis/BCFR-5960/analysis/causation.json \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png \
  --dry-run
```

`--dry-run` prints the attachments URL, the comment URL, and the wiki body. No curl. No
token on stdout. Show the human the draft path, ask them to inspect the generated evidence
mapping and source artifacts, and wait.

## Stage 4 — live publish after approve

Only after explicit `post it` / `approve`. Use the same validated artifacts without `--dry-run`:

```bash
bash skills/customer-defect-analysis/scripts/run.sh publish \
  --issue BCFR-5960 \
  --findings output/customer-defect-analysis/BCFR-5960/analysis/jira-comment.md \
  --causation output/customer-defect-analysis/BCFR-5960/analysis/causation.json \
  --file output/customer-defect-analysis/BCFR-5960/customer-env/shot.png \
  --file output/customer-defect-analysis/BCFR-5960/inhouse/shot.png
```

If the human declined, leave `analysis/jira-comment.md` on disk.

## Captions and editability

Keep screenshot captions as ordinary prose after the related media, outside the media figure. When repairing an existing HTML evidence comment, edit that same comment ID, preserve every media ID, collection, size, and relative order, and do not add mentions as part of the repair.

After a live post or edit, read the comment back and open it in Jira's Edit UI. Treat the publish as successful when Edit loads the full formatted content, including media and caption prose, then cancel the verification without saving. API success and rendered display alone do not prove editability.

## Order: attach, then comment

Jira wiki `!file|thumbnail!` only renders **after** the file is an attachment on the issue. Upload first (API v3 multipart), then POST the comment (API **v2** JSON `{ "body": "<wiki>" }`). API v3 ADF comments will not expand `!file|thumbnail!`.

## Paths

`--causation` is optional only as a path convenience: when omitted, publish requires
`causation.json` beside `--findings`. Missing or invalid causal evidence exits `1` before
any attachment or comment request.

`--file` may be absolute (the workspace path `init` prints) or relative. Paths containing `..` are rejected. Names containing `;`, `|`, `!`, or a newline are rejected. Files are preflighted to exist before any Jira POST, including `--dry-run`. Absolute paths do not require `cd` to the repo root. If the comment POST fails after attachments landed, the script warns that those files are already on the ticket (no rollback) and exits non-zero. Wiki thumbnails use the basename when every `--file` name is unique. When two or more share a basename, the uploaded name and thumbnail become `<parent-dir>-<basename>`:

```
!customer-env-shot.png|thumbnail!
!inhouse-shot.png|thumbnail!
```

## Credentials

Sourced from `skills/jira-cli` (`load_jira_env` + `jira_user_email`). Requires `JIRA_API_TOKEN`, `JIRA_BASE_URL`, and a login email. Exit `2` if any is missing. Exit `1` on usage errors.

Never pass the token as a CLI arg. Never `echo` it. `--dry-run` must not print it.
