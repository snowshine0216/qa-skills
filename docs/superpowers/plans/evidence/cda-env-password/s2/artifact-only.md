# Stage 2 eyeball — artifact-only stays credential-free (E2)

Captured 2026-09-07 from `cda-reproduced-env-password-s2`.

## How to get there

Open `skills/customer-defect-analysis/templates/jira-comment-draft.md` from `# Artifact-only variant` onward, plus `skills/customer-defect-analysis/scripts/test/draft/fixtures/did-not-repro.md`.

## What good looks like

No Password prompt and no fixture password on the artifact-only path.

### Template artifact-only variant

```markdown
### Environment and fixture

<!-- List reviewed artifacts and relevant ticket environment details. Do not include credentials. -->
```

That variant does not mention Password, **In-house:**, or **Ticket env:** login blocks.

### `did-not-repro.md`

```markdown
### Environment and fixture

**Env:** in-house Library, Tutorial.
```

No `Password:` line and no `FixturePass123`.

## Automated check this turn

```
npx vitest run skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs
# exit 0; artifact-only v2 runs without Environment Password still pass
npx vitest run skills/customer-defect-analysis/scripts/test/draft
# exit 0
```
