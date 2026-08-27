**Purpose:** Capture the failing request on the same session as the confirmed repro, then compare payloads and search local product clones.
**Related:** [../SKILL.md](../SKILL.md), [./reproduce.md](./reproduce.md), [./classify.md](./classify.md), [./jira-comment.md](./jira-comment.md), [../../playwright-cli/SKILL.md](../../playwright-cli/SKILL.md)

Stay on the session from [reproduce.md](./reproduce.md). Pin `-s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"` on every `playwright-cli` call. Hook **before** the failing click — a hook after the click misses the request.

## 1. Hook, then click, then dump

`playwright-cli run-code` listeners persist on the page object. Store captures on `page.__cdaCaptures`. Do not stack listeners: skip install when `page.__cdaHooked` is set (or `page.off` the prior handler before `page.on`). Node `require('fs')` is unavailable in run-code — do not write files from inside the snippet. Dump with a second run-code that **returns** the array; write JSON from the shell.

Cap stored `body` / `postData` at 200_000 chars in the hook. When `resp.text()` fails, record `bodyError` — do not silent-`null` the body with no signal.

```bash
SESSION="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"
KEY=BCFR-5960
NET=output/customer-defect-analysis/$KEY/analysis/network

# Install the hook BEFORE the failing click.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  if (page.__cdaHooked) return "already-hooked";
  page.__cdaHooked = true;
  page.__cdaCaptures = [];
  const interesting = /\/api\/dossiers\/|\/api\/documents\/|\/servlet\/taskProc|manipulations/;
  const cap = (value) => {
    if (value == null) return value;
    const text = String(value);
    return text.length > 200000 ? text.slice(0, 200000) : text;
  };
  page.on("requestfinished", async (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    const resp = await req.response();
    let body = null;
    let bodyError = null;
    try { body = cap(await resp?.text()); }
    catch (err) { bodyError = String(err && err.message || err); }
    page.__cdaCaptures.push({
      method: req.method(),
      url,
      postData: cap(req.postData()),
      status: resp ? resp.status() : null,
      body,
      bodyError,
    });
  });
  page.on("requestfailed", (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    page.__cdaCaptures.push({
      method: req.method(),
      url,
      postData: cap(req.postData()),
      status: null,
      failure: req.failure()?.errorText ?? null,
    });
  });
  return "hooked";
}'

# Reproduce the failing action (same session).
playwright-cli -s="$SESSION" click <ref-of-failing-control>
playwright-cli -s="$SESSION" snapshot

# Wait (timeout or length check) before dump. Parse twice if --raw wraps the array as a JSON string.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  const started = Date.now();
  while ((page.__cdaCaptures || []).length === 0 && Date.now() - started < 15000) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return page.__cdaCaptures || [];
}' > "$NET/captures.raw.json"

python3 - "$NET/captures.raw.json" "$NET/captures.json" <<'PY'
import json, os, re, sys
raw_path, out_path = sys.argv[1], sys.argv[2]
raw = open(raw_path).read()
data = json.loads(raw)
if isinstance(data, str):
    data = json.loads(data)
if not data:
    sys.stderr.write(
        "__cdaCaptures is empty after wait; stop. "
        "Do not write a fake empty success file as no traffic.\n"
    )
    sys.exit(1)
sensitive = re.compile(r"authorization|cookie|password|token|secret", re.I)

def redact(obj):
    if isinstance(obj, dict):
        return {
            key: ("[REDACTED]" if sensitive.search(str(key)) else redact(value))
            for key, value in obj.items()
        }
    if isinstance(obj, list):
        return [redact(item) for item in obj]
    return obj

json.dump(redact(data), open(out_path, "w"), indent=2)
os.remove(raw_path)
PY
```

If `__cdaCaptures` is empty after the wait, **stop**. Do not write `captures.json` as a fake empty success file (“no traffic”). After a successful redacted write, `os.remove` `captures.raw.json` — do not leave unsanitized raw on disk.

`--raw` on password fills stays mandatory (see [reproduce.md](./reproduce.md)). The dump redacts keys matching `Authorization` / cookie / password / token / secret (case-insensitive) to `[REDACTED]` **before** writing `captures.json`. No tokens or passwords in capture files.

## 2. Match these URLs

Keep rows whose URL contains any of:

- `/api/dossiers/`
- `/api/documents/`
- `/servlet/taskProc`
- `manipulations`

Drop Library chrome, fonts, and telemetry. The failing action is usually one of those four, not a static asset.

## 3. Compare last healthy vs failing action

Pair the last healthy payload with the request that accompanies the failure. Diff method, URL, query, POST fields, and parsed JSON body.

Example shape (BCDA-11170 — an example, not a requirement):

| When | Request |
|---|---|
| Pause (healthy) | `GET .../instances/{mid}?excludeData=true` |
| Resume (failing) | `POST /servlet/taskProc` `taskId=mojoRWManipulation` `act=rebuildDocument` `excludeData=false` |

Extract filter and unit names from `defn.layouts[].units` in the document/dossier definition. A substring hit in `datasets` is not enough — the unit that actually ran may be a different name than the dataset id.

Write the delta into `analysis/root-cause.md`: which field changed, which unit/filter is missing or stale, and which request carried it.

## 4. Then search local product clones

After the request delta is written, search sibling checkouts under `Documents/Repository` (for example `web-dossier`) for the action name and for Filter Panel. If `rg` or the clone is missing, say so — do not hide that as empty hits.

```bash
REPO="$HOME/Documents/Repository"
paths=()
[ -d "$REPO/web-dossier" ] && paths+=("$REPO/web-dossier")
[ -d "$REPO/web" ] && paths+=("$REPO/web")
if ! command -v rg >/dev/null 2>&1; then
  echo "rg is missing; say so in analysis/root-cause.md — do not treat as empty hits."
elif [ "${#paths[@]}" -eq 0 ]; then
  echo "clone missing under $REPO; say so in analysis/root-cause.md — do not treat as empty hits."
else
  rg -n -S 'rebuildDocument|mojoRWManipulation|Filter Panel' "${paths[@]}" | head
fi
```

Record matching paths in `analysis/code-notes.md`. If no clone is present, say so in `analysis/root-cause.md` and continue the RCA from the captured requests — name the gap; do not block inspect on a missing checkout.

## 5. Hunt the introducing PR

For `upgrade-regression` and `product regression` (including missing support that still failed in-house), hunt the introducing PR before draft. Inspect completes with the hunt result on disk; a missing PR is an explicit gap, not a blocker.

Follow [skills/jira-cli/references/strategyagile.md](../../jira-cli/references/strategyagile.md):

1. Read **Jira Integration** comments on the ticket (bot PR URLs).
2. Then `gh search prs "<ISSUE-KEY>"`. Keep titles matching `^ISSUE-KEY[;:]`.
3. If `analysis/code-notes.md` names a source file in GitHub (for example mojojs `AgDataInterface.getNewHeader`), blame/history that file.

Write into `analysis/root-cause.md`: Introducing PR URL + why, or **no introducing PR found** plus what was searched. Do not block inspect on a missing PR.

If `gh` or Jira exits non-zero, auth fails, or comments could not be read, record that the hunt failed (command/auth). Do not write **no introducing PR found** as if the search completed empty.

## 6. Secrets

- Password fills: `playwright-cli -s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}" fill ... --raw` (same rule as reproduce).
- Capture files: no tokens, no passwords, no `JIRA_API_TOKEN`. Redact keys matching authorization / cookie / password / token / secret to `[REDACTED]` before the file lands under `analysis/network/`. Delete `captures.raw.json` after that write.
