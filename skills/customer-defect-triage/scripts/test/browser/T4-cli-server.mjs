import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { createTriageServer } from '../../lib/http/server.mjs'
import { readPreviousHourProjection } from '../../lib/deploy/hourProjection.mjs'
import { customerJourney, managed, outside, closed } from '../biIntake/journey-fixtures.mjs'

const journey = await customerJourney('Story')
await journey.refresh(managed)
const server = createTriageServer({
  readProjection: () => readPreviousHourProjection(join(journey.h.outputDir, 'runtime/hours')),
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
process.stdout.write(`T4 fixture URL http://127.0.0.1:${server.address().port}\n`)
const input = createInterface({ input: process.stdin })
for await (const command of input) {
  if (command === 'close') break
  const patch = { managed, outside, closed }[command]
  if (!patch) throw new Error('Unknown fixture transition')
  const refreshed = await journey.refresh(patch)
  process.stdout.write(`${command}: ${refreshed.projection.rows.length} durable rows\n`)
}
input.close()
await new Promise((resolve) => server.close(resolve))
