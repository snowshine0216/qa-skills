**Purpose:** Skeleton for `analysis/jira-comment.md`.
**Related:** [../SKILL.md](../SKILL.md), [./inspect.md](./inspect.md), [./classify.md](./classify.md), [./publish.md](./publish.md), [./reproduce.md](./reproduce.md)

Write markdown (headings, bold, code). Thumbnails come from `publish --file`.

### Reproduced

Including missing-capability that still classifies as product regression. For `upgrade-regression` and `product regression`, the first three `##` headings in the draft must be exactly the three titles below, in this order. Extra later headings are allowed. `env-only` omits heading 3 — see below.

## How to reproduce in-house

Paste-ready from `analysis/repro.md`. Record:

- Env URL, project, user slot (password stays out)
- Object name, id, folder, editor/consumption URL
- Starting template / axes
- Numbered steps: resume, positive control, failing action, **Don’t Save** if the object is shared

When in-house was used, this heading names that host. When there is no in-house host, keep this same heading and name the ticket env as the host.

## Workaround

Always present on the reproduced branch. Numbered steps on the same object, or **none** plus what was tried.

## Which PR introduced it, and why

Always present when class is `upgrade-regression` or `product regression`. Missing-capability that still fails in-house is product regression and always gets this heading.

Hunt during inspect ([inspect.md](./inspect.md)). When found, record: PR URL, key/title, merge date, the code/comment that introduced the behavior, and why it matches this ticket. Later PRs only if they modified the same line.

When the hunt completes with no match, still write this section: name the searches and **No introducing PR found**. Do not invent a URL.

When the hunt tools failed (`gh`/Jira non-zero, auth, unread comments), write that the hunt failed (command/auth). Do not write **No introducing PR found** as if the search completed empty.

### Env-only

`env-only` omits heading 3 entirely: first two `##` headings only, and **Which PR introduced it, and why** must not appear anywhere.

```markdown
## How to reproduce in-house

## Workaround
```

### Did-not-repro / blocked

Lead with **What we tried in-house**. Include Workaround only when one was found. Omit **Which PR introduced it, and why**.

### Paste skeleton (regression)

```markdown
## How to reproduce in-house

## Workaround

## Which PR introduced it, and why
```
