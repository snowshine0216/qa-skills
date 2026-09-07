# Stage 2 eyeball — reproduced Environment prompt (E1)

Captured 2026-09-07 from `cda-reproduced-env-password-s2`.

## How to get there

Open `skills/customer-defect-analysis/templates/jira-comment-draft.md` (reproduced variant, above `# Artifact-only variant`) and `skills/customer-defect-analysis/references/jira-comment.md` (`### Environment and fixture`).

## What good looks like

Reproduced Environment is labeled **In-house:** / **Ticket env:** with Project, User, and Password. Tokens, cookies, and API keys stay forbidden.

### Template reproduced variant

```markdown
### Environment and fixture

<!-- One labeled block per used login. In-house first; Ticket env only when used.
**In-house:** `<library-url>`
- Project: <project>
- User: `<user>`
- Password: `<password from the ticket or QA_LIBRARY_* / QA_BI_*>`
**Ticket env:** `<ticket-library-url>`
- Project: <project>
- User: `<user>`
- Password: `<password from the ticket>`
Do not invent passwords. -->
```

Placeholders only — no `tec-l-1183620` host and no live lab password.

### `jira-comment.md` Environment

- Reproduce-and-diagnose: one labeled block per used login; **In-house:** and **Ticket env:** written exactly.
- Each used block must include Project, User, and Password.
- In-house-only is valid; Ticket env only when that login was used.
- Top-level ban is narrowed to tokens, cookies, API keys, and unused-env credentials.

## Automated check this turn

```
npx vitest run skills/customer-defect-analysis/scripts/test/draft skills/customer-defect-analysis/scripts/test/cli
# exit 0; 7 files, 89 tests passed
```
