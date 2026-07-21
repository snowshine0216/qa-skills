// Pure decision core for the phase-0.5 UX preflight gate (spec §1).
// Browser driving lives in runPhase0_5.mjs; the login-wall MARKERS themselves
// are documented in references/ux-evidence-preflight.md and are the source of
// truth for the probe this module evaluates. No fs, no env, no browser here.

const RESOURCE_FAMILY = /^\/(design|file|board|proto|slides)\//
const WALL_PATH = /\/(login|email_only|logout)/

export function evaluateAuthMarkers(probe) {
  const p = probe || {}
  const pathname = String(p.pathname || '')
  const loginWall = WALL_PATH.test(pathname)
    || Boolean(p.hasEmailInput)
    || String(p.bodyText || '').includes('Log in to Figma to continue')
  const authenticated = !loginWall && RESOURCE_FAMILY.test(pathname)
  return { authenticated, loginWall }
}

export function decidePreflight({ figmaUrl, probe, allowProvisional }) {
  if (!figmaUrl) return { action: 'skip', marker: null }
  const { authenticated } = evaluateAuthMarkers(probe)
  if (authenticated) return { action: 'pass', marker: null }
  if (allowProvisional) return { action: 'provisional', marker: null }
  return { action: 'halt', marker: 'HALT_UX_PREFLIGHT' }
}

export function stampProvisional(task, now) {
  const existing = Array.isArray(task.provisional) ? task.provisional : []
  if (existing.some((m) => m.kind === 'figma-pending')) return task
  return { ...task, provisional: [...existing, { kind: 'figma-pending', created_at: now }] }
}
