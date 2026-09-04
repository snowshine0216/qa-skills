**Purpose:** Resolve product source for diagnosis-only RCA without guessing repository identity or mutating product code.
**Related:** [./inspect.md](./inspect.md), `diagnosing-bugs` skill

Resolve repository identity from captured ticket, PR, component, or code evidence. First look for the evidence-backed repository under `~/Documents/Repository`. Record repository name, source evidence locator, and local path in `analysis/source-resolution.json`.

When the local clone is absent, clone only when exactly one unambiguous, evidence-backed HTTP(S) GitHub URL identifies the repository. Clone into `~/Documents/Repository/<repository-name>` and record the URL and destination. Do not infer a repository from a feature name, assignee, or a search result.

If identity is ambiguous, access fails, the clone fails, or history is unavailable, write `status: "unresolved"`, the reason, and the concrete next requested artifact. Continue diagnosis from available captured evidence; do not guess, patch source, create a branch, or open a PR.
