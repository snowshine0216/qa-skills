import { requireExactSourceScope } from '../source-scope.mjs'
import { requireBodyFree } from './bodyFree.mjs'

export const CANDIDATE_ORDER = Object.freeze([
  'yaolli', 'xuyin', 'pchen', 'sxiong', 'lizhu', 'shuanwang',
  'xuezhang', 'bxu', 'yatong', 'yihu', 'miyan', 'bizhu',
])

export const CANDIDATE_ACCOUNT_IDS = Object.freeze({
  yaolli: '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40',
  xuyin: '5c6689ca27daf22edc5dc5be',
  pchen: '557058:68e32e34-94c8-4c62-8932-f4c221985b06',
  sxiong: '557058:94d57215-29f6-4706-b1be-6325e0f12fc0',
  lizhu: '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b',
  shuanwang: '5c6678e5bc6e9876e6842057',
  xuezhang: '5c82655262a2f76817b7f689',
  bxu: '557058:dece6a53-d9c8-48f9-8f81-17a4b498d7a1',
  yatong: '61ba51a91baa2b0069e93f95',
  yihu: '5b72cdcee6230705b624d9c6',
  miyan: '557058:5adfb8b4-5972-4b2f-80cf-f8f9529b379f',
  bizhu: '557058:335cdb7e-3bd0-45ab-95e5-0f7d506533ec',
})

const validCandidate = (row, index) => row?.candidateName === CANDIDATE_ORDER[index]
  && row?.accountId === CANDIDATE_ACCOUNT_IDS[CANDIDATE_ORDER[index]]
  && typeof row?.mappingCaveat === 'string'
  && !Object.hasOwn(row, 'displayName')
  && !Object.hasOwn(row, 'eligible')

const sameOrder = (candidates) => Array.isArray(candidates)
  && candidates.length === CANDIDATE_ORDER.length
  && candidates.every(validCandidate)

export const loadCandidateUniverse = (document) => {
  requireExactSourceScope(document?.projects)
  if (!sameOrder(document?.candidates)) {
    throw new Error(
      'Candidate universe order must be exactly yaolli,xuyin,pchen,sxiong,lizhu,shuanwang,xuezhang,bxu,yatong,yihu,miyan,bizhu',
    )
  }
  return requireBodyFree({
    schemaVersion: document.schemaVersion,
    projects: requireExactSourceScope(document.projects),
    candidates: document.candidates.map((row) => ({
      candidateName: row.candidateName,
      accountId: row.accountId,
      mappingCaveat: row.mappingCaveat,
    })),
  })
}
