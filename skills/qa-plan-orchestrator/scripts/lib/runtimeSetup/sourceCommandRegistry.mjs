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
    resolveCommand: () => {
      const envPath = process.env.CONFLUENCE_BIN
      if (envPath) return { command: envPath, args: ['spaces'] }
      return { command: 'confluence', args: ['spaces'] }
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

function blockedEntry(sourceFamily, blockers, classifications, approvedSkill = SOURCE_COMMANDS[sourceFamily]?.approvedSkill || 'unknown', resolved = null) {
  return {
    source_family: sourceFamily,
    approved_skill: approvedSkill,
    availability_validation: resolved ? `${resolved.command} ${resolved.args.join(' ')}`.trim() : 'not resolved',
    auth_validation: 'failed',
    status: 'blocked',
    route_approved: false,
    blockers,
    reference_classifications: classifications,
  }
}

export function checkSourceFamily(sourceFamily, repoRoot, classifications) {
  const contract = SOURCE_COMMANDS[sourceFamily]
  if (!contract) {
    return blockedEntry(sourceFamily, 'unknown source family', classifications)
  }

  const resolved = contract.resolveCommand({ repoRoot })
  if (!resolved) {
    return {
      source_family: sourceFamily,
      approved_skill: contract.approvedSkill,
      availability_validation: 'manual browser exploration',
      auth_validation: 'manual browser exploration',
      status: 'pass',
      route_approved: true,
      blockers: '—',
      reference_classifications: classifications,
    }
  }

  const result = runCommand(resolved.command, resolved.args)

  if (result.status !== 0) {
    const message = (result.stderr || result.stdout || 'command failed').trim()
    return blockedEntry(sourceFamily, message, classifications, contract.approvedSkill, resolved)
  }

  return {
    source_family: sourceFamily,
    approved_skill: contract.approvedSkill,
    availability_validation: `${resolved.command} ${resolved.args.join(' ')}`.trim(),
    auth_validation: `${resolved.command} returned success`,
    status: 'pass',
    route_approved: true,
    blockers: '—',
    reference_classifications: classifications,
  }
}
