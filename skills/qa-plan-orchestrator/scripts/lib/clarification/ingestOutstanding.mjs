import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { clarificationIngestError, INGEST_CODES } from './errors.mjs'
import {
  ingestJsonPath,
  outstandingPath,
  packetPath,
  roundsDir,
  workbookPath,
} from './roundPaths.mjs'

export function readJsonFile(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function unusedRoundShas(runDir) {
  const root = roundsDir(runDir)
  if (!existsSync(root)) return []
  return readdirSync(root).filter((sha) => !existsSync(ingestJsonPath(runDir, sha)))
}

function reconstructOutstanding(runDir, sha) {
  const packetFile = packetPath(runDir, sha)
  const xlsxFile = workbookPath(runDir, sha)
  const hasWorkbook = existsSync(xlsxFile)
  return {
    packet_sha256: sha,
    transport: hasWorkbook ? 'workbook' : 'inline',
    packet_path: packetFile,
    workbook_path: hasWorkbook ? xlsxFile : null,
    asked_item_count: readJsonFile(packetFile).items.length,
  }
}

export function loadOutstanding(runDir) {
  const path = outstandingPath(runDir)
  if (existsSync(path)) return readJsonFile(path)
  const unused = unusedRoundShas(runDir)
  if (unused.length === 1) return reconstructOutstanding(runDir, unused[0])
  if (unused.length === 0) {
    throw clarificationIngestError(
      INGEST_CODES.MISSING_OUTSTANDING,
      'outstanding.json is missing and no unused round exists',
    )
  }
  throw clarificationIngestError(
    INGEST_CODES.AMBIGUOUS_UNUSED_ROUNDS,
    `outstanding.json is missing and multiple unused rounds exist: ${unused.join(', ')}`,
    { rounds: unused },
  )
}
