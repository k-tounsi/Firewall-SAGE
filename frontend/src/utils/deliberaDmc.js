import { lineFamilyKey, lineKey, projectKey } from './dmcComparison.js'

export function currentDmcRows(rows, scanType, hour) {
  if (!scanType?.projet || !scanType?.ligne || !Array.isArray(rows)) return []
  const project = projectKey(scanType.projet)
  const line = project === 'P74' ? lineKey(scanType.ligne) : lineFamilyKey(scanType.ligne)
  return rows.filter(row => {
    if (projectKey(row.prj) !== project || Number(row.hourly) !== Number(hour)) return false
    return (project === 'P74' ? lineKey(row.lig) : lineFamilyKey(row.lig)) === line
  })
}
