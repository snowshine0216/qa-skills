# Implementation entry

Read the configured Matt [skill routing policy](/Users/xuyin/.agents/docs/agents/skill-routing.md)
when choosing discovery, specification, ticketing, implementation, review, or release work.
Use `to-spec` and `to-tickets` for substantive work, `implement-spec` for an approved
backlog, and `implement` for one ready ticket or small known change.

Carry accepted scope, dependencies, test seams, and ownership into each bounded
worker assignment. Include exact owned and protected paths, acceptance examples,
and evidence requirements. Use the registered worktree ownership route for Git
mutations; the coordinator retains integration authority.

Worker completion returns exact commits and executed RED/GREEN or other acceptance
proof to the coordinator. Integration checks and independent Standards and Spec
review establish completion at the candidate revision. Release follows an
explicit user release request and the repository's protected-branch and
ownership checks.
