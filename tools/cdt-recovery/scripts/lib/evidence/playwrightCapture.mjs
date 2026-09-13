const PNG_KINDS = { 'recovery-desktop': 'png-desktop', 'recovery-mobile': 'png-mobile' }
const NODE_LABELS = ['Customer issue', 'Introducing change', 'Affected artifact', 'Applicable tests', 'Investigation', 'Learning action']

const attachmentPath = (result, name) => result?.attachments?.find(row => row.name === name)?.path

export const readPlaywrightEvidence = ({ title, projectName, testResult, screenshotPath, readFile }) => {
  const tracePath = attachmentPath(testResult, 'trace')
  const kind = PNG_KINDS[projectName]
  if (testResult?.status !== 'passed' || !tracePath || !screenshotPath || !kind) {
    throw new Error(`Incomplete Playwright result: ${title}`)
  }
  if (title !== 'S0-REFERENCE-PARITY') {
    return { status: 'passed', tracePath, observations: [], artifacts: [{ kind, path: screenshotPath }] }
  }
  const proofPath = attachmentPath(testResult, 'six-node-order')
  const htmlPath = attachmentPath(testResult, 'reviewed-html')
  if (!proofPath || !htmlPath) throw new Error('Reference parity lacks DOM proof or reviewed HTML')
  const observation = JSON.parse(Buffer.from(readFile(proofPath)).toString('utf8'))
  if (observation.claimId !== 'six-node-order' || JSON.stringify(observation.nodeLabels) !== JSON.stringify(NODE_LABELS)) {
    throw new Error('Reference parity nodes are not in canonical DOM order')
  }
  return { status: 'passed', tracePath, observations: [observation],
    artifacts: [{ kind, path: screenshotPath }, { kind: 'html', path: htmlPath }] }
}
