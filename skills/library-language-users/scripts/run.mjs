// skills/library-language-users/scripts/run.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv, redact } from './lib/env.mjs'
import { loadLanguageConfig, parseCliLanguages } from './lib/config.mjs'
import * as rest from './lib/rest.mjs'
import { ensureBaseLanguage } from './lib/languages.mjs'
import { ensureUser } from './lib/users.mjs'
import { setMyLanguage } from './lib/browserSetLanguage.mjs'
import { runCommand } from './lib/agentBrowser.mjs'
import { renderReport } from './lib/report.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT_ROOT = join(resolveMainRepoRoot({ env: process.env }), 'output', 'library-language-users')

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') out.config = argv[++i]
    else if (argv[i] === '--languages') out.languages = argv[++i]
    else if (argv[i] === '--run-id') out.runId = argv[++i]
  }
  return out
}

function newRunId(date) {
  return date.toISOString().replace(/[:.]/g, '-')
}

function entryLabel(entry) {
  return entry.name ?? String(entry.lcid)
}

async function main() {
  const config = loadEnv(process.env) // throws the reminder (-> exit 1) if anything is missing
  const opts = parseArgs(process.argv.slice(2))
  const headed = process.env.LIB_HEADED === '1'

  const configPath = opts.config
    ? isAbsolute(opts.config)
      ? opts.config
      : join(process.cwd(), opts.config)
    : join(SKILL_DIR, 'config', 'languages.json')
  const entries = opts.languages ? parseCliLanguages(opts.languages) : loadLanguageConfig(configPath)

  const id = opts.runId ?? newRunId(new Date())
  const runDir = join(OUTPUT_ROOT, id)
  const shotsDir = join(runDir, 'screenshots')
  mkdirSync(shotsDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ runId: id, config: redact(config), entries }, null, 2))

  const session = await rest.login(config.baseUrl, config.adminUser, config.adminPass)
  const languages = await rest.listLanguages(config.baseUrl, session)

  const results = []
  let browserFailed = false

  for (const entry of entries) {
    let base, baseRes, userRes
    try {
      baseRes = await ensureBaseLanguage(rest, { baseUrl: config.baseUrl, session, entry, languages })
      base = baseRes.language
      if (baseRes.status === 'created') languages.push(base)
      userRes = await ensureUser(rest, {
        baseUrl: config.baseUrl,
        session,
        sourceUser: config.sourceUser,
        password: config.newUserPass,
        abbreviation: base.languageAbbreviation,
      })
    } catch (err) {
      results.push({
        base: entryLabel(entry),
        languageStatus: 'error',
        username: '-',
        userStatus: '-',
        langSet: '-',
        note: `REST: ${err.message}`,
      })
      continue
    }

    const shot = join(shotsDir, `${userRes.username}.png`)
    let langSet = 'fail'
    let note = ''
    try {
      runCommand(['close', '--all']) // fresh browser session per user
      await setMyLanguage({
        baseUrl: config.baseUrl,
        username: userRes.username,
        password: config.newUserPass,
        languageName: base.name,
        languageId: base.id,
        screenshotPath: shot,
        headed,
      })
      langSet = 'ok' // setMyLanguage verifies the read-back internally or throws
    } catch (err) {
      langSet = 'fail'
      browserFailed = true
      note = err.message
      writeFileSync(
        join(runDir, `failure-${userRes.username}.json`),
        JSON.stringify(
          { entry, base, username: userRes.username, error: err.message, ts: new Date().toISOString() },
          null,
          2,
        ),
      )
    }

    results.push({
      base: base.name,
      languageStatus: baseRes.status,
      username: userRes.username,
      userStatus: userRes.status,
      langSet,
      note,
    })
    if (browserFailed) break // stop on first browser failure; leave the daemon alive for the analyst
  }

  writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(runDir, 'report.md'), renderReport(id, results))

  if (browserFailed) {
    console.error(`BROWSER STEP FAILED. See ${join(runDir, 'report.md')} and failure-*.json`)
    process.exit(2)
  }
  runCommand(['close', '--all'])
  console.log(`library-language-users DONE: ${results.length} entries. Report: ${join(runDir, 'report.md')}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
