# Does executable-steps failure at v5 draft halt or repair?

Type: grilling
Status: open
Blocked by:

## Question

`validateExecutableSteps` first runs at Phase 5b on `simplified`. Dynamic-template-v5 draft has no wording contract. camelCase / `SDK` / `ServiceNow` / `SaveToFullJSON` in indent-8 action steps then force a refactor-repair round. This map lints at v5 draft write and keeps the bans. Frozen-diff oracle names stay illegal in action steps (comments / traceability only).

When the draft linter fails, does the stage halt (operator `--resume` after a rewrite), or does the draft child repair in-agent before the file is accepted? What does the drafter prompt teach (`* <P#>` titles at indent 8 are action steps; journey language not C++/REST identifiers)? Do not add an oracle-name allowlist.

## Comments
