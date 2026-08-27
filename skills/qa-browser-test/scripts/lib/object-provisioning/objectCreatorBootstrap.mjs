import { join } from 'node:path'
import { buildSessionBootstrapBlock, BROWSER_UNIT_REQUIRED_ENV } from '../browser-session/sessionBootstrap.mjs'
import { buildCredentialsBlock, resolveCredentialsEnvFile } from '../browser-session/credentialsSource.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'

export const resolvedCreatorOptions = (opts) => ({
  ...opts,
  credentials: opts.credentials ?? resolveCredentialsEnvFile({ names: BROWSER_UNIT_REQUIRED_ENV }),
})

export const buildCreatorBootstrap = ({ runDir, headless, credentials, sessionName, sessionOwnerDir }) => [
  buildSessionBootstrapBlock({
    headless,
    sessionName: sessionName ?? deriveSessionName(runDir),
    configPath: join(runDir, 'context', 'playwright.config.json'),
    sessionOwnerDir,
  }),
  buildCredentialsBlock({
    envFile: credentials?.path ?? null,
    defines: credentials?.defines ?? false,
    names: BROWSER_UNIT_REQUIRED_ENV,
  }),
].join('\n')
