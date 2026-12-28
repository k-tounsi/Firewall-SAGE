import { comparisonForDmcRow, excludedSk316UnassignedLine, lineFamilyKey, lineKey, projectKey } from './dmcComparison.js'

export function currentDmcRows(rows, scanType, hour) {
  if (!scanType?.projet || !scanType?.ligne || !Array.isArray(rows)) return []
  const project = projectKey(scanType.projet)
  const line = project === 'P74' ? lineKey(scanType.ligne) : lineFamilyKey(scanType.ligne)
  return rows.filter(row => {
    if (projectKey(row.prj) !== project || Number(row.hourly) !== Number(hour)) return false
    return (project === 'P74' ? lineKey(row.lig) : lineFamilyKey(row.lig)) === line
  })
}

export function shiftDmcRows(window, scanType, production, counts, erpRows, globalCounts) {
  const allRows = production?.production || []
  const isP74 = projectKey(scanType.projet) === 'P74'
  const globalLine = isP74 ? lineKey(scanType.ligne) : lineFamilyKey(scanType.ligne)
  return Array.from({ length: window.to - window.from }, (_, index) => {
    const hourly = window.from + index
    const matches = currentDmcRows(allRows, scanType, hourly)
    const delibera = counts == null ? null : Number(counts[hourly] ?? 0)
    const row = { prj: scanType.projet, lig: isP74 ? matches[0]?.lig ?? globalLine : globalLine, hourly }
    const target = matches.length ? matches.reduce((sum, item) => sum + Number(item.target ?? 0), 0) : null
    return {
      ...row,
      date: window.date,
      eq: [...new Set(matches.map(item => item.eq).filter(Boolean))].join(', ') || '—',
      target,
      prod: production == null ? null : matches.reduce((sum, item) => sum + Number(item.prod ?? 0), 0),
      delibera,
      deliberaGlobal: comparisonForDmcRow(row, allRows, globalCounts)?.delibera ?? (globalCounts == null ? null : 0),
      erp: comparisonForDmcRow(row, allRows, erpRows)?.produitConforme ?? (erpRows == null ? null : 0),
    }
  })
}

export function dmcProjectLines(scanType, reports) {
  const project = projectKey(scanType.projet)
  const normalizeLine = project === 'P74' ? lineKey : lineFamilyKey
  const selected = normalizeLine(scanType.ligne)
  const lines = new Set([selected])
  for (const { production, globalCounts, erpRows } of reports) {
    const candidates = [
      ...(production?.production || []).map(row => [row.prj, row.lig]),
      ...(production?.targets || []).map(row => [row.project, row.line]),
      ...[...(globalCounts || []), ...(erpRows || [])].map(row => [row.projet, row.ligne]),
    ]
    for (const [name, line] of candidates) {
      if (line && projectKey(name) === project && !excludedSk316UnassignedLine(name, line)) {
        lines.add(normalizeLine(line))
      }
    }
  }
  return [selected, ...[...lines].filter(line => line !== selected).sort((a, b) => a.localeCompare(b, 'fr'))]
}
