import { join } from 'node:path'

const GENERATOR_FORBIDDEN_PATHS = Object.freeze([
  'skills/qa-plan-orchestrator/benchmarks/plan-quality',
  'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates',
  'docs/superpowers/specs',
  'docs/handoffs',
])
const failure = message => { throw new Error(`ANSWER_KEY_FIREWALL: ${message}`) }
const isSymlink = stat => stat?.isSymbolicLink?.() === true
const sameIdentity = (left, right) => left?.case_id === right?.case_id && left?.lane === right?.lane && left?.trial === right?.trial && left?.attempt === right?.attempt
const terminalReceipt = receipt => receipt?.qpo === 'terminal' && receipt?.phase7 === 'terminal' && receipt?.knowledge_hook === 'terminal'

const assertPath = path => {
  if (typeof path !== 'string' || path.length === 0) failure('evaluator and answer-set paths are required')
  return path
}

const assertNotSymlink = async ({ lstat }, path) => { if (isSymlink(await lstat(path))) failure(`symlinked path is forbidden: ${path}`) }

export const createAnswerKeyFirewall = ({ exists, lstat, verifyTerminal }) => {
  const assertGeneratorSealed = async ({ generatorRoot }) => {
    for (const path of GENERATOR_FORBIDDEN_PATHS) if (await exists(join(generatorRoot, path))) failure(`answer material must be physically absent from generator workspace: ${path}`)
  }
  const assertAccessible = async ({ identity, evaluatorPath, answerSetPath }) => {
    const receipt = await verifyTerminal(identity)
    if (!terminalReceipt(receipt)) failure('durable QPO terminal receipt must prove QPO, Phase 7, and knowledge hook completion')
    if (!sameIdentity(identity, receipt.identity)) failure('durable terminal receipt identity does not match this attempt')
    const paths = Object.freeze({ evaluatorPath: assertPath(evaluatorPath), answerSetPath: assertPath(answerSetPath) })
    await assertNotSymlink({ lstat }, paths.evaluatorPath)
    await assertNotSymlink({ lstat }, paths.answerSetPath)
    return paths
  }
  return Object.freeze({ assertGeneratorSealed, assertAccessible })
}
