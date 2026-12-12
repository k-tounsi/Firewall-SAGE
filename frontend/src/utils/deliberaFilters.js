function uniqueNames(values) {
  const names = new Map()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const name = value.trim()
    if (name && !names.has(name.toUpperCase())) names.set(name.toUpperCase(), name)
  }
  return [...names.values()].sort((first, second) => first.localeCompare(second))
}

export function deliberaProjectOptions(projects, rows) {
  return uniqueNames([
    ...projects.map(project => typeof project === 'string' ? project : project?.name || project?.nom || project?.projet),
    ...rows.map(row => row.PROJET),
  ])
}

export function deliberaLineOptions(rows, project, lines) {
  const projectName = String(project || '').trim().toUpperCase()
  return uniqueNames([
    ...lines,
    ...rows.filter(row => !projectName || String(row.PROJET || '').trim().toUpperCase() === projectName)
      .map(row => row.LIGNE),
  ])
}