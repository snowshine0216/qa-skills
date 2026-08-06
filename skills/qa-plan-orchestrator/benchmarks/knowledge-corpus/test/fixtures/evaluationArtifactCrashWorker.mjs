import { readFile, writeFile } from 'node:fs/promises'
import { writeEvaluationArtifacts } from '../../lib/suiteRunner.mjs'

const [outputDir, readyPath, resultPath] = process.argv.slice(2)
const result = JSON.parse(await readFile(resultPath, 'utf8'))

await writeEvaluationArtifacts(outputDir, result, {
  beforePointerSwitch: async () => {
    await writeFile(readyPath, 'ready\n')
    await new Promise(resolve => setInterval(resolve, 60_000))
  },
})
