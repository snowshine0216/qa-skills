import { createHash } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { convertXMindToMarkdown } from './convert.mjs'

const json = value => `${JSON.stringify(value, null, 2)}\n`

export async function repairXMind({ source, replacementPath, outputDir, approvedBy, limits }) {
  if (!isAbsolute(replacementPath)) throw new Error('repair requires an absolute replacement path')
  if (!approvedBy?.trim()) throw new Error('repair requires a named approver')
  const replacement = await readFile(replacementPath)
  const replacementSha256 = createHash('sha256').update(replacement).digest('hex')
  const outputPath = join(outputDir, 'xmindmark.md')
  const conversion = await convertXMindToMarkdown({ inputPath: replacementPath, outputPath, limits })
  if (conversion.status !== 'usable') return { status: 'failed', error: conversion.error }
  const record = {
    schema_version: 1,
    status: 'repaired',
    repairs: source.artifact_id,
    supersedes: source.artifact_id,
    original_source_sha256: source.content_sha256,
    replacement_sha256: replacementSha256,
    derived_sha256: conversion.sha256,
    parser: conversion.parser,
    approved_by: approvedBy.trim(),
    output_path: 'xmindmark.md',
  }
  await mkdir(outputDir, { recursive: true })
  await writeFile(join(outputDir, 'repair.json'), json(record), 'utf8')
  return record
}
