import { resolveFix } from '../../../../../fix-tracker/scripts/lib/resolve.mjs'
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { topology, target } from './fixtures.mjs'

export async function otherResolved(kind) {
  const rootPr = kind === 'package' ? { owner: 'mstr-modules', repo: 'react-report-editor', number: 7 } :
    { owner: 'mstr-kiai', repo: 'mojojs', number: 8 }
  const resolved = await resolveFix({ rootPr, topology, deps: {
    github: {
      prView: () => ({ merged: true, mergedAt: '2026-10-12T00:00:00Z', baseRefName: 'm2021', mergeCommit: 'fix' }),
      fileAtRef: () => JSON.stringify({ version: '1.2.3' }),
      commitsForPath: () => [{ sha: 'wd-fix', date: '2026-10-12T00:00:00Z', message: 'update react-report-editor version from 1.2.2 to 1.2.3' }],
      commitContains: (_repo, ancestor, descendant) => ['fix', 'wd-fix'].includes(ancestor) && ['fix', 'wd-fix'].includes(descendant),
    },
    jenkins: { listBuildRows: job => job.includes('mojojs') ? [{ number: 7, result: 'SUCCESS', version: 'mojo-1', checkoutSha: 'fix' }] :
      job.includes('stage-1-dev') ? [{ number: 10, result: 'SUCCESS', version: 'war-7', checkoutSha: 'wd-fix' }] :
        [{ number: 99, result: 'SUCCESS', version: 'image-99', checkoutSha: 'container' }] },
    artifacts: { embeddedArtifact: () => ({ version: 'war-7', commit_hash: 'wd-fix' }) },
    manifests: { webDossier: () => ({ BIWeb: { version: 'bi-7' } }),
      biweb: () => ({ MojoJS: { version: 'mojo-1', commit_hash: 'fix' } }), mojoCommit: () => null },
  } })
  const id = rootPr.owner + '/' + rootPr.repo + '#' + rootPr.number
  return { id, resolved, applicability: { state: 'known', applicable: true, sourceId: 'route-applicability',
    sha256: digestBytes('sanitized applicability'), rootPr, releaseLine: 'm2021', jiraKey: 'TEST-1', target,
    scope: 'agreed-prompt-scope', targetId: 'web-dossier-image', matchNumber: 99 } }
}
