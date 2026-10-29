import { readFile, writeFile } from 'node:fs/promises'
import { writeEvaluationArtifacts } from '../../lib/suiteRunner.mjs'

const [outputDir, readyPath, resultPath, boundary = 'before-pointer-switch'] = process.argv.slice(2)
const result = JSON.parse(await readFile(resultPath, 'utf8'))
const stopAtBoundary = async () => {
  await writeFile(readyPath, 'ready\n')
  await new Promise(resolve => setInterval(resolve, 60_000))
}

await writeEvaluationArtifacts(outputDir, result, {
  ...(boundary === 'after-pointer-switch'
    ? { afterPointerSwitch: stopAtBoundary }
    : { beforePointerSwitch: stopAtBoundary }),
})
