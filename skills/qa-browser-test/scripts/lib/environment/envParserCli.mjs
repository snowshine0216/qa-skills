#!/usr/bin/env node
// CLI wrapper around envParser.buildEnvs.
//
// Usage:
//   node envParserCli.mjs [--library-url <v>]... [--library-user <v>]...
//                         [--webstation-url <v>]... [--webstation-user <v>]...
//                         [--bi-url <v>]... [--bi-user <v>]...
//                         [--shared-user <v>]... --write-exports <path>
//
// Reads QA_LIBRARY_*_*, QA_WEBSTATION_*_*, QA_BI_*_* env vars for env-var form.
// Writes shell `export` statements to --write-exports file. Caller (run.sh) sources it.
//
// Success: exit 0, file contains exports for QA_BROWSER_ENVS_JSON (the envs without
//          passwords) and every QA_<ROLE>_<SLOT>_PASS (+ USER, URL) env var required.
// Failure: exit 1 with a human-readable error on stderr.

import { writeFileSync } from 'node:fs'
import { buildEnvs, stripPasswords, EnvParseError } from './envParser.mjs'
import { parseProfileFlags } from './profileCli.mjs'
import { homedir } from 'node:os'
import { join as pathJoin } from 'node:path'

function parseArgv(argv) {
  const collect = {
    libraryUrls: [],
    libraryUsers: [],
    webstationUrls: [],
    webstationUsers: [],
    biUrls: [],
    biUsers: [],
    sharedUsers: [],
  }
  const flagMap = {
    '--library-url': 'libraryUrls',
    '--library-user': 'libraryUsers',
    '--webstation-url': 'webstationUrls',
    '--webstation-user': 'webstationUsers',
    '--bi-url': 'biUrls',
    '--bi-user': 'biUsers',
    '--shared-user': 'sharedUsers',
  }
  let writeExportsPath = null
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (flag === '--write-exports') {
      writeExportsPath = argv[++i]
      continue
    }
    const key = flagMap[flag]
    if (!key) {
      throw new EnvParseError(`Unknown flag: ${flag}`)
    }
    const val = argv[++i]
    if (typeof val !== 'string') {
      throw new EnvParseError(`${flag} requires a value`)
    }
    collect[key].push(val)
  }
  return { collect, writeExportsPath }
}

// Pure: shell-escape a string for single-quoted safe assignment.
function shellEscape(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

/**
 * Pure: parse argv into opts for use by the stage pipeline.
 * Handles --profile-* flags (delegating to profileCli.parseProfileFlags)
 * and --profiles-list / --profiles-delete short-circuits.
 */
export function parseCliArgs(argv) {
  const opts = {}

  const profileFlags = parseProfileFlags(argv)

  // --profile-registry is a plain path value (not name=value)
  let registryPath = null
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--profile-registry') { registryPath = argv[++i] }
  }
  if (!registryPath) {
    registryPath = pathJoin(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
  }

  opts.profiles = {
    cliDefault: profileFlags.cliDefault,
    registryPath,
    overrides: profileFlags.overrides,
    supporting: profileFlags.supporting,
  }

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--profiles-list') opts.profilesListMode = true
    if (argv[i] === '--profiles-delete') opts.profilesDeleteMode = argv[++i]
  }

  return opts
}

function main() {
  const argv = process.argv.slice(2)
  let parsed
  try {
    parsed = parseArgv(argv)
  } catch (err) {
    process.stderr.write(`[envParser] ${err.message}\n`)
    process.exit(1)
  }
  if (!parsed.writeExportsPath) {
    process.stderr.write('[envParser] --write-exports <path> is required\n')
    process.exit(1)
  }

  let result
  try {
    result = buildEnvs({
      ...parsed.collect,
      envVars: process.env,
    })
  } catch (err) {
    if (err instanceof EnvParseError) {
      process.stderr.write(`[envParser] ${err.message}\n`)
      process.exit(1)
    }
    throw err
  }

  const stripped = stripPasswords(result.envs)
  const envsJson = JSON.stringify(stripped)

  const lines = [
    `export QA_BROWSER_ENVS_JSON=${shellEscape(envsJson)}`,
  ]
  for (const [key, value] of Object.entries(result.passwords)) {
    lines.push(`export ${key}=${shellEscape(value)}`)
  }
  // Also export the resolved user/url env vars for convenience (mirrors the flag form).
  // Defence-in-depth: re-assert the slot name regex before rendering a shell identifier.
  // buildEnvs has already validated flag-provided slots, but envParser accepts env-var
  // slots through a looser path — a defensive check here prevents any un-shell-safe
  // characters from landing in a generated `export` line.
  const SLOT_NAME_RE = /^[a-z][a-z0-9_]*$/
  for (const [role, roleEnv] of Object.entries(stripped)) {
    const prefix = role === 'bi_web' ? 'QA_BI' : `QA_${role.toUpperCase()}`
    for (const [slot, url] of Object.entries(roleEnv.urls || {})) {
      if (!SLOT_NAME_RE.test(slot)) {
        process.stderr.write(`[envParser] Refusing to export malformed slot name: ${role}.${slot}\n`)
        process.exit(1)
      }
      lines.push(`export ${prefix}_${slot.toUpperCase()}_URL=${shellEscape(url)}`)
    }
    for (const [slot, userSlot] of Object.entries(roleEnv.users || {})) {
      if (!SLOT_NAME_RE.test(slot)) {
        process.stderr.write(`[envParser] Refusing to export malformed slot name: ${role}.${slot}\n`)
        process.exit(1)
      }
      lines.push(`export ${prefix}_${slot.toUpperCase()}_USER=${shellEscape(userSlot.user)}`)
    }
  }

  writeFileSync(parsed.writeExportsPath, lines.join('\n') + '\n', { mode: 0o600 })
  process.exit(0)
}

import { realpathSync } from 'node:fs'
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  main()
}
