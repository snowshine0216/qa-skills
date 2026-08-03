import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { diagnoseXMindFile } from '../../../../../lib/xmind/diagnose.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'

const findAttachment = (manifest, artifactId) => manifest.pages
  .flatMap(page => page.attachments.map(attachment => ({ page, attachment })))
  .find(row => row.attachment.artifact_id === artifactId)

export const renderXMindDiagnosis = result => [
  `# XMind diagnosis — ${result.artifact_id}`,
  '',
  `- Title: ${result.title}`,
  `- MIME: ${result.media_type ?? 'unknown'}`,
  `- SHA-256: \`${result.sha256}\``,
  `- Size: ${result.size} bytes`,
  `- Magic: \`${result.magic}\``,
  `- Representation: ${result.representation}`,
  `- Limit result: **${result.limit_result}**`,
  `- Failure code: ${result.failure_code ?? 'none'}`,
  `- Release gate impact: ${result.release_gate_impact ? 'blocking' : 'none'}`,
  `- Reason: ${result.reason}`,
  '',
].join('\n')

export async function runXMindDoctor({ mirrorRoot, artifactId, outputPath, markdownPath, limits }) {
  const manifest = JSON.parse(await readFile(join(mirrorRoot, 'manifest.json'), 'utf8'))
  const found = findAttachment(manifest, artifactId)
  if (!found) throw new Error(`attachment artifact not found: ${artifactId}`)
  const inputPath = join(mirrorRoot, found.attachment.blob_path)
  if (!existsSync(inputPath)) throw new Error(`source blob is not hydrated: ${artifactId}`)
  const diagnosis = await diagnoseXMindFile({
    inputPath,
    mediaType: found.attachment.media_type,
    title: found.attachment.title,
    limits,
  })
  const result = { ...diagnosis, artifact_id: artifactId, page_id: found.page.page_id }
  if (outputPath) await atomicWriteJson(outputPath, result)
  if (markdownPath) {
    await mkdir(dirname(markdownPath), { recursive: true })
    await writeFile(markdownPath, renderXMindDiagnosis(result), 'utf8')
  }
  return result
}
