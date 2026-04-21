// isolation.mjs — per-case isolated runDir and env sanitization.
//
// Anthropic's playbook: "Each trial should be 'isolated' by starting from a
// clean environment." This module is the enforcement point.
//
// Deny list covers:
//   - auth creds that could cascade across parallel trials if a test writes to
//     a shared service
//   - webhook URLs that would fire notifications during eval runs
//   - API tokens that could be rate-limited across runs

import { mkdir, cp, rm } from 'node:fs/promises'
import { join } from 'node:path'

const DEFAULT_DENYLIST = new Set([
  'JIRA_API_TOKEN', 'JIRA_EMAIL',
  'CONFLUENCE_API_TOKEN',
  'GH_TOKEN', 'GITHUB_TOKEN',
  'ANTHROPIC_API_KEY', 'OPENAI_API_KEY',
  'TEAMS_WEBHOOK_URL', 'FEISHU_WEBHOOK_URL',
  'JENKINS_USER', 'JENKINS_API_TOKEN',
])

function sanitizePathSegment(value) {
  const sanitized = String(value ?? '')
    .replace(/\0/g, '_')
    .replace(/[\\/]+/g, '_')
    .replace(/\.\./g, '__')
  if (sanitized === '' || sanitized === '.') return '_'
  return sanitized
}

export async function allocIsolatedRunDir({ root, adapter, runId, caseId, fixtureDir }) {
  const runDir = join(root, sanitizePathSegment(adapter), sanitizePathSegment(runId), sanitizePathSegment(caseId))
  await mkdir(runDir, { recursive: true })
  if (fixtureDir) {
    await cp(fixtureDir, runDir, { recursive: true, force: true })
  }
  return runDir
}

export function sanitizeEnv(env, { stubBridge = false, denylist = DEFAULT_DENYLIST } = {}) {
  const out = {}
  for (const [k, v] of Object.entries(env || {})) {
    if (denylist.has(k)) continue
    out[k] = v
  }
  if (stubBridge) out.SPAWN_BRIDGE = 'stub'
  return out
}

export async function cleanupRunDir(runDir) {
  await rm(runDir, { recursive: true, force: true })
}
