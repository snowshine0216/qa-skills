---
name: qa-workflow
description: Route QA requests to the repository's canonical workflow. Use for creating or running QA plans, exploratory testing, QA summaries, customer issue investigation, the QA scorecard, WDIO authoring, automation review or repair, defect workflows, environment validation, and when the user asks which QA skill applies.
version: 0.1.0
command: echo "doc-only skill — follow the routing instructions in SKILL.md"
---

# QA workflow router

Select one existing QA skill and preserve that skill's inputs, stops, approvals,
and output locations. Read the [routing reference](references/routes.md) before
selecting a route. It is the complete inventory and owns the matching rules.

## Decide whether to act

- A direct action request can enter one opted-in workflow. Classify its intent,
  regardless of punctuation. "Can you create a test plan for BCIN-1234?" is actionable,
  as is an explicit `$qa-workflow` / `/qa-workflow` invocation.
- An informational question, quotation, example, status report, or ambiguous
  request receives guidance. "How do I create a test plan?" is informational.
  Do not create a run folder or call an external service for guidance.
- Resolve a unique target from the current request or conversation. If a key,
  run, plan, environment, or Jenkins target is still ambiguous, ask only for the
  missing value.
- For a multi-step request, enter the first workflow and stop at every gate it
  defines. A request to plan and run does not approve the resulting plan.

## Enter an opted-in workflow

The routing reference marks seven routes as opted in.

1. Resolve the route and required input.
2. Resolve the physical path of this router before taking its parent because a
   host registry may expose it through a symlink. Read the child at
   `<router-real-dir>/../<skill>/SKILL.md`.
3. If that sibling is unavailable, locate the repository that owns the router
   at `<repo-root>/skills/qa-workflow/SKILL.md`, then read the child from
   `<repo-root>/skills/<skill>/SKILL.md`. Do not use a copied prompt or an older
   installed skill.
4. Find `## QA workflow entry` in that file. Confirm it permits the requested
   action and inputs. If the heading is absent or does not permit the request,
   do not follow that workflow. Give the user its exact direct invocation.
5. Follow the whole child workflow with the original user request and resolved
   input. The child skill becomes authoritative for execution.
6. Preserve every approval and halt. Never treat routing as approval, tool
   permission, publication authority, or permission for an external write.

## Direct-only and supporting routes

For a direct-only route, show the host-specific invocation from the routing
reference and explain the required working context. Do not simulate its entry
through this router.

For another workflow or a supporting operation, identify the matching skill and
its required input. Use its documented direct invocation when the host registry
contains it. When the relevant skill is absent from the current host registry,
inspect its canonical repository `SKILL.md`. For an executable command, give the
frontmatter `command:` with resolved inputs and working directory. Do not present
a doc-only `echo` command as executable. For a doc-only child, give its exact
canonical `SKILL.md` path and its relevant documented invocation.

## Host syntax

- Codex uses `$qa-workflow <request>` and `$<child-skill> ...`.
- Claude Code and GitHub Copilot CLI use `/qa-workflow <request>` and
  `/<child-skill> ...`.

Ordinary natural language can discover this router. Host syntax does not change
the selected workflow's safety boundary.
