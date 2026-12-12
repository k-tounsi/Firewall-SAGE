export const PRODUCTION_SHIFTS = [
  { value: 'ALL', label: 'Tous les shifts' },
  { value: 'MATIN', label: 'Matin (06h–14h)', from: 6, to: 14 },
  { value: 'APRES_MIDI', label: 'Après-midi (14h–22h)', from: 14, to: 22 },
  { value: 'NUIT', label: 'Nuit (22h–06h)', from: 22, to: 30 },
]

export function hourInProductionShift(hour, shift) {
  if (!shift || shift === 'ALL') return true
  const selected = PRODUCTION_SHIFTS.find(item => item.value === shift)
  if (!selected) return true
  if (shift === 'NUIT') return hour >= 22 || hour < 6
  return hour >= selected.from && hour < selected.to
}

export function productionFilterOptions(reportRows = [], records = []) {
  const projects = new Set()
  const lines = new Set()
  const versions = new Set()
  const relations = new Map()

  reportRows.forEach(row => {
    if (typeof row.projet === 'string' && row.projet.trim()) projects.add(row.projet.trim())
    if (typeof row.ligne === 'string' && row.ligne.trim()) lines.add(row.ligne.trim())
  })
  records.forEach(record => {
    const projet = record.PROJET?.trim() || record.projet?.trim()
    const ligne = record.LIGNE?.trim() || record.ligne?.trim()
    const version = record.VERSION?.trim() || record.version?.trim()
    if (projet) projects.add(projet)
    if (ligne) lines.add(ligne)
    if (version) versions.add(version)
    if (projet && ligne && version) {
      const projetKey = projet.toUpperCase()
      const ligneKey = ligne.toUpperCase()
      if (!relations.has(projetKey)) relations.set(projetKey, new Map())
      if (!relations.get(projetKey).has(ligneKey)) relations.get(projetKey).set(ligneKey, new Set())
      relations.get(projetKey).get(ligneKey).add(version)
    }
  })

  return {
    projects: [...projects].sort((a, b) => a.localeCompare(b, 'fr')),
    lines: [...lines].sort((a, b) => a.localeCompare(b, 'fr')),
    versions: [...versions].sort((a, b) => a.localeCompare(b, 'fr')),
    relations,
  }
}

export function filterProductionRows(reportRows = [], filters = {}, records = []) {
  const selectedProject = filters.project?.trim().toUpperCase()
  const selectedLine = filters.line?.trim().toUpperCase()
  const selectedVersion = filters.version?.trim()
  const deliberaCounts = new Map()
  const matchingRelations = new Set()

  records.forEach(record => {
    const projet = record.PROJET?.trim() || record.projet?.trim()
    const ligne = record.LIGNE?.trim() || record.ligne?.trim()
    const recordVersion = record.VERSION?.trim() || record.version?.trim()
    const createdAt = record.CREATED_AT || record.createdAt || record.created_at
    if (selectedVersion && recordVersion !== selectedVersion) return
    const hour = Number(createdAt?.slice(11, 13))
    if (!projet || !ligne || !Number.isInteger(hour)) return
    if (selectedProject && projet.toUpperCase() !== selectedProject) return
    const projetKey = projet.toUpperCase()
    const ligneKey = ligne.toUpperCase()
    matchingRelations.add(`${projetKey}|${ligneKey}`)
    if (selectedLine && ligneKey !== selectedLine) return
    if (!hourInProductionShift(hour, filters.shift)) return
    const key = `${projetKey}|${ligneKey}|${hour}`
    deliberaCounts.set(key, (deliberaCounts.get(key) || 0) + 1)
  })

  return reportRows
    .filter(row => {
      const rowProject = row.projet?.trim().toUpperCase()
      const rowLine = row.ligne?.trim().toUpperCase()
      if (selectedProject && rowProject !== selectedProject) return false
      if (selectedLine && rowLine !== selectedLine) return false
      if (selectedVersion && !matchingRelations.has(`${rowProject}|${rowLine}`)) return false
      return hourInProductionShift(row.heure, filters.shift)
    })
    .map(row => {
      if (!selectedVersion) return row
      const key = `${row.projet?.trim().toUpperCase()}|${row.ligne?.trim().toUpperCase()}|${row.heure}`
      return { ...row, delibera: deliberaCounts.get(key) || 0 }
    })
}
