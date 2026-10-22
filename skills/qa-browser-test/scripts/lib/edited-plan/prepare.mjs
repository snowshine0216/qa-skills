import { credentialValues } from '../execution-findings/redaction.mjs'
import { readJson, writeJsonAtomic as writeJson } from '../../../../../lib/json-io.mjs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseEditedPlanShard } from './parser.mjs'
import { redactLedger, redactUnit } from './redaction.mjs'
import { reconcileUnits, selectUnits, tally } from './state.mjs'
import { ledgerPath } from './store.mjs'
import { assertRunWideAdmission } from './admission.mjs'
import { outputFile } from './paths.mjs'
import { assertInputs, resolveCredentials } from './inputs.mjs'
import { reuseActiveRequest, writePreparedRequest } from './request.mjs'
import { captureEditedPlanExclusions } from './findings.mjs'
import { readExecutorHandoff } from '../execution-findings/resume.mjs'

function selectedRecords(records, selected) {
  const ids = new Set(selected.map((unit) => unit.id))
  return records.filter((record) => ids.has(record.scenario_id))
}

function ledgerBase(runDir, prior) {
  return prior ?? { schema_version: 'edited-plan/v1', execution_mode: 'edited_plan', run_dir: runDir, shards: {} }
}

async function loadSource(runDir, shard) {
  const path = join(runDir, 'test_progress', 'shards', shard)
  return { path, text: await readFile(path, 'utf8') }
}

export async function prepareEditedPlanLocked({ runDir: absoluteRunDir, shard, scenario, session, credentialsFile, sessionOwnerDir }) {
  assertInputs(absoluteRunDir, shard)
  const source = await loadSource(absoluteRunDir, shard)
  const parsed = parseEditedPlanShard(source.text)
  const executionHandoff = await readExecutorHandoff({ runDir: absoluteRunDir,
    selected: scenario ? parsed.units.filter((row) => row.id === scenario) : parsed.units })
  const selected = selectUnits(parsed.units, scenario)
  const run = await readJson(join(absoluteRunDir, 'run.json'), {})
  const priorLedger = ledgerBase(absoluteRunDir, await readJson(ledgerPath(absoluteRunDir)))
  const priorShard = priorLedger.shards[shard] ?? { units: [] }
  const owner = resolve(sessionOwnerDir ?? priorShard.session_owner_dir ?? process.cwd())
  const credentials = await resolveCredentials(credentialsFile ?? priorShard.credentials_file, owner)
  const secrets = credentialValues(credentials.config)
  const ledger = redactLedger(priorLedger, secrets)
  assertRunWideAdmission(ledger, shard)
  await captureEditedPlanExclusions({ runDir: absoluteRunDir, shard, units: parsed.units, secrets })
  const reused = await reuseActiveRequest({
    priorShard, parsed, scenario, session, sessionOwnerDir, credentialsFile,
    runDir: absoluteRunDir, shard,
  })
  if (reused) {
    const prepared = await writePreparedRequest({ runDir: absoluteRunDir, shard, parsed,
      active: reused.record, credentials, secrets, owner: priorShard.session_owner_dir,
      run, scoped: [reused.record], session: reused.session, executionHandoff })
    await writeJson(ledgerPath(absoluteRunDir), ledger)
    return prepared
  }
  const units = reconcileUnits(parsed.units.map((unit) => redactUnit(unit, secrets)), ledger.shards[shard]?.units, {
    outputFile: (id, attempt) => outputFile(absoluteRunDir, shard, id, attempt),
  })
  const scoped = selectedRecords(units, selected)
  const active = scoped.find((record) => record.status === 'pending') ?? null
  const nextShard = {
    shard, source_path: source.path, source_sha256: parsed.sourceDigest,
    selection: scenario ?? 'all', credentials_file: credentials.path,
    session_owner_dir: owner, units, active_request: active?.scenario_id ?? null,
  }
  const nextLedger = { ...ledger, shards: { ...ledger.shards, [shard]: nextShard } }
  if (!active) {
    await writeJson(ledgerPath(absoluteRunDir), nextLedger)
    return { state: 'complete', executionMode: 'edited_plan', tally: tally(scoped) }
  }
  const prepared = await writePreparedRequest({
    runDir: absoluteRunDir, shard, parsed, active, credentials, secrets, owner,
    run, scoped, session, executionHandoff,
  })
  await writeJson(ledgerPath(absoluteRunDir), nextLedger)
  return prepared
}
