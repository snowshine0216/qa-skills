// Approved-skill source-command registry and per-source-family check execution (Batch 4
// extraction from runtimeEnv.mjs). SOURCE_COMMANDS is the approval list: which skill is
// authorized for each source family, and how to resolve/run its availability+auth check.
import { spawnSync } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const SOURCE_COMMANDS = {
  jira: {
    approvedSkill: 'jira-cli',
    resolveCommand: ({ repoRoot }) => {
      const envPath = process.env.JIRA_CLI_SCRIPT
      if (envPath) return { command: envPath, args: ['me'] }
      const candidates = []
      if (repoRoot) {
        candidates.push(join(repoRoot, 'skills/jira-cli/scripts/jira-run.sh'))
      }
      const home = homedir()
      if (home) {
        candidates.push(join(home, '.openclaw/skills/jira-cli/scripts/jira-run.sh'))
      }
      for (const candidate of candidates) {
        try {
          accessSync(candidate, constants.F_OK)
          return { command: candidate, args: ['me'] }
        } catch {
          // continue to next candidate
        }
      }
      return null
    },
  },
  confluence: {
    approvedSkill: 'confluence',
    resolveCommand: ({ seedPageId } = {}) => {
      const command = process.env.CONFLUENCE_BIN || 'confluence'
      const args = seedPageId ? ['read', String(seedPageId)] : ['spaces']
      return { command, args }
    },
  },
  github: {
    approvedSkill: 'github',
    resolveCommand: () => {
      const envPath = process.env.GH_BIN
      if (envPath) return { command: envPath, args: ['auth', 'status'] }
      return { command: 'gh', args: ['auth', 'status'] }
    },
  },
  figma: {
    approvedSkill: 'browser',
    resolveCommand: () => null,
  },
}

function runCommand(command, args) {
  const useBashWrapper = command.includes('/')
  if (useBashWrapper) {
    return spawnSync('/bin/bash', [command, ...args], {
      encoding: 'utf8',
      env: process.env,
    })
  }

  return spawnSync(command, args, {
    encoding: 'utf8',
    env: process.env,
  })
}

export function extractConfluencePageId(url) {
  const match = String(url || '').match(/\/pages\/(\d+)/)
  return match ? match[1] : null
}

const isMissingBinary = result => result.error?.code === 'ENOENT'

function describeCommandFailure(result) {
  if (isMissingBinary(result)) return 'binary not found'
  return (result.stderr || result.stdout || 'command failed').trim() || 'command failed'
}

function blockedEntry({ sourceFamily, blockers, classifications, approvedSkill, resolved = null, authValidation = 'failed' }) {
  return {
    source_family: sourceFamily,
    approved_skill: approvedSkill || SOURCE_COMMANDS[sourceFamily]?.approvedSkill || 'unknown',
    availability_validation: resolved ? `${resolved.command} ${resolved.args.join(' ')}`.trim() : 'not resolved',
    auth_validation: authValidation,
    status: 'blocked',
    route_approved: false,
    blockers,
    reference_classifications: classifications,
  }
}

function passedEntry(sourceFamily, approvedSkill, classifications, availability, auth) {
  return {
    source_family: sourceFamily,
    approved_skill: approvedSkill,
    availability_validation: availability,
    auth_validation: auth,
    status: 'pass',
    route_approved: true,
    blockers: '—',
    reference_classifications: classifications,
  }
}

export function checkSourceFamily(sourceFamily, repoRoot, classifications, { seedPageId } = {}) {
  const contract = SOURCE_COMMANDS[sourceFamily]
  if (!contract) {
    return blockedEntry({ sourceFamily, blockers: 'unknown source family', classifications })
  }

  const resolved = contract.resolveCommand({ repoRoot, seedPageId })
  if (!resolved) {
    return passedEntry(sourceFamily, contract.approvedSkill, classifications, 'manual browser exploration', 'manual browser exploration')
  }

  const result = runCommand(resolved.command, resolved.args)
  if (result.status !== 0) {
    return blockedEntry({
      sourceFamily,
      blockers: describeCommandFailure(result),
      classifications,
      approvedSkill: contract.approvedSkill,
      resolved,
      authValidation: isMissingBinary(result) ? 'binary not found' : 'failed',
    })
  }

  return passedEntry(
    sourceFamily,
    contract.approvedSkill,
    classifications,
    `${resolved.command} ${resolved.args.join(' ')}`.trim(),
    `${resolved.command} returned success`,
  )
}
