# What is the multi-repo branch and PR convention?

Type: grilling
Status: resolved
Blocked by:

## Question

The proving run touches this qa-skills repo (the skill), `web-dossier` (spec/PO/XML), and possibly `application_jenkins_configfile` (only if a Groovy file must change — standing preference is reuse `libraryTest/Jenkinsfile_web.groovy`).

What branch names, PR titles, and merge order apply? Who opens the PRs (skill vs operator)? Destination is branches + PRs the operator merges; no auto-merge to protected main.

Does the WDIO PR have to merge before CI can go green (Jenkinsfile checks out `m2021` by default)? If CI must run from a feature branch, how is `Branch` set on the copied job?

## Answer

Three repos, three jobs. Bases are `qa-skills` `main`, web-dossier `m2021`, jenkins-config `master`. Operator merges; no auto-merge. Do not assign `bohu_mstr` (web-dossier squash auto-merge).

| Repo | Branch | PR | Who opens | Merge vs proving-run |
|---|---|---|---|---|
| **web-dossier** | WDIO branch `BCED-5250-item-info-description` from `origin/m2021` | `BCED-5250; add library item-info description tracer` into `m2021` | Skill at reserved `pr` | Opened before CI. Merge is **not** a CI-green gate. |
| **qa-skills** | keep `wayfinder/qa-wdio-author` | `/ship` `vX.Y.Z feat: …` into `main` | Implementing agent when the skill exists — **not** a proving-run stage | Independent of Tracer CI-green. |
| **jenkins-config** | none for the tracer | none | — | If Groovy ever changes: `<FEATURE>-<slug>` from `master`, same title shape, **merge to `master` before `ci_run`** (job SCM is `*/master`). |

**Author checkout.** Skill `git worktree add` from `/Users/xuyin/Documents/Repository/web-dossier` (do not move that HEAD off `m2021`):

`/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description`

`author` and `local_run` use that worktree. Re-author reuses the worktree, branch, and PR.

**`pr`.** Commit (`BCED-5250; …` lowercase) + push to `mstr-kiai/web-dossier` + `gh pr create --base m2021`. No extra halt. No auto-merge.

**CI `Branch`.** Branch-first. Copied job **stored default stays `m2021`**. Proving-run trigger is `jenkins.mjs --ci web_dossier_ci build --job "<destination>" --params '{"Branch":"BCED-5250-item-info-description"}'`. Halt-checklist still confirms the stored default is `m2021`. Later: `<FEATURE>-<suite-slug>` as both git branch and trigger `Branch`. See [ADR 0031](../../../docs/adr/0031-proving-run-ci-checks-out-the-wdio-branch.md).

## Comments

### Round 1 (agreed)

- **Who opens:** Skill opens the web-dossier PR at reserved stage `pr`. jenkins-config: no PR unless Groovy changed; if it did, same rule. qa-skills is not opened by a proving run (`/ship` from `wayfinder/qa-wdio-author` → `main` when implementation is ready). Operator merges; no auto-merge.
- **CI-green vs merge:** Branch-first. Proving-run CI checks out the unmerged WDIO branch. CI-green does not wait for merge to `m2021`.
- **Where `author` writes:** Skill-managed git worktree off `origin/m2021`. Do not move the operator's Documents checkout off `m2021`.

### Round 2 (agreed)

- **Jenkins `Branch`:** Trigger `--params`; stored job default stays `m2021`.
- **WDIO branch name:** `BCED-5250-item-info-description`; later `<FEATURE>-<suite-slug>`; reuse on re-author.
- **PR title:** `BCED-5250; add library item-info description tracer`.
- **Worktree:** `/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description`.
- **`pr`:** commit + push + `gh pr create --base m2021`; no extra halt; no auto-merge.
- **Merge order:** jenkins-config none (or to `master` before `ci_run` if Groovy changes); web-dossier merge not a CI gate; qa-skills `/ship` independent.
