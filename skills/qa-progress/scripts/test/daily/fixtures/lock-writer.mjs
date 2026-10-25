import { readFileSync } from 'node:fs'
import { runQaProgressCli } from '../../../lib/core/cli.mjs'
import { publishLatest } from '../../../lib/daily/package.mjs'
const [mode, inputPath, fixtureRoot, packagePath] = process.argv.slice(2)
const hold = () => new Promise(() => {
  const timer = setInterval(() => {}, 1000)
  process.send({ held: true }, error => { if (error) { clearInterval(timer); process.exit(1) } })
})
if (mode === 'run') {
  const result = await runQaProgressCli(['daily', '--input', inputPath, '--fixture-root', fixtureRoot,
    '--source-package', packagePath], { env: {}, dailyRenderer: hold })
  process.send({ result })
} else {
  const { paths, report } = JSON.parse(readFileSync(inputPath))
  publishLatest(paths, report, { fault: point => {
    if (point !== 'latest-locked') return
    process.send({ held: true })
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
  } })
  process.send({ finished: true })
}
