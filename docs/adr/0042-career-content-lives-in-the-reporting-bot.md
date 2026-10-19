# Career content lives in the reporting bot, not in qa-skills

Status: accepted (owner approval 2026-10-19, T11 package). Spec: qa-progress spec v1.1 (amends #986).

The JD keyword coverage, P0–P6 milestone tracking and application readiness come from the owner's private roadmap. #976's notes say "the personal roadmap remains local". So:
- **qa-skills produces only work evidence:** the store, metrics and an `eval_report.json` / Markdown report.
- **The new reporting bot** (its own Grok Bot chat) holds the roadmap and keyword map in its private store, and composes the career sections over the qa-skills report.

The bot reads the store on HANM8031-B. Its only write is the existing local `collect` into that store (see spec R-T11-07). It does not write to Jira or GitHub, and it doesn't use the qa-progress delivery adapter: posting in its own chat is the delivery.
- **Why:** it keeps personal career data out of a shared work repo and keeps the repo contract unchanged for P5 open-sourcing.
