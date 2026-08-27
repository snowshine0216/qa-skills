// PURE: WEB_DOSSIER_ROOT / QA_WDIO_WORKTREE resolvers. Blank override → ''.
const override = (env, key) => String(env?.[key] ?? '').trim()

export function resolveWebDossierRoot(env = {}) {
  return override(env, 'WEB_DOSSIER_ROOT')
}

export function resolveWdioWorktree(env = {}) {
  return override(env, 'QA_WDIO_WORKTREE')
}
