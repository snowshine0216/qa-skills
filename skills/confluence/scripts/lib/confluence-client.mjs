import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export function validatePublishArgs({ pageId, spaceKey, title }) {
  if (pageId) return
  if (spaceKey && title) return
  if (spaceKey && !title) throw new Error('title is required when spaceKey is provided')
  throw new Error('Either pageId or spaceKey+title must be provided')
}

export async function updatePage(pageId, htmlPath) {
  await exec('confluence', ['update', pageId, '--file', htmlPath, '--format', 'storage'])
}

export async function upsertPage(spaceKey, title, htmlPath, parentId = null) {
  const args = ['create', '--space', spaceKey, '--title', title, '--file', htmlPath, '--format', 'storage']
  if (parentId) args.push('--parent', parentId)
  await exec('confluence', args)
}
