export const GOALS = Object.freeze([
  ['customer', 'Customer Issue Process'], ['feature', 'Feature Quality Accountability'],
  ['ai', 'AI Utilization and Automation'], ['learning', 'Learning & Capability'],
  ['release', 'Quality & Release Cadence'], ['collaboration', 'Global Collaboration'],
].map(pair => Object.freeze(pair)))
export const AUTHORITY_VERSIONS = Object.freeze([
  [925, '6116985243', '23e4ed91eab11cf7cbcd88eaafd6fddeae05bfe9938aac6503892e487c5a3f40'],
  [926, '6116855315', '6fa3ffd350c01d59577834d952175584e22c019a583ae44f9b1432e1921903bc'],
  [927, '6117651776', 'f91efb0162550c62de609a9015b2252246afee80a5dda4947504aadb49ce8e3e'],
  [928, '6117788582', '01385678e79f9a2c85e60361df34936ae3c7798b9696fbc80e396ad90d3f3f62'],
  [929, '6117938718', 'fff8ca0ee12fc6d0a5af5e88b66c143f267f558e559f735b306950e6786a2bdd'],
  [930, '6118223827', '2ec68dc899c672c960dd9edbcd23a9eeb04678303bffdf509f2cb9547a8010af'],
  [931, '6118905938', '1e903aa05683ec3c9ca2ba19e9e8ea5f023b9519cedf569a5e215031be813f83'],
  [933, '6118524406', '3db1bc02d0315cc970273a08e569379dc289ee95c421b5038be2c7dec00e4351'],
].map(([issue, comment, sha256]) => Object.freeze({
  url: `https://github.com/xuyin_mstr/qa-skills/issues/${issue}#issuecomment-${comment}`, sha256, hashNormalization: 'utf8-trim' })))
