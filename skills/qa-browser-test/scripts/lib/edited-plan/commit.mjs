import { credentialValues } from '../execution-findings/redaction.mjs'
import { readJson, writeJsonAtomic as writeJson } from '../../../../../lib/json-io.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { confinedPath } from '../execution-findings/validation.mjs'
import { parseEditedPlanShard } from './parser.mjs'
import { redactResult, redactText, redactUnit } from './redaction.mjs'
import { validateEditedPlanResult } from './result.mjs'
import { tally } from './state.mjs'
import { assertCitedScreenshots, copyEditedPlanScreenshots } from './screenshots.mjs'
import { ledgerPath } from './store.mjs'
import { stagingDir } from './paths.mjs'
import { assertInputs, resolveCredentials } from './inputs.mjs'
import { assertScreenshotReferences, screenshotPrefix } from './screenshotReferences.mjs'
import { readExecutorHandoff } from '../execution-findings/resume.mjs'

export async function commitEditedPlanLocked({ runDir: absoluteRunDir, shard }) {
  assertInputs(absoluteRunDir, shard)
  const ledger = await readJson(ledgerPath(absoluteRunDir))
  const shardState = ledger?.shards?.[shard]
  const activeId = shardState?.active_request
  if (!activeId && shardState?.last_commit) return {
    status: shardState.last_commit.status,
    scenarioId: shardState.last_commit.scenario_id,
    alreadyCommitted: true,
    tally: tally(shardState.units),
  }
  if (!activeId) throw new Error('EDITED_PLAN_NO_ACTIVE_REQUEST')
  await readExecutorHandoff({ runDir: absoluteRunDir, selected: [{ id: activeId }] })
  const record = shardState.units.find((unit) => unit.scenario_id === activeId)
  const source = { text: await readFile(join(absoluteRunDir, 'test_progress', 'shards', shard), 'utf8') }
  const parsed = parseEditedPlanShard(source.text)
  const unit = parsed.units.find((row) => row.id === activeId)
  if (!unit || unit.sourceDigest !== record.source_digest) throw new Error('EDITED_PLAN_SOURCE_CHANGED: prepare again')
  const owner = shardState.session_owner_dir
  const credentials = await resolveCredentials(shardState.credentials_file, owner)
  const secrets = credentialValues(credentials.config)
  const normalizedUnit = redactUnit(unit, secrets)
  const output = confinedPath(absoluteRunDir, relative(absoluteRunDir, record.output_file))
  const raw = JSON.parse(await readFile(output, 'utf8'))
  validateEditedPlanResult(raw, normalizedUnit)
  const prefix = screenshotPrefix(activeId, shard, record.attempt)
  const sanitized = redactResult(raw, normalizedUnit, secrets, prefix)
  await writeFile(output, `${JSON.stringify(sanitized, null, 2)}\n`)
  assertScreenshotReferences(sanitized, prefix)
  await copyEditedPlanScreenshots({
    stagingDir: stagingDir(owner, activeId, shard, record.attempt), stagingRoot: owner, runDir: absoluteRunDir,
    scenarioId: activeId, shard, attempt: record.attempt, redactName: (name) => redactText(name, secrets),
  })
  await assertCitedScreenshots({
    result: sanitized, runDir: absoluteRunDir, scenarioId: activeId, shard, attempt: record.attempt,
  })
  const units = shardState.units.map((row) => row.scenario_id === activeId ? {
    ...row, status: sanitized.status, result: sanitized,
  } : row)
  const nextShard = {
    ...shardState, units, active_request: null,
    last_commit: {
      scenario_id: activeId, source_digest: record.source_digest,
      attempt: record.attempt, status: sanitized.status,
    },
  }
  await writeJson(ledgerPath(absoluteRunDir), { ...ledger, shards: { ...ledger.shards, [shard]: nextShard } })
  return { status: sanitized.status, scenarioId: activeId, tally: tally(units) }
}
