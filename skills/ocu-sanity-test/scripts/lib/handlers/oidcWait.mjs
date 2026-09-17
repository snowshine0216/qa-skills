// Interactive OIDC login wait. The script cannot drive an unknown identity-provider form (and must
// never type the user's password), so in oidc mode it opens a headed browser, prompts the operator
// to finish the login by hand, and polls the surface's "authenticated home" check until it turns
// true. Effectful (runs agent-browser via ctx.runCommand); the poll sleep uses `wait <ms>` so no
// busy loop. Shared by ensureLoggedIn (Library) and biWebLogin (BI Web).
import { evalValue } from './domHelpers.mjs'

const DEFAULT_ATTEMPTS = 100 // × 3s ≈ 5 minutes
const DEFAULT_INTERVAL_MS = 3000

export async function waitForAuthenticatedHome(ctx, checkExpr, label, opts = {}) {
  const attempts = opts.attempts ?? DEFAULT_ATTEMPTS
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS
  const prompt = opts.prompt ?? '[OIDC] Complete the login in the browser window. Waiting for'
  const failure = opts.failure ?? `${label} did not appear — OIDC login not completed in time`
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const budgetS = Math.round((attempts * intervalMs) / 1000)
  process.stderr.write(
    `\n${prompt} ${label} (up to ${budgetS}s)...\n`,
  )
  for (let i = 0; i < attempts; i++) {
    if (evalValue(ctx, checkExpr) === true) return { status: 'ok' }
    run(['wait', intervalMs])
  }
  return { status: 'fail', actual: failure }
}
