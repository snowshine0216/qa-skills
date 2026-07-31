import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  codexAgentFile,
  convertClaudeAgent,
  parseClaudeAgent,
} from '../lib/codex-agents/converter.mjs'

const repoRoot = resolve(import.meta.dirname, '..')
const sourceDir = join(repoRoot, '.claude', 'agents')
const targetDir = join(repoRoot, '.codex', 'agents')
const manifestPath = join(repoRoot, '.codex', 'claude-agent-migration.json')
const checkOnly = process.argv.slice(2).includes('--check')

const sourceFiles = () => readdirSync(sourceDir).filter((file) => file.endsWith('.agent.md')).sort()

const expectedAgents = () => sourceFiles().map((file) => convertClaudeAgent(
  parseClaudeAgent(readFileSync(join(sourceDir, file), 'utf8'), file),
))

const staleFiles = (agents) => agents.filter(({ name, toml }) => {
  const target = join(targetDir, codexAgentFile(name))
  return !existsSync(target) || readFileSync(target, 'utf8') !== toml
})

const readMigrationManifest = () => {
  if (!existsSync(manifestPath)) return { present: false, generatedProfiles: [] }
  const { generated_profiles: generatedProfiles } = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (!Array.isArray(generatedProfiles) || !generatedProfiles.every(isSafeProfileFile)) {
    throw new Error(`Invalid generated profile manifest: ${manifestPath}`)
  }
  return { present: true, generatedProfiles }
}

const obsoleteFiles = (agents, generatedProfiles) => {
  const expected = new Set(agents.map(({ name }) => codexAgentFile(name)))
  return generatedProfiles.filter((file) => !expected.has(file))
}

const isSafeProfileFile = (file) => /^[A-Za-z0-9._-]+\.toml$/.test(file)

const writeAtomically = (path, content) => {
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, content)
  renameSync(temporary, path)
}

const writeAgents = (agents, obsolete) => {
  mkdirSync(targetDir, { recursive: true })
  agents.forEach(({ name, toml }) => writeAtomically(join(targetDir, codexAgentFile(name)), toml))
  obsolete.forEach((file) => rmSync(join(targetDir, file)))
  writeAtomically(manifestPath, JSON.stringify({
    schema_version: 1,
    generated_profiles: agents.map(({ name }) => codexAgentFile(name)).sort(),
  }, null, 2) + '\n')
}

const agents = expectedAgents()
const stale = staleFiles(agents)
const migration = readMigrationManifest()
const obsolete = obsoleteFiles(agents, migration.generatedProfiles)

if (checkOnly && (!migration.present || stale.length > 0 || obsolete.length > 0)) {
  const staleNames = stale.map(({ name }) => name)
  const problems = [
    ...(!migration.present ? ['missing migration manifest'] : []),
    ...staleNames,
    ...obsolete,
  ]
  console.error(`Codex agent profiles are stale: ${problems.join(', ')}`)
  process.exitCode = 1
} else if (!checkOnly) {
  writeAgents(agents, obsolete)
}
