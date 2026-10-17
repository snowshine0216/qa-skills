import { expect, it } from 'vitest'
import { repoForChangeId } from '../../lib/automationSuggestions/githubRepo.mjs'
it('resolves exact level-three captured repo and rejects cross-PR/conflicting identity',()=>{
 const text='### PR-1 — owner/one, merged\ntext\n### PR-2 — owner/two, open\n'
 expect(repoForChangeId(text,'PR-1')).toBe('owner/one')
 expect(repoForChangeId(text,'PR-2')).toBe('owner/two')
 expect(repoForChangeId(text,'PR-3')).toBe('')
 expect(repoForChangeId(text.replace('text','- Repository: owner/wrong'),'PR-1')).toBe('')
 expect(repoForChangeId(text+'### PR-1 — owner/other, open\n','PR-1')).toBe('')
 expect(repoForChangeId('## PR-1\nhttps://github.com/owner/one/pull/2','PR-1')).toBe('')
})
it('starts a new scope at every recognized PR heading regardless of heading depth',()=>{
 const nested='## PR-1\n### PR-2 — owner/two, merged\n- Repository: owner/two\n'
 expect(repoForChangeId(nested,'PR-1')).toBe('')
 expect(repoForChangeId(nested,'PR-2')).toBe('owner/two')
 const own='## PR-1\n- Repository: owner/one\n### PR-2 — owner/two, merged\n- Repository: owner/two\n'
 expect(repoForChangeId(own,'PR-1')).toBe('owner/one')
 expect(repoForChangeId(own+'## PR-1 — owner/conflict, merged\n','PR-1')).toBe('')
})
it('retains ordinary deeper subheadings inside the current PR and existing shallower boundaries',()=>{
 const ordinary='## PR-1\n### Implementation notes\n- Repository: owner/one\n#### Detail\nhttps://github.com/owner/one/pull/1\n'
 expect(repoForChangeId(ordinary,'PR-1')).toBe('owner/one')
 expect(repoForChangeId('## PR-1\n## Unrelated appendix\n- Repository: owner/other\n','PR-1')).toBe('')
})
