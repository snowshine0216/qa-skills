import { readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { repairXMind } from '../../../../../lib/xmind/repair.mjs'

const findAttachment = (manifest, artifactId) => manifest.pages
  .flatMap(page => page.attachments.map(attachment => ({ page, attachment })))
  .find(row => row.attachment.artifact_id === artifactId)

export async function runXMindRepair({ mirrorRoot, artifactId, replacementPath, approvedBy, limits }) {
  if (!isAbsolute(replacementPath)) throw new Error('--file must be an absolute path')
  const manifest = JSON.parse(await readFile(join(mirrorRoot, 'manifest.json'), 'utf8'))
  const found = findAttachment(manifest, artifactId)
  if (!found) throw new Error(`attachment artifact not found: ${artifactId}`)
  const outputDir = join(
    mirrorRoot, 'pages', String(found.page.page_id), 'attachments',
    String(found.attachment.attachment_id), 'versions',
    String(found.attachment.attachment_version), 'derived', 'repair',
  )
  return repairXMind({
    source: found.attachment,
    replacementPath,
    outputDir,
    approvedBy,
    limits,
  })
}
