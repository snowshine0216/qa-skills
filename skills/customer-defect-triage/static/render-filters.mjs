import { escape, optionHtml } from './render-shell.mjs'

const FALLBACK_SOURCE_PROJECTS = ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA']

const filterOptions = (values, current) => ['', ...values].map((value) =>
  optionHtml(value, value || 'All', value === current)).join('')

const qeOptions = (roster, current) => [
  optionHtml('', 'All', !current),
  ...(roster ?? []).map((item) => optionHtml(item.accountId, item.displayName, item.accountId === current)),
].join('')

const projectsOf = (sourceProjects) =>
  Array.isArray(sourceProjects) && sourceProjects.length > 0 ? sourceProjects : FALLBACK_SOURCE_PROJECTS

export const renderFilters = (filters = {}, roster = [], sourceProjects) => `
  <form class="filters" aria-label="Live filters">
    <label><span>Search</span><input name="q" type="search" aria-label="Search" value="${escape(filters.q)}"></label>
    <label><span>Project</span><select name="project" aria-label="Project">${filterOptions(projectsOf(sourceProjects), filters.project)}</select></label>
    <label><span>Priority</span><select name="priority" aria-label="Priority">${filterOptions(['Highest', 'High', 'Medium', 'Low'], filters.priority)}</select></label>
    <label><span>Status</span><select name="status" aria-label="Status">${filterOptions(['Open', 'In Progress', 'Assignment reconciliation', 'Recently assigned'], filters.status)}</select></label>
    <label><span>Last update</span><input name="updated" type="date" aria-label="Last update" value="${escape(filters.updated)}"></label>
    <label><span>Category</span>
      <select name="category" aria-label="Category">
        ${['', 'Escalated', 'Unscheduled · AI proposed', 'Unscheduled · Needs human review', 'Not active triage', 'Moved out of source projects']
          .map((value) => optionHtml(value, value || 'All', value === (filters.category ?? ''))).join('')}
      </select>
    </label>
    <label><span>Processing</span>
      <select name="processing" aria-label="Processing">
        ${[['all', 'All tickets'], ['live', 'Active triage only'], ['processed', 'Has rostered QE comment'], ['none', 'No rostered QE comment'], ['unseen', 'No user has processed'], ['unresolved', 'Processing evidence incomplete']]
          .map(([value, label]) => optionHtml(value, label, (filters.processing || 'all') === value)).join('')}
      </select>
    </label>
    <label><span>QE</span><select name="qe" aria-label="QE">${qeOptions(roster, filters.qe)}</select></label>
  </form>
`
