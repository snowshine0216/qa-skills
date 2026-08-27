// I/O: create contract.config_path only when the dest is absent.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { renderContractConfigXml } from './renderContractConfigXml.mjs'

export function configNeedsRewrite({ existingText } = {}) {
  return existingText == null
}

export async function updateConfigXml({ worktreePath, contract } = {}) {
  const relative = String(contract?.config_path ?? '').trim()
  if (!relative) return { path: null, written: false }
  const dest = join(worktreePath, relative)
  const existingText = await fileExists(dest) ? await readFile(dest, 'utf8') : null
  if (!configNeedsRewrite({ existingText })) {
    return { path: dest, written: false }
  }
  await writeFileAtomic(dest, renderContractConfigXml(contract?.selected_cases))
  return { path: dest, written: true }
}
