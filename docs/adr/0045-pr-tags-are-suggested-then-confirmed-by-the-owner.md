# PR tags are suggested by the collector and count only once the owner confirms them

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).

For every in-scope PR, the collector suggests tags: kind (from title and branch habit), human-assisted (always `false` at first), TCs fixed / not fixed (from the PR's results block) and LOC (additions + deletions). The owner confirms or corrects them in one daily batch, posted in QA Progress Reporter's chat after the 07:00 collect (D2, D3, D8–D11). Only confirmed tags feed metrics. Suggestions and confirmations are separate append-only store records. The latest confirmation revision wins, and each one keeps the chat message reference where the owner answered.

**Considered options:** GitHub labels set at PR time (rejected, D8: no GitHub writes, and labels can't carry TC counts); the agent self-reporting human assistance (rejected, D9: only the owner knows when they helped); the 1-minute per-fix review (rejected, D1).
**Consequences:** metrics lag by up to one day, and a PR nobody confirms never counts. Reports show confirmation coverage so the gap stays visible.
