import { readFile } from 'node:fs/promises'
import { writeCandidate } from './lib/candidates/write.mjs'
const allowed = ['root','runDir','id','finding','severity','changes','expectedText']
try {
  const [flag, path, ...extra] = process.argv.slice(2)
  if (flag !== '--input' || !path || extra.length) throw new Error('Usage: candidates.mjs --input FILE.json')
  const input = JSON.parse(await readFile(path,'utf8'))
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key=>!allowed.includes(key))) throw new Error('CANDIDATE_INPUT_INVALID')
  process.stdout.write(JSON.stringify(await writeCandidate(input))+'\n')
} catch(error) { process.stderr.write(error.message+'\n');process.exitCode=1 }
