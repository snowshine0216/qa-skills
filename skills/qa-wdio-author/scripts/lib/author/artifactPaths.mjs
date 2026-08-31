import { join } from 'node:path'

export const AUTHOR_WORK_DIR = 'work'
export const AUTHOR_SPAWN_MANIFEST = 'spawn_manifest_author.json'
export const AUTHOR_SPAWN_RECEIPT = 'author_spawn_receipt.json'
export const AUTHOR_COVERAGE_RECEIPT = 'author_coverage_receipt.json'
export const AUTHOR_DIFF_FILENAME = 'author-diff.txt'
export const AUTHOR_VALIDATION_FILENAME = 'author-validation.json'
export const AUTHOR_PROMPT_FILENAME = 'author.prompt.txt'

function workArtifact(runDir, name) {
  return join(runDir, AUTHOR_WORK_DIR, name)
}

export function authorManifestPath(runDir) {
  return workArtifact(runDir, AUTHOR_SPAWN_MANIFEST)
}

export function authorReceiptPath(runDir) {
  return workArtifact(runDir, AUTHOR_SPAWN_RECEIPT)
}

export function authorCoverageReceiptPath(runDir) {
  return workArtifact(runDir, AUTHOR_COVERAGE_RECEIPT)
}

export function authorDiffPath(runDir) {
  return workArtifact(runDir, AUTHOR_DIFF_FILENAME)
}

export function authorValidationPath(runDir) {
  return workArtifact(runDir, AUTHOR_VALIDATION_FILENAME)
}

export function authorPromptPath(runDir) {
  return workArtifact(runDir, AUTHOR_PROMPT_FILENAME)
}
