# QA Plan Portal

Serves QA plans as browser-readable HTML documents on `http://10.23.38.9:8060`,
replacing the bare `python -m http.server` that force-downloaded `.xmind` files.

## How it works
- The box holds `<KEY>.md` files in `/home/admin/qa-plan` (e.g. `BCVE-8234.md`).
- `server/portal.py` (Python stdlib only) serves an index (`/`) and a viewer
  (`/view?key=<KEY>`) that renders the markdown client-side with vendored
  `marked.js` — no download, no external calls.

## Publish a plan (now and future)
```bash
# defaults to output/qa-plan-orchestrator/<KEY>/qa_plan_final.md
SSHPASS='<box-password>' tools/qa-plan-portal/publish.sh BCVE-8234
# or an explicit markdown path:
SSHPASS='<box-password>' tools/qa-plan-portal/publish.sh BCVE-8234 path/to/plan.md
```
This uploads `<KEY>.md` and repoints the ticket's "QA plan" link to the viewer.
Add `PUBLISH_DRY_RUN=1` to preview without changing anything.
`repoint_jira_link.py` reads `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` from
the environment (same values as the repo `.env` used by `skills/jira-cli`), so
`set -a; . ./.env; set +a` before publishing for real.

## Deploy / update the server
```bash
SSHPASS='<box-password>' tools/qa-plan-portal/deploy.sh
```
Syncs `server/`, archives any legacy `*.xmind` to `_xmind_archive/`, and starts the
service via systemd (falls back to `nohup` if there's no sudo). `DEPLOY_DRY_RUN=1` previews.

## Tests
```bash
python3 tools/qa-plan-portal/tests/test_manifest.py -v
python3 tools/qa-plan-portal/tests/test_repoint.py -v
python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v
bash    tools/qa-plan-portal/tests/test_publish.sh
bash    tools/qa-plan-portal/tests/test_deploy.sh
```
