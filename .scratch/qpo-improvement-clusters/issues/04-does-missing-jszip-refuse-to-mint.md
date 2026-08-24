# Does missing jszip refuse to mint?

Type: grilling
Status: open
Blocked by:

## Question

Phase 0 still imports `lib/xmind/archive.mjs` (`jszip`) after the run directory is minted. Harvest worktrees without root `node_modules` failed in ~120 ms with `ERR_MODULE_NOT_FOUND`, then waited on resume.

Does missing `jszip` (or missing root `node_modules`) refuse to mint the run, or mint and fail with an install command? What is the operator-facing message (`npm install` from repo root, not a stack dump)? Is this a Phase 0 preflight inside `run.sh`, or a shared worktree bootstrap that all skills use? Do not install Node via brew; nvm / `.nvmrc` stays the runtime.

## Comments
