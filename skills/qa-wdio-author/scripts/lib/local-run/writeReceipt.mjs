// I/O: persist the operator-visible local-green command (password empty).
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'

export const LOCAL_RUN_RECEIPT = 'local-run-command.txt'

export async function writeLocalRunReceipt(runDir, receiptText) {
  const receiptPath = join(runDir, LOCAL_RUN_RECEIPT)
  const body = String(receiptText).endsWith('\n') ? receiptText : `${receiptText}\n`
  await writeFileAtomic(receiptPath, body)
  return receiptPath
}
