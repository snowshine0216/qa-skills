---
name: qa-skills-upgrade
description: Interactive upgrade — prompts to run qa-skills update when UPGRADE_AVAILABLE
---

## Inline upgrade flow

Use AskUserQuestion with two options:

- A) Upgrade now — run `qa-skills update`, report the before/after version, then continue with the original skill
- B) Skip — continue without upgrading
