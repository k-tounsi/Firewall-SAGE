const normalized = value => String(value || '').trim().toUpperCase().replace(/\s+/g, '')
const projectAliases = {
  '965': 'ALFA965', A33: 'AUDI', P6: 'P64', P7: 'P74',
  PANDA139: '139', SK316_7: 'VW', SK336: 'SKD',
}
export const projectKey = value => {
  const name = normalized(value)
  return projectAliases[name] || name
}

export const excludedSk316UnassignedLine = (project, line) =>
  projectKey(project) === 'VW' && ['N/', '/N'].includes(normalized(line))

export function lineKey(value) {
  const text = normalized(value)
  const direct = text.match(/(SP|CP|SA|CA)(\d+)?(?=$|[^A-Z0-9])/)
  const aliases = { FSB: 'SA', DAV: 'SA', FSC: 'CA', CAV: 'CA', RSB: 'SP', DAR: 'SP', RSC: 'CP', CAR: 'CP' }
  const alias = text.match(/(FSB|DAV|FSC|CAV|RSB|DAR|RSC|CAR)(\d+)?/)
  if (direct?.[2]) return `${direct[1]}${direct[2]}`
  if (direct) return `${direct[1]}${alias && aliases[alias[1]] === direct[1] ? alias[2] || '' : ''}`
  if (alias) return `${aliases[alias[1]]}${alias[2] || ''}`
  return text
}

export function lineFamilyKey(value) {
  return lineKey(value).replace(/^(SP|CP|SA|CA)\d+.*$/, '$1')
}

export function groupDmcRows(rows) {
  const grouped = new Map()
  for (const row of rows) {
    if (projectKey(row.prj) === 'P74') {
      grouped.set(Symbol(), row)
      continue
    }
    const line = lineFamilyKey(row.lig)
    const key = `${projectKey(row.prj)}|${line}|${Number(row.hourly)}|${normalized(row.eq)}`
    const existing = grouped.get(key)
    if (existing) {
      existing.prod += Number(row.prod || 0)
      existing.target += Number(row.target || 0)
    } else {
      grouped.set(key, { ...row, lig: line, prod: Number(row.prod || 0), target: Number(row.target || 0) })
    }
  }
  return [...grouped.values()]
}

export function comparisonKey(project, line, hour) {
  return `${normalized(project)}|${normalized(line)}|${Number(hour)}`
}

export function deliberaErpGap(delibera, erp) {
  if (!delibera || !erp) return null
  return Number(delibera.delibera || 0) - Number(erp.produitConforme || 0)
}

export function comparisonForDmcRow(row, dmcRows, sourceRows) {
  if (!sourceRows) return null
  const project = projectKey(row.prj)
  const hour = Number(row.hourly)
  const isP74 = project === 'P74'
  const wanted = isP74 ? lineKey(row.lig) : lineFamilyKey(row.lig)
  const family = isP74 ? wanted.match(/^(SP|CP|SA|CA)/)?.[1] : null
  const specific = family && wanted !== family
  const claimedVariants = isP74 && family ? new Set(dmcRows
    .filter(item => projectKey(item.prj) === project && Number(item.hourly) === hour)
    .map(item => lineKey(item.lig)).filter(key => key.startsWith(family) && key !== family)) : null
  const matches = sourceRows.filter(item => {
    if (projectKey(item.projet) !== project || Number(item.heure) !== hour) return false
    if (isP74) {
      const sourceKey = lineKey(item.ligne)
      if (specific || !family) return sourceKey === wanted
      return sourceKey.startsWith(family) && !claimedVariants.has(sourceKey)
    }
    return lineFamilyKey(item.ligne) === wanted
  })
  if (!matches.length) return null
  return matches.reduce((total, item) => ({
    produitConforme: total.produitConforme + Number(item.produitConforme || 0),
    delibera: total.delibera + Number(item.delibera || 0),
    firewall: total.firewall + Number(item.firewall || 0),
    csl: total.csl + Number(item.csl || 0),
  }), { produitConforme: 0, delibera: 0, firewall: 0, csl: 0 })
}

export function totalDeliberaForDmcRows(rows, dmcRows, sourceRows) {
  if (!sourceRows) return null
  const counted = new Set()
  return rows.reduce((sum, row) => {
    const project = projectKey(row.prj)
    const line = project === 'P74' ? lineKey(row.lig) : lineFamilyKey(row.lig)
    const key = `${project}|${line}|${Number(row.hourly)}`
    if (counted.has(key)) return sum
    counted.add(key)
    return sum + Number(comparisonForDmcRow(row, dmcRows, sourceRows)?.delibera || 0)
  }, 0)
}

export function withUnmatchedDeliberaRows(dmcRows, sourceRows) {
  if (!sourceRows) return dmcRows
  const missing = new Map()
  for (const source of sourceRows) {
    if (dmcRows.some(row => comparisonForDmcRow(row, dmcRows, [source]))) continue
    const project = projectKey(source.projet)
    const line = project === 'P74' ? lineKey(source.ligne) : lineFamilyKey(source.ligne)
    const hour = Number(source.heure)
    if (!project || !line || !Number.isInteger(hour) || hour < 0 || hour > 23) continue
    const key = `${project}|${line}|${hour}`
    if (!missing.has(key)) missing.set(key, {
      prj: source.projet, lig: line, hourly: hour, eq: '—', target: 0, prod: 0, sourceOnly: true,
    })
  }
  return [...dmcRows, ...missing.values()]
}
