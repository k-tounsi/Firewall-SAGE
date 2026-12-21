const normalized = value => String(value || '').trim().toUpperCase().replace(/\s+/g, '')
const projectAliases = {
  '965': 'ALFA965', A33: 'AUDI', P6: 'P64', P7: 'P74',
  PANDA139: '139', SK316_7: 'VW', SK336: 'SKD',
}
const projectKey = value => {
  const name = normalized(value)
  return projectAliases[name] || name
}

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
  const wanted = lineKey(row.lig)
  const family = wanted.match(/^(SP|CP|SA|CA)/)?.[1]
  const specific = family && wanted !== family
  const claimedVariants = new Set(dmcRows
    .filter(item => normalized(item.prj) === normalized(row.prj) && Number(item.hourly) === hour)
    .map(item => lineKey(item.lig)).filter(key => family && key.startsWith(family) && key !== family))
  const matches = sourceRows.filter(item => {
    if (projectKey(item.projet) !== project || Number(item.heure) !== hour) return false
    const sourceKey = lineKey(item.ligne)
    if (specific || !family) return sourceKey === wanted
    return sourceKey.startsWith(family) && !claimedVariants.has(sourceKey)
  })
  if (!matches.length) return null
  return matches.reduce((total, item) => ({
    produitConforme: total.produitConforme + Number(item.produitConforme || 0),
    delibera: total.delibera + Number(item.delibera || 0),
    firewall: total.firewall + Number(item.firewall || 0),
    csl: total.csl + Number(item.csl || 0),
  }), { produitConforme: 0, delibera: 0, firewall: 0, csl: 0 })
}
