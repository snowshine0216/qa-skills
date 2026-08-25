// I/O: build command, write receipt, run WDIO, evaluate local-green.
import { buildLocalRunCommand } from './buildLocalRunCommand.mjs'
import { evaluateLocalGreen } from './evaluateLocalGreen.mjs'
import { runWdio } from './runWdio.mjs'
import { writeLocalRunReceipt } from './writeReceipt.mjs'

export async function confirmLocalRun({ worktreePath, baseUrl, username, runDir, env }) {
  const command = buildLocalRunCommand({ worktreePath, baseUrl, username })
  const receiptPath = await writeLocalRunReceipt(runDir, command.receiptText)
  const result = runWdio({ command, env })
  return {
    command,
    receiptPath,
    exitCode: result.exitCode,
    stdout: result.stdout,
    verdict: evaluateLocalGreen({ exitCode: result.exitCode, stdout: result.stdout }),
  }
}
