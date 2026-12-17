const normalizeProject = value => (value || '').trim().toLocaleUpperCase('fr')

export function referencesForProject(references, project) {
  const selected = normalizeProject(project)
  return selected ? references.filter(reference => normalizeProject(reference.projet) === selected) : references
}

export function changeReportProject(filters, project, references) {
  const available = referencesForProject(references, project)
  const keepReference = available.some(reference => String(reference.id) === filters.referenceId)
  return { ...filters, project, referenceId: keepReference ? filters.referenceId : '' }
}
