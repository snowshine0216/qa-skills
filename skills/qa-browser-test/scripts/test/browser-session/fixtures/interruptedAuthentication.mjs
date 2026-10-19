import { ensureLanesAuthed } from '../../../lib/browser-session/ensureLanesAuthed.mjs'

process.on('message', async ({ runDir, envInfo }) => {
  try {
    await ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: async () => {
      process.send({ status: 'browser-effect-entered' })
      return new Promise(() => {})
    } })
  } catch (error) {
    process.send({ status: 'failed', message: error.message })
  }
})
