import { join } from 'node:path'

export function clarificationDir(runDir) {
  return join(runDir, 'clarification')
}

export function outstandingPath(runDir) {
  return join(clarificationDir(runDir), 'outstanding.json')
}

export function decisionsPath(runDir) {
  return join(clarificationDir(runDir), 'decisions.json')
}

export function roundsDir(runDir) {
  return join(clarificationDir(runDir), 'rounds')
}

export function roundDir(runDir, packetSha256) {
  return join(roundsDir(runDir), packetSha256)
}

export function packetPath(runDir, packetSha256) {
  return join(roundDir(runDir, packetSha256), 'clarification-packet.json')
}

export function workbookPath(runDir, packetSha256) {
  return join(roundDir(runDir, packetSha256), 'clarification-workbook.xlsx')
}

export function haltPath(runDir, packetSha256) {
  return join(roundDir(runDir, packetSha256), 'halt.md')
}

export function ingestProvenancePath(runDir, packetSha256) {
  return join(roundDir(runDir, packetSha256), 'ingest.provenance.json')
}

export function ingestJsonPath(runDir, packetSha256) {
  return join(roundDir(runDir, packetSha256), 'ingest.json')
}
