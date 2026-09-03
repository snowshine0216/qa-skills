import { mkdirSync } from 'node:fs'
import { packetDigest } from './digest.mjs'
import { renderHaltMarkdown } from './haltMarkdown.mjs'
import { writeCreateOnce, writeJson, writeJsonCreateOnce } from './createOnce.mjs'
import {
  haltPath,
  outstandingPath,
  packetPath,
  roundDir,
  workbookPath,
} from './roundPaths.mjs'
import { writeClarificationWorkbookBuffer } from './workbook/writeWorkbook.mjs'

export async function emitClarificationRound({
  runDir,
  packet,
  resumeVerb = 'resume',
  featureId = null,
}) {
  const items = packet.items || []
  if (items.length === 0) return { proceed: true, transport: 'none' }
  const sha = packetDigest(packet)
  const transport = items.length === 1 ? 'inline' : 'workbook'
  const packetFile = packetPath(runDir, sha)
  const haltFile = haltPath(runDir, sha)
  const xlsxFile = transport === 'workbook' ? workbookPath(runDir, sha) : null
  mkdirSync(roundDir(runDir, sha), { recursive: true })
  writeJsonCreateOnce(packetFile, packet)
  if (xlsxFile) {
    const buffer = await writeClarificationWorkbookBuffer(packet, {
      digest: sha,
      originalPath: xlsxFile,
    })
    writeCreateOnce(xlsxFile, buffer)
  }
  writeCreateOnce(haltFile, renderHaltMarkdown({
    packetPath: packetFile,
    workbookPath: xlsxFile,
    askedItemCount: items.length,
    resumeVerb,
    featureId,
  }))
  writeJson(outstandingPath(runDir), {
    packet_sha256: sha,
    transport,
    packet_path: packetFile,
    workbook_path: xlsxFile,
    halt_path: haltFile,
    asked_item_count: items.length,
  })
  return {
    proceed: false,
    transport,
    packet_sha256: sha,
    packet_path: packetFile,
    workbook_path: xlsxFile,
    halt_path: haltFile,
    asked_item_count: items.length,
  }
}
