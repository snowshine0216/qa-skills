# Jenkins Runtime Entrypoints Reference

## Canonical Entrypoints

- Shell wrapper (NVM-aware): `skills/jenkins/scripts/run.sh`
- Node.js CLI: `skills/jenkins/scripts/jenkins.mjs`

## Wrapper Script Boundary Guidance

Wrapper scripts should:
1. Call canonical entrypoints only (`jenkins.mjs`).
2. Avoid importing internal modules that are not entry-safe.
3. Fail fast when required env vars/config are missing.

## Configuration Pattern

All env vars are prefixed by instance label:

```
JENKINS_<LABEL>_URL   — base URL (no trailing slash)
JENKINS_<LABEL>_USER  — username
JENKINS_<LABEL>_TOKEN — API token
```

Label is passed via `--ci <label>`. If omitted, `JENKINS_DEFAULT_CI` is used.

## Change Checklist

- [ ] Canonical entrypoint inventory still accurate
- [ ] Wrapper scripts updated
- [ ] `.env.example` updated with new instance labels
- [ ] Startup smoke test: `node skills/jenkins/scripts/jenkins.mjs --help`

## Examples

### Server entrypoint path changed

If the Node.js entry moves, update `run.sh` to reflect the new path.

### New required env variable

1. Add validation in `jenkins.mjs` via `getJenkinsConfig` / `resolveConfig`.
2. Update `.env.example` and this reference doc.
3. Add a failing-path test in `jenkins.test.mjs`.

### Wrapper script calling internal module

Route via `jenkins.mjs` CLI flags, not internal module imports.
