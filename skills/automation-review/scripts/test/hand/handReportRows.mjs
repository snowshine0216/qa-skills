// Test helper: the verdict rows of an automation-review HAND-REPORT.md, read straight from the
// markdown automation-review writes (`| Case | IDs | Verdict | Class | Notes |`, one row per
// check, lettered A, B, …). IDs list the representative TC first; `(inherited)` marks a sibling.
const ROW = /^\| [A-Z]\d* \|/

const idsOf = (cell) => cell.split(', ').map((id) => id.replace(/ \(inherited\)$/, ''))

export const handReportRows = (markdown) =>
  markdown.split('\n').filter((line) => ROW.test(line)).map((line) => {
    const [letter, ids, verdict, cls, notes] = line.slice(2, -2).split(' | ')
    return { letter, ids: idsOf(ids), verdict, class: cls, notes }
  })

/** [tc, verdict] per TC, siblings carrying their representative's verdict. */
export const tcVerdicts = (markdown) => handReportRows(markdown).flatMap((r) => r.ids.map((tc) => [tc, r.verdict]))

export const handReportWhen = (markdown) => (/^\*\*When:\*\* (\d{4}-\d{2}-\d{2})$/m.exec(markdown) ?? [])[1] ?? null
