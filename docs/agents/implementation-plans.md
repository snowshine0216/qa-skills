# Implementation entry

Nontrivial work follows the [agent-skills](https://github.com/addyosmani/agent-skills)
lifecycle. Use `spec-driven-development` to write the spec (`SPEC.md`, or the
feature's `docs/<date>-<topic>/` directory) and `planning-and-task-breakdown` to
split it into thin vertical slices in `tasks/plan.md` and `tasks/todo.md`. Build
each slice with `incremental-implementation` + `test-driven-development`, then
review with `code-review-and-quality` before merge. A small known change, or one
ready slice, goes straight to the build step.

Carry the accepted scope, dependencies, test seams, and ownership into each bounded
`implementer` assignment. Include the exact owned and protected paths, the slice's
acceptance criteria, and the evidence you need back. Each worker gets one owned
checkout, and the coordinator keeps integration authority.

When a worker finishes, it returns the exact commits and its executed RED/GREEN
or other acceptance proof to the coordinator. Completion is established at the
candidate revision by integrated checks plus a review against the spec and the
repository standards (fan out the `code-reviewer`, `security-auditor`, and
`test-engineer` personas for broad changes). Release happens only on an explicit
user request and must pass the repository's protected-branch and ownership checks.
