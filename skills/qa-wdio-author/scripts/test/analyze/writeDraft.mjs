import { dirname } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { contractDraftPath } from '../../lib/contract/paths.mjs'

export async function writeDraft(runDir, contract) {
  const dest = contractDraftPath(runDir)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, `${JSON.stringify(contract, null, 2)}\n`, 'utf8')
  return dest
}
