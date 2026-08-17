---
name: android-jobs-analyze
disable-model-invocation: true
description: Analyze failing Android CI jobs from a Jenkins view — downloads screenshots and runs AI image comparison to classify real failures vs flakes
command: scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-android-jobs-analyze" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-android-jobs-analyze" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Setup

This skill reuses the Jenkins credentials already configured for the `android_ci` instance.
No new environment variables are needed if you have already set up the `jenkins` or `ci-batch-report` skills.

Required variables in `.env` (see `.env.example`):
```
JENKINS_ANDROID_CI_URL=https://your-android-ci.example.com
JENKINS_ANDROID_CI_USER=your-username
JENKINS_ANDROID_CI_TOKEN=your-api-token
```

If `JENKINS_DEFAULT_CI=android_ci` is set in `.env`, the `--ci` flag can be omitted.

## Usage

```bash
# Dry run — list failing jobs without downloading anything
bash skills/android-jobs-analyze/scripts/run.sh --view "MY_VIEW" --ci android_ci --dry-run

# Full run — downloads images and emits spawn manifest for agent analysis
bash skills/android-jobs-analyze/scripts/run.sh --view "MY_VIEW" --ci android_ci

# Resume — consolidate agent verdicts into the final report
bash skills/android-jobs-analyze/scripts/run.sh --resume output/android-jobs-analyze/MY_VIEW-20260407T123456
```

Flags:
- `--view <name>` (required) — Jenkins view name exactly as shown in the UI. Quote names with spaces: `--view "Android Nightly"`
- `--ci <label>` (optional) — CI instance label (e.g. `android_ci`). Falls back to `JENKINS_DEFAULT_CI`
- `--dry-run` — fetch failing jobs and exit without downloading images or spawning agents
- `--resume <runDir>` — skip Phases 1–3; consolidate existing verdicts into the final report

## Two-Phase Flow

This skill uses orchestrator dispatch to run image comparisons in parallel:

1. **Phase 1–3** — Run the initial command. It fetches failing jobs, downloads screenshots, and exits after printing:
   ```
   SPAWN_MANIFEST: output/android-jobs-analyze/<runDir>/spawn-manifest.json
   SPAWN_RESUME_CMD: bash <absolute-path>/run.sh --resume <absolute-runDir>
   ```
2. **Agent phase** — Spawn agents from the manifest in parallel and wait for all to complete (see **Copilot Agent Workflow** below):
   - `android-image-comparison-reviewer` — one per image pair (jobs with screenshots)
   - `android-console-log-analyzer` — one per job with no HTML report (jobs with no screenshots)
3. **Phase 4–5** — Run the `SPAWN_RESUME_CMD` to consolidate verdicts into `consolidated-report.md`.

## Copilot Agent Workflow

After Phase 1–3 prints `SPAWN_MANIFEST:` and `SPAWN_RESUME_CMD:`, Copilot **must** execute the agent phase manually:

1. **Read the manifest** — parse the JSON file at the `SPAWN_MANIFEST:` path.
2. **Spawn subagents** — for each entry in `manifest.requests`, call `runSubagent` with:
   - `agentName`: the entry's `dispatch.agentName` value (`"android-image-comparison-reviewer"` for image pairs, `"android-console-log-analyzer"` for no-image jobs)
   - `prompt`: the entry's `dispatch.args.task` value
   - The subagent writes its verdict JSON to `dispatch.args.output_file`
3. **Run all subagents** — process them in parallel batches (e.g. 10 at a time) until all `requests` are done. If `requests` is empty, skip this step.
4. **Run the resume command** — execute the `SPAWN_RESUME_CMD` line verbatim to consolidate verdicts into `consolidated-report.md`.

**Do not skip the agent phase.** If you skip it, the resume command will produce an empty report because no verdict files exist yet.

## Output

```
output/android-jobs-analyze/<viewName>-<timestamp>/
├── run.json                    # resolved failing jobs + phase marker
├── spawn-manifest.json         # one entry per image pair
├── consolidated-report.md      # final analysis report
└── jobs/
    └── <jobName>/
        ├── console.txt
        ├── console-verdict.json  # written by android-console-log-analyzer (no-image jobs only)
        ├── job-manifest.json     # artifact metadata
        └── images/
            ├── baseline-*.png
            ├── actual-*.png
            └── verdict-*.json    # written by android-image-comparison-reviewer agents
```

## Report Sections

- **Overview** — statistics table (total jobs, real failures, intentional changes, false alarms, needs review, no images)
- **Real Failures** — genuine regressions that need fixing, with per-image verdict and reason
- **Intentional Changes — Baseline Updates Required** — `update_baseline` verdicts; screenshots that need their baseline refreshed
- **Needs Human Review** — `unknown` verdicts where the agent could not determine intent
- **False Alarms** — flakes: timing differences, system UI changes, anti-aliasing noise
- **No Images Captured** — jobs where no PNG artifacts were found; includes console log analysis with failure category and root cause (build failure, crash, timeout, etc.)

## Troubleshooting

**Auth error (401):** Check `JENKINS_ANDROID_CI_TOKEN` in `.env`. Tokens expire — regenerate in Jenkins → your profile → API Token.

**View returns 0 jobs:** Verify the view exists: open `$JENKINS_ANDROID_CI_URL/view/<name>/` in your browser. Check spelling and quoting — view names are case-sensitive.

**No Images Captured for all jobs:** The skill looks for `baseline-*.png` / `actual-*.png` artifacts. If your Android CI uses a different naming convention, pass `--baseline-prefix` / `--actual-prefix` flags, or check artifact paths in the Jenkins build's artifact browser.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "android-jobs-analyze" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
