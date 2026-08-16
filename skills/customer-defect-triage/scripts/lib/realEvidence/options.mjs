const COMMANDS = Object.freeze({
  prepare: [['--source-manifest', 'sourceManifest'], ['--exact-commit', 'exactCommit'], ['--output-dir', 'outputDir']],
  resume: [['--manifest', 'manifest'], ['--dispatch-receipt', 'dispatchReceipt'], ['--result', 'result'], ['--output-dir', 'outputDir']],
  verify: [['--evidence-dir', 'evidenceDir'], ['--expected-commit', 'expectedCommit'], ['--output', 'output']],
  review: [['--evidence-dir', 'evidenceDir'], ['--verification', 'verification'], ['--approved-by', 'approvedBy'], ['--output', 'output']],
  render: [['--attempt-version', 'attemptVersion'], ['--source-manifest', 'sourceManifest'], ['--source-records', 'sourceRecords'], ['--acceptance-output', 'acceptanceOutput'], ['--inventory-output', 'inventoryOutput']],
})

export const parseRealCommand = (command, args) => {
  const spec = COMMANDS[command]
  if (!spec || !Array.isArray(args) || args.length !== spec.length * 2) throw new Error('REAL_E2_USAGE')
  const allowed = new Map(spec)
  const result = {}
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]
    const key = allowed.get(name)
    const value = args[index + 1]
    if (!key || typeof value !== 'string' || !value || value.startsWith('--') || Object.hasOwn(result, key)) throw new Error('REAL_E2_USAGE')
    result[key] = value
  }
  if (Object.keys(result).length !== spec.length || (command === 'render' && !['v2', 'v3', 'v4', 'v5', 'v6', 'v7'].includes(result.attemptVersion))) throw new Error('REAL_E2_USAGE')
  return result
}
