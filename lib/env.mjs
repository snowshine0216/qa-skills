import { readFileSync, existsSync } from 'fs'
import { resolve, join } from 'path'
import { homedir } from 'os'

// Pure: merge two config objects, env vars win, empty/null/undefined treated as absent
export function mergeConfig(envVars, dotenvVars) {
  const present = (v) => v !== undefined && v !== null && v !== ''
  const base = Object.fromEntries(
    Object.entries(dotenvVars).filter(([, v]) => present(v))
  )
  const overrides = Object.fromEntries(
    Object.entries(envVars).filter(([, v]) => present(v))
  )
  return { ...base, ...overrides }
}

// Pure: throw if key is missing or empty
export function requireConfig(config, key) {
  const val = config[key]
  if (val === undefined || val === null || val === '') {
    throw new Error(
      `Missing required config: ${key}\n` +
      `Set it in your environment or in a .env file at the project root.\n` +
      `See .env.example for all required variables.`
    )
  }
  return val
}

// I/O: parse a .env file into a plain object.
// Lookup order: local path → ${QA_SKILLS_HOME:-~/.qa-skills}/.env (global fallback).
// env vars always win over dotenv values via mergeConfig — no file is read if local path exists.
export function loadDotenv(path = '.env') {
  const fullPath = resolve(path)
  if (existsSync(fullPath)) return parseDotenv(readFileSync(fullPath, 'utf8'))
  const globalEnv = join(
    process.env.QA_SKILLS_HOME ?? join(homedir(), '.qa-skills'),
    '.env'
  )
  if (existsSync(globalEnv)) return parseDotenv(readFileSync(globalEnv, 'utf8'))
  return {}
}

// Pure: parse dotenv file content into key/value pairs
function parseDotenv(content) {
  const result = {}
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    const raw = trimmed.slice(eq + 1).trim()
    result[key] = raw.replace(/^["']|["']$/g, '')
  }
  return result
}

// I/O: load merged config from env + .env file
function loadConfig() {
  const dotenv = loadDotenv()
  return mergeConfig(process.env, dotenv)
}

export function getTeamsConfig(config = loadConfig()) {
  return {
    webhookUrl: requireConfig(config, 'TEAMS_WEBHOOK_URL'),
    timeout: 10_000,
    maxRetries: 3,
  }
}

export function getFeishuConfig(config = loadConfig()) {
  return {
    appId: requireConfig(config, 'FEISHU_APP_ID'),
    appSecret: requireConfig(config, 'FEISHU_APP_SECRET'),
    defaultChatId: config.FEISHU_CHAT_ID ?? null,
  }
}

export function getJiraConfig(config = loadConfig()) {
  return {
    baseUrl: requireConfig(config, 'JIRA_BASE_URL'),
    email: requireConfig(config, 'JIRA_EMAIL'),
    token: requireConfig(config, 'JIRA_API_TOKEN'),
  }
}

// Pure: build Jenkins config for a named CI instance
export function getJenkinsConfig(config, ciLabel) {
  const prefix = `JENKINS_${ciLabel.toUpperCase().replace(/-/g, '_')}_`
  return {
    url: requireConfig(config, `${prefix}URL`),
    user: requireConfig(config, `${prefix}USER`),
    token: requireConfig(config, `${prefix}TOKEN`),
  }
}

// Pure: resolve Confluence read-client credentials from an env/.env config
// tuple. authType defaults to 'basic' (requires email); 'bearer' omits email
// entirely from the returned shape. Throws only when the tuple is incomplete
// for the chosen authType — callers (e.g. resolveConfluenceReadConfig) may
// catch and fall through to the CLI-profile origin.
export function getConfluenceConfig(config = loadConfig()) {
  const authType = config.CONFLUENCE_AUTH_TYPE || 'basic'
  const baseUrl = requireConfig(config, 'CONFLUENCE_BASE_URL')
  const token = requireConfig(config, 'CONFLUENCE_API_TOKEN')
  if (authType === 'bearer') return { baseUrl, authType, token }
  const email = config.CONFLUENCE_EMAIL || config.CONFLUENCE_API_EMAIL
  if (!email) {
    throw new Error(
      'Missing required config: CONFLUENCE_EMAIL (or CONFLUENCE_API_EMAIL)\n' +
      'Set it in your environment or in a .env file at the project root.\n' +
      'See .env.example for all required variables.'
    )
  }
  return { baseUrl, authType, email, token }
}
