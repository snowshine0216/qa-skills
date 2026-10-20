// An issue a read returns twice (e.g. on two pages) is one member (T13-03 R10 Q1); the first one is kept.
export const uniqueByKey = issues => issues.filter((issue, index) => issues.findIndex(other => other.key === issue.key) === index)
