**Purpose:** Skeleton for `analysis/jira-comment.md` whose claims agree with `analysis/causation.json`.
**Related:** [../SKILL.md](../SKILL.md), [./inspect.md](./inspect.md), [./classify.md](./classify.md), [./publish.md](./publish.md)

Write markdown; thumbnails come from `publish --file`. Do not copy internal speculation
into Jira as fact.

### Reproduced

The first three `##` headings must be exactly these titles in this order.

## How to reproduce in-house

Paste-ready from `analysis/repro.md`: environment and project (no password), object name
and id, starting shape, numbered steps, positive control, failing action, and **Don't
Save** when shared. If no in-house host exists, name the ticket environment explicitly.

## Workaround

Always present. Give reproducible numbered steps, or **none** plus what was tried.

## Classification and causal evidence

This entire H2 section is generated. Call the exported
`renderCausalEvidenceSection` function in
`scripts/lib/causation/validate-artifacts.mjs` with the validated ledger and insert its
output unchanged. The renderer owns:

- the three classification axes;
- the deterministic conclusion/status line;
- expected-contract locators;
- observed facts and their evidence;
- hypotheses, statuses, and evidence;
- discriminating tests, outcomes, and evidence;
- mechanism stages and evidence;
- candidate-change roles, locators, and introducing proof locators;
- evidence gaps from `unknowns`.

Do not edit, paraphrase, or append free-form text inside this section. Publish extracts
the H2 block and requires exact normalized equality with the renderer.
Every rendered value must be a single line and cannot contain a Markdown heading or
control character. Evidence gaps must be unresolved questions, not affirmative claims.

Keep every causal, regression, and change-attribution conclusion out of **How to
reproduce in-house**, **Workaround**, and every other section. This includes calibrated
or negative wording. Candidate roles and introducing-change results appear only in the
generated section; there is no separate introducing-PR heading.

### Did-not-repro or blocked

Lead with **What we tried in-house** and include **Classification and causal evidence**.
Use unresolved values where appropriate. Include Workaround only when one was found.
Use the same generated section and keep causal conclusions out of all other sections.

### Paste skeleton

```markdown
## How to reproduce in-house

## Workaround

## Classification and causal evidence

<!-- Replace this comment with renderCausalEvidenceSection(analysis/causation.json). -->
```
