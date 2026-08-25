import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main } from './lib/full-report/cli.mjs'

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(`[locale-test full-summary] Error: ${error.message}`)
    process.exitCode = 1
  }
}
