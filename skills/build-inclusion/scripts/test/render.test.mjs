import { describe, it, expect } from 'vitest'
import { renderCheckText } from '../lib/render.mjs'

const RESULT = {
  key: 'BCFR-6784',
  target: { label: 'env TEC' },
  verdict: 'not-included',
  nextAction: 'AWAIT_ENV_UPGRADE',
  hint: 'latest container X includes it',
  prs: [
    {
      repo: 'mstr-kiai/server', number: 15127, method: 'sha', verdict: 'not-included',
      evidence: { image: 'iserver', tag: 't477', deployed: 'bfc5cf732313', compareStatus: 'behind' },
      latest: { verdict: 'included', evidence: { tag: 't480' } },
      action: 'AWAIT_ENV_UPGRADE',
    },
    {
      repo: 'mstr-kiai/mojojs', number: 10752, method: 'fingerprint', verdict: 'unknown',
      evidence: {}, error: 'curl failed', action: 'UNKNOWN',
    },
  ],
}

describe('renderCheckText', () => {
  const text = renderCheckText(RESULT)
  it('heads with the key and target', () => {
    expect(text.split('\n')[0]).toBe('build-inclusion BCFR-6784 on env TEC')
  })
  it('summarises each PR with method, verdict, and evidence', () => {
    expect(text).toContain('mstr-kiai/server#15127  sha  not-included  iserver t477 commit bfc5cf73 (compare behind)')
    expect(text).toContain('    latest: included  t480')
    expect(text).toContain('mstr-kiai/mojojs#10752  fingerprint  unknown  error: curl failed')
  })
  it('lists the changed files a UI confirmation must cover', () => {
    const text3 = renderCheckText({
      ...RESULT,
      prs: [{
        repo: 'mstr-kiai/productstrings', number: 17589, method: 'ui', verdict: 'unknown', action: 'CONFIRM_IN_UI',
        reason: 'confirm in the UI', evidence: { changedFiles: ['A/Strings.fdb', 'B/Strings.fdb'] },
      }],
    })
    expect(text3).toContain('mstr-kiai/productstrings#17589  ui  unknown  confirm in the UI\n    confirm in UI: A/Strings.fdb, B/Strings.fdb')
  })
  it('describes snapshot and pin evidence', () => {
    const text2 = renderCheckText({
      ...RESULT,
      prs: [
        {
          repo: 'mstr-kiai/binsource', number: 1402, method: 'sha', verdict: 'included', action: 'VERIFY',
          evidence: { image: 'iserver', tag: 't680', imageBuiltAt: '11.6.1200.0146', snapshot: '11.6.1200.0146_installation_start', deployed: '11.6.1200.0146_installation_start', compareStatus: 'ahead' },
        },
        {
          repo: 'mstr-kiai/admin-rest', number: 11784, method: 'pin', verdict: 'included', action: 'VERIFY',
          evidence: { image: 'web-dossier', tag: 't878', webDossierCommit: 'd502d61aab05', pinnedArtifact: 'admin-rest', pinnedVersion: '11.6.1200.00457', pinBumpAt: '2026-11-20T15:18:29Z', mergedAt: '2026-11-19T10:37:30Z' },
        },
      ],
    })
    expect(text2).toContain('mstr-kiai/binsource#1402  sha  included  iserver t680 (first in container 11.6.1200.0146) snapshot 11.6.1200.0146_installation_start (compare ahead)')
    expect(text2).toContain('mstr-kiai/admin-rest#11784  pin  included  admin-rest 11.6.1200.00457 pinned by web-dossier d502d61a since 2026-11-20T15:18:29Z; PR merged 2026-11-19T10:37:30Z')
  })
  it('describes an admin-hub pin and a package pinned by RRE', () => {
    const text5 = renderCheckText({
      ...RESULT,
      prs: [
        {
          repo: 'mstr-kiai/workstation-homescreen-admin', number: 953, method: 'pin', verdict: 'included', action: 'VERIFY',
          evidence: { image: 'web-dossier', tag: 't261', pinnedBy: 'mstr-kiai/admin-hub', pinnedByCommit: 'a482b7ab82a6', pinnedArtifact: 'workstation-homescreen-admin', pinnedVersion: '11.7.0100.00014', pinBumpAt: '2026-11-30T08:20:35Z', mergedAt: '2026-11-26T09:37:49Z' },
        },
        {
          repo: 'mstr-modules/react-qualification-panel', number: 643, method: 'sha', verdict: 'included', action: 'VERIFY',
          evidence: { image: 'web-dossier', webDossierCommit: '3342000a', rreVersion: '1.2701.39', package: '@mstr/react-qualification-panel', packageVersion: '1.2701.6', deployed: 'v1.2701.6', compareStatus: 'ahead' },
        },
      ],
    })
    expect(text5).toContain('mstr-kiai/workstation-homescreen-admin#953  pin  included  workstation-homescreen-admin 11.7.0100.00014 pinned by admin-hub a482b7ab since 2026-11-30T08:20:35Z; PR merged 2026-11-26T09:37:49Z')
    expect(text5).toContain('mstr-modules/react-qualification-panel#643  sha  included  @mstr/react-qualification-panel 1.2701.6 via RRE 1.2701.39 via web-dossier 3342000a (compare ahead)')
  })
  it('prints the metadata update a PR needs', () => {
    const text3 = renderCheckText({ ...RESULT, prs: [{ ...RESULT.prs[0], requires: { metadataUpdate: '11.06.12.0000', files: ['CNFGPROP.PDS'] } }] })
    expect(text3).toContain('    requires: metadata update to 11.06.12.0000 (CNFGPROP.PDS)')
  })
  it('prints an unknown metadata requirement', () => {
    const text4 = renderCheckText({ ...RESULT, prs: [{ ...RESULT.prs[0], requires: { unknown: 'GitHub sent no patch for A.PDS' } }] })
    expect(text4).toContain('    requires: metadata update unknown: GitHub sent no patch for A.PDS')
  })
  it('names the branch and prints a PR warning when present', () => {
    const withBranch = renderCheckText({
      ...RESULT,
      branch: 'm2612',
      prs: [{ ...RESULT.prs[0], warning: 'PR merged into m2021, but the target runs m2612' }],
    })
    expect(withBranch.split('\n')[0]).toBe('build-inclusion BCFR-6784 on env TEC (branch m2612)')
    expect(withBranch).toContain('    warning: PR merged into m2021, but the target runs m2612')
  })
  it('ends with verdict, next action, and hint', () => {
    expect(text).toContain('verdict: not-included   nextAction: AWAIT_ENV_UPGRADE')
    expect(text.trim().split('\n').at(-1)).toBe('hint: latest container X includes it')
  })
})
