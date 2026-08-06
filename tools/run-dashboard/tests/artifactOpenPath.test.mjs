// A canonical relocated artifact is represented ONCE in the ledger, marked
// `relocated/rejected`, but its bytes live at a different, timestamped path.
// `artifactOpenCandidate` is the pure selection rule (design §3.3); this file
// pins it and the server-edge confinement step around it, with NO real
// filesystem — `confineFile` is a plain function double, exactly as the
// interface requires so the selection logic stays testable without disk I/O.
import { describe, expect, it } from 'vitest'
import { artifactOpenCandidate, decorateArtifactOpenPaths } from '../artifactOpenPath.mjs'

const RUN_DIR = '/main/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T121337Z-20db7926'

const relocated = (over = {}) => ({
  path: `${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md`,
  sha256: 'identity-sha',
  present: false,
  artifact_state: 'relocated',
  relocated_to: `${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_160841Z`,
  ...over,
})

const present = (over = {}) => ({
  path: `${RUN_DIR}/coverage_spine.json`,
  sha256: 'spine-sha',
  present: true,
  artifact_state: 'present',
  relocated_to: null,
  ...over,
})

describe('artifactOpenCandidate — pure selection, no disk access', () => {
  it('proposes the relocation destination for a relocated, rejected artifact', () => {
    expect(artifactOpenCandidate(relocated())).toBe(`${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_160841Z`)
  })

  it('proposes the canonical path for an ordinary present artifact', () => {
    expect(artifactOpenCandidate(present())).toBe(`${RUN_DIR}/coverage_spine.json`)
  })

  it('proposes nothing for a missing_required artifact', () => {
    expect(artifactOpenCandidate({ path: `${RUN_DIR}/absent.json`, present: false, artifact_state: 'missing_required', relocated_to: null })).toBeNull()
  })

  it('proposes nothing for a skipped or not_applicable artifact', () => {
    for (const artifact_state of ['skipped', 'not_applicable', 'not_supplied']) {
      expect(artifactOpenCandidate({ path: `${RUN_DIR}/x.md`, present: false, artifact_state, relocated_to: null })).toBeNull()
    }
  })

  it('does not propose a relocation target when the state says relocated but no target was recorded', () => {
    expect(artifactOpenCandidate({ path: `${RUN_DIR}/x.md`, present: false, artifact_state: 'relocated', relocated_to: null })).toBeNull()
  })

  it('never inspects the disk — a bare object with no filesystem behind it is enough', () => {
    expect(() => artifactOpenCandidate(present())).not.toThrow()
  })

  it('returns null for a non-object input rather than throwing', () => {
    expect(artifactOpenCandidate(null)).toBeNull()
    expect(artifactOpenCandidate(undefined)).toBeNull()
  })
})

describe('decorateArtifactOpenPaths — server-edge confinement over the pure candidate', () => {
  it('adds the complete identity/open/served presentation contract for a relocated target', () => {
    const confineFile = (runDir, requested) => (runDir === RUN_DIR && requested.startsWith(RUN_DIR) ? requested : null)
    const sha256File = (path) => path.endsWith('.rejected-20260804_160841Z') ? 'served-relocation-sha' : null
    const [row] = decorateArtifactOpenPaths({ artifacts: [relocated()], runDir: RUN_DIR, confineFile, sha256File })

    expect(row.identity_path).toBe(`${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md`)
    expect(row.identity_sha256).toBe('identity-sha')
    expect(row.open_path).toBe(`${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_160841Z`)
    expect(row.served_path).toBe(row.open_path)
    expect(row.served_sha256).toBe('served-relocation-sha')
    // Canonical fields are preserved, not replaced — annotations key off `path`/identity_path.
    expect(row.path).toBe(`${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md`)
  })

  it('reuses identity_sha256 for a present canonical artifact without hashing', () => {
    // Non-relocated open targets are the identity file. Re-hashing every row
    // on /api/run stalls L2 on real runs — reuse the ledger digest instead.
    const confineFile = (_runDir, requested) => requested
    const sha256File = () => {
      throw new Error('sha256File must not be called for non-relocated open targets')
    }
    const [row] = decorateArtifactOpenPaths({ artifacts: [present()], runDir: RUN_DIR, confineFile, sha256File })
    expect(row.open_path).toBe(`${RUN_DIR}/coverage_spine.json`)
    expect(row.served_path).toBe(row.open_path)
    expect(row.served_sha256).toBe('spine-sha')
  })

  it('reuses identity_sha256 when confine realpaths the same identity file', () => {
    // On macOS `/tmp` → `/private/tmp`, confine returns a different string for
    // the identical inode. That must still count as non-relocated — no hash.
    const confineFile = (_runDir, requested) => requested.replace(`${RUN_DIR}/`, `/private${RUN_DIR}/`)
    const sha256File = () => {
      throw new Error('sha256File must not be called when open_path is the identity realpath')
    }
    const [row] = decorateArtifactOpenPaths({ artifacts: [present()], runDir: RUN_DIR, confineFile, sha256File })
    expect(row.open_path).toBe(`/private${RUN_DIR}/coverage_spine.json`)
    expect(row.served_path).toBe(row.open_path)
    expect(row.served_sha256).toBe('spine-sha')
  })

  it('hashes only when the confined open target is a distinct relocated path', () => {
    const confineFile = (_runDir, requested) => requested
    let hashCalls = 0
    const sha256File = (path) => {
      hashCalls += 1
      return path.endsWith('.rejected-20260804_160841Z') ? 'served-relocation-sha' : 'unexpected'
    }
    const [row] = decorateArtifactOpenPaths({ artifacts: [relocated()], runDir: RUN_DIR, confineFile, sha256File })
    expect(hashCalls).toBe(1)
    expect(row.served_sha256).toBe('served-relocation-sha')
  })

  it('produces null open and served fields for a dangling relocation target', () => {
    // The confiner stands in for the real one: it returns null for anything
    // that does not resolve to a real file, exactly what a dangling
    // `.rejected-*` destination looks like at the server edge.
    const confineFile = () => null
    const [row] = decorateArtifactOpenPaths({ artifacts: [relocated()], runDir: RUN_DIR, confineFile })
    expect(row.open_path).toBeNull()
    expect(row.served_path).toBeNull()
    expect(row.served_sha256).toBeNull()
  })

  it('produces no open_path for a relocation target the confiner reports as outside the run', () => {
    const outside = relocated({ relocated_to: '/etc/passwd' })
    const confineFile = (runDir, requested) => (requested.startsWith(runDir) ? requested : null)
    const [row] = decorateArtifactOpenPaths({ artifacts: [outside], runDir: RUN_DIR, confineFile })
    expect(row.open_path).toBeNull()
    expect(row.served_path).toBeNull()
    expect(row.served_sha256).toBeNull()
  })

  it('never calls confineFile for an artifact with no candidate at all', () => {
    let calls = 0
    const confineFile = () => { calls += 1; return null }
    const [row] = decorateArtifactOpenPaths({
      artifacts: [{ path: `${RUN_DIR}/absent.json`, present: false, artifact_state: 'missing_required', relocated_to: null }],
      runDir: RUN_DIR,
      confineFile,
    })
    expect(row.open_path).toBeNull()
    expect(calls).toBe(0)
  })

  it('decorates every row in the array, preserving order', () => {
    const confineFile = (runDir, requested) => requested
    const rows = decorateArtifactOpenPaths({ artifacts: [present(), relocated()], runDir: RUN_DIR, confineFile })
    expect(rows.map((row) => row.identity_path)).toEqual([
      `${RUN_DIR}/coverage_spine.json`,
      `${RUN_DIR}/context/review_delta_BCIN-8194_phase5a_r1.md`,
    ])
  })

  it('tolerates a non-array artifacts value rather than throwing', () => {
    expect(decorateArtifactOpenPaths({ artifacts: null, runDir: RUN_DIR, confineFile: () => null })).toEqual([])
  })
})
