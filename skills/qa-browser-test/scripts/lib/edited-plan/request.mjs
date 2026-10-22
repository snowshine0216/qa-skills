import { readJson, writeJsonAtomic as writeJson } from '../../../../../lib/json-io.mjs'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { digestText } from './parser.mjs'
import { redactUnit } from './redaction.mjs'
import { buildEditedPlanPrompt } from './prompt.mjs'
import { buildEditedPlanManifest } from './manifest.mjs'
import { tally } from './state.mjs'
import { editedPlanDir, writeSnapshot } from './store.mjs'
import { requireSessionName } from '../browser-session/sessionName.mjs'
import { manifestPathFor, stagingDir } from './paths.mjs'
import { assertEditedPlanOutputs } from './outputConfinement.mjs'

export async function reuseActiveRequest({ priorShard, parsed, scenario, session, sessionOwnerDir,
  credentialsFile, runDir, shard }) {
  const activeId = priorShard.active_request
  if (!activeId) return null
  const record = priorShard.units.find((unit) => unit.scenario_id === activeId)
  const current = parsed.units.find((unit) => unit.id === activeId)
  const ownerConflict = sessionOwnerDir && resolve(sessionOwnerDir) !== priorShard.session_owner_dir
  const credentialConflict = credentialsFile && resolve(credentialsFile) !== priorShard.credentials_file
  if (!current || current.sourceDigest !== record.source_digest || (scenario && scenario !== activeId)
      || ownerConflict || credentialConflict) {
    throw new Error(`EDITED_PLAN_ACTIVE_REQUEST_CONFLICT: ${activeId} is still uncommitted`)
  }
  const manifestPath = manifestPathFor(runDir, shard)
  const manifest = await readJson(manifestPath)
  const request = manifest?.requests?.[0]
  if (!request || request.scenario_id !== activeId || (session && request.dispatch?.env?.QA_BROWSER_PW_SESSION !== session)) {
    throw new Error(`EDITED_PLAN_ACTIVE_REQUEST_CONFLICT: ${activeId} dispatch identity changed`)
  }
  return { record, session: request.dispatch.env.QA_BROWSER_PW_SESSION }
}

export async function writePreparedRequest(ctx) {
  const { runDir, shard, parsed, active, credentials, secrets, owner, run, scoped } = ctx
  const sourceUnit = parsed.units.find((row) => row.id === active.scenario_id)
  const unit = redactUnit(sourceUnit, secrets)
  const snapshotDir = join(editedPlanDir(runDir), 'source-snapshots', shard.replace(/\.md$/, ''))
  const snapshot = join(snapshotDir, `${unit.id}.${unit.sourceDigest}.md`)
  const manifestPath = manifestPathFor(runDir, shard)
  assertEditedPlanOutputs(runDir, [snapshot, active.output_file, manifestPath])
  const snapshotText = `${unit.body}\n`
  const snapshotDigest = digestText(snapshotText)
  await writeSnapshot(snapshot, snapshotText)
  await mkdir(dirname(active.output_file), { recursive: true })
  const sessionName = ctx.session ?? run.pw_session_name
  if (!sessionName) throw new Error('EDITED_PLAN_SESSION_REQUIRED: use --session or set run.pw_session_name')
  requireSessionName(sessionName, 'edited-plan prepare')
  const screenshot = stagingDir(owner, unit.id, shard, active.attempt)
  const prompt = buildEditedPlanPrompt({
    unit, runDir, sourceSnapshot: snapshot, sourceDigest: unit.sourceDigest,
    attempt: active.attempt, outputFile: active.output_file, session: sessionName,
    credentialsFile: credentials.path, credentialsDefineLane1: credentials.defines,
    secrets, sessionOwnerDir: owner, executionHandoff: ctx.executionHandoff,
    strategyRunDir: run.strategy_test_run_dir ?? join(runDir, 'strategy-test', 'edited-plan'), shard,
  })
  const manifest = buildEditedPlanManifest({
    unit, prompt, outputFile: active.output_file, attempt: active.attempt, session: sessionName,
    sourceSnapshot: snapshot, sourceDigest: unit.sourceDigest,
    snapshotDigest, screenshotDir: screenshot,
  })
  await writeJson(manifestPath, manifest)
  return { state: 'dispatch', manifestPath, request: manifest.requests[0], tally: tally(scoped) }
}
