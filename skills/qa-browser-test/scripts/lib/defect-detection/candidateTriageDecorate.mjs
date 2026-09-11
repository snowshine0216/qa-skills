import { computeFingerprint } from './defectFingerprint.mjs'
import { signalKey } from './errorSignal.mjs'

export function attemptIdFromPath(resultPath) {
  const match = String(resultPath).match(/[/\\]attempts[/\\](\d+)[/\\]/)
  return match ? Number(match[1]) : 0
}

export function decorateCandidates(candidates, inspected, scenarioId) {
  const readable = inspected.filter((item) => item.readable)
  return candidates.map((candidate) => {
    const key = signalKey(candidate.signal)
    const matches = readable.filter((item) =>
      item.signals.some((signal) => signalKey(signal) === key))
    return {
      ...candidate,
      fingerprint: computeFingerprint({ source: candidate.signal.channel, signal: candidate.signal }),
      unitId: scenarioId,
      attemptIds: matches.map((item) => item.attemptId),
      evidence_paths: matches.map((item) => item.resultPath),
    }
  })
}
