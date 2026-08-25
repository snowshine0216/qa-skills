# Proving-run CI checks out the WDIO branch

qa-wdio-author's CI-green gate is a `web_dossier_ci` build whose GetCode checks out the unmerged [[WDIO branch]], not merged `m2021`. The copied job's stored `Branch` default stays `m2021`; the proving-run trigger passes `Branch` via `--params`. The operator merges the web-dossier PR on their schedule; merge is not the CI-green gate.

## Considered Options

- Merge-first, job `Branch` stays `m2021` — rejected: the proving run would wait on web-dossier review of a large repo, and the map's exit is a green Tracer on the named job, not a merged `m2021`.
- Change the copied job's stored `Branch` default to the WDIO branch — rejected: easy to forget to revert; a later no-params rebuild would keep testing the feature branch after merge.
- Trigger-time `--params '{"Branch":"<WDIO branch>"}'` — accepted: GetCode already interpolates `params.Branch`; the job stays a normal `m2021` leaf after the proving run.

## Consequences

- `pr` must push the WDIO branch before `ci_run`. A PR number or `pull/123/head` is not a valid `Branch` (Jenkinsfile `git` step fetches heads only).
- Halt-checklist still confirms the **stored** default is `m2021`.
- If a Groovy file must change, that change has to be on jenkins-config `master` before `ci_run` — Pipeline SCM is `*/master`, independent of `params.Branch`.
