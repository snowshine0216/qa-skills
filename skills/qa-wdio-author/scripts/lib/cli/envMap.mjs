import { loadAuthorConfig } from './loadConfig.mjs'

const { environments, defaults } = loadAuthorConfig()

export const DEFAULT_ENV = defaults.default_env_alias
export const ENV_URLS = Object.freeze({ ...environments })
