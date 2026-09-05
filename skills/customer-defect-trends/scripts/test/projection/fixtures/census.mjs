import { trendsRecord } from './record.mjs'

export const RESEARCH_02_RELEASE_COUNTS = {
  Never: 242,
  'Urgent Research': 99,
  '26.07': 43,
  '26.09': 37,
  '25.12': 36,
  '26.04': 35,
  '25.09': 32,
  '26.08': 30,
  '26.06': 29,
  '25.06': 27,
  '26.02': 27,
  '26.01': 26,
  '25.07': 25,
  '26.03': 25,
  '26.05': 21,
  '25.08': 20,
  Patch: 19,
  '25.10': 17,
  '25.03': 16,
  '25.11': 16,
  '26.10': 16,
  '23.12 (11.3.12)': 10,
  Roadmap: 10,
  '25.05': 8,
  '24.12': 6,
  '26.12': 5,
  '25.04': 4,
  '24.06': 3,
  '23.03 (11.3.9)': 2,
  '24.03': 2,
  '27-H1': 2,
  '25.02': 1,
  '25.06.01': 1,
  '25.12.01': 1,
  Unscheduled: 31,
  '': 12,
} // totals 936

const censusKey = (index) => `BCFR-C${String(index).padStart(4, '0')}`

const expandCounts = (counts) =>
  Object.entries(counts).flatMap(([name, volume]) => Array.from({ length: volume }, () => name))

export function censusRecords() {
  return expandCounts(RESEARCH_02_RELEASE_COUNTS).map((defectRelease, index) =>
    trendsRecord({
      key: censusKey(index + 1),
      defectRelease,
    }),
  )
}
