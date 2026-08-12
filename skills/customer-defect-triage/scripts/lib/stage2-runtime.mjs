export const STAGE2_DOMAIN_COMMANDS = Object.freeze([
  'consolidate', 'evaluate-triage', 'verify-spawn-resume', 'prepare-real-observation-capture',
  'resume-real-observation-capture', 'verify-real-spawn-resume', 'review-real-spawn-resume',
])

const unavailable = (command) => async () => ({ exitCode: 3, stdout: '', stderr: `Stage 2 command '${command}' is not implemented\n` })
const option = (args, name) => args[args.indexOf(name) + 1] ?? null
const run = (action, parse, usage) => async (args) => {
  const input = parse(args)
  if (Object.values(input).some((item) => !item)) return { exitCode: 1, stdout: '', stderr: `${usage}\n` }
  try { const result = await action(input); return { exitCode: 0, stdout: `${result.status ?? 'green'}\n`, stderr: '' } }
  catch (error) { return { exitCode: 3, stdout: '', stderr: `${error.message}\n` } }
}
const prepare = (args) => ({ sourceManifest: option(args, '--source-manifest'), exactCommit: option(args, '--exact-commit'), outputDir: option(args, '--output-dir') })
const resume = (args) => ({ manifest: option(args, '--manifest'), dispatchReceipt: option(args, '--dispatch-receipt'), result: option(args, '--result'), outputDir: option(args, '--output-dir') })
const verify = (args) => ({ evidenceDir: option(args, '--evidence-dir'), expectedCommit: option(args, '--expected-commit'), output: option(args, '--output') })
const review = (args) => ({ evidenceDir: option(args, '--evidence-dir'), verification: option(args, '--verification'), approvedBy: option(args, '--approved-by'), output: option(args, '--output') })
const resumeReal = async (input) => {
  const { validateRealEvidencePaths } = await import('./real-evidence.mjs')
  const paths = validateRealEvidencePaths({ outputDir: input.outputDir })
  if (input.manifest !== paths['manifest.json'] || input.dispatchReceipt !== paths['dispatch-receipt.json'] || input.result !== paths['validated-result.json']) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  return { status: 'awaiting_verification' }
}

export const stage2DomainHandlers = () => ({
  consolidate: unavailable('consolidate'), 'evaluate-triage': unavailable('evaluate-triage'), 'verify-spawn-resume': unavailable('verify-spawn-resume'),
  'prepare-real-observation-capture': run(async (input) => (await import('./real-evidence.mjs')).prepareRealEvidence(input), prepare, 'prepare-real-observation-capture requires --source-manifest --exact-commit --output-dir'),
  'resume-real-observation-capture': run(resumeReal, resume, 'resume-real-observation-capture requires --manifest --dispatch-receipt --result --output-dir'),
  'verify-real-spawn-resume': run(async (input) => (await import('./real-evidence.mjs')).verifyRealEvidence(input), verify, 'verify-real-spawn-resume requires --evidence-dir --expected-commit --output'),
  'review-real-spawn-resume': run(async (input) => (await import('./real-evidence.mjs')).reviewRealEvidence(input), review, 'review-real-spawn-resume requires --evidence-dir --verification --approved-by --output'),
})
