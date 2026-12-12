export function validScanRules(rules) {
  return rules.length >= 1 && rules.length <= 3 && rules.every(rule => {
    const length = rule.length == null ? 100 : Number(rule.length)
    if (!Number.isInteger(length) || length < 1 || length > 100) return false
    const prefix = Array.from(rule.prefix || '')
    const suffix = Array.from(rule.suffix || '')
    const fixed = Array.from(rule.fixedValue ?? rule.fixedPart ?? '')
    const fixedPosition = rule.fixedPosition ?? (rule.fixedPart ? 1 : null)
    if (prefix.length > length || suffix.length > length) return false
    const overlaps = start => {
      if (rule.length == null) return true
      const overlap = start.length + suffix.length - length
      return overlap <= 0 || start.slice(-overlap).join('') === suffix.slice(0, overlap).join('')
    }
    if (!overlaps(prefix)) return false
    if (fixed.length > 0) {
      if (!Number.isInteger(fixedPosition) || fixedPosition < 1 || fixedPosition + fixed.length - 1 > length) return false
    } else if (fixedPosition != null) return false
    if (rule.uniqueFrom == null) return rule.uniqueTo == null
    if (!Number.isInteger(rule.uniqueFrom) || rule.uniqueFrom < 1 || rule.uniqueFrom > length) return false
    return rule.uniqueTo == null || (Number.isInteger(rule.uniqueTo) && rule.uniqueTo >= rule.uniqueFrom && rule.uniqueTo <= length)
  })
}

export function scanRuleError(project, index, rule, code) {
  const label = `Code-barres erroné : projet ${project}, code ${index + 1}. `
  if (!code || !code.trim()) return label + 'Champ obligatoire.'
  const received = Array.from(code).length
  if (received > 100) return label + '100 caractères maximum.'
  if (rule.length != null && received !== rule.length) {
    return label + `Attendu : ${rule.length} caractères ; reçu : ${received}. ${Math.abs(rule.length - received)} caractère(s) ${received < rule.length ? 'manquant(s)' : 'en trop'}.`
  }
  if (!code.startsWith(rule.prefix || '')) return label + `Le code doit commencer par « ${rule.prefix} ».`
  if (!code.endsWith(rule.suffix || '')) return label + `Le code doit finir par « ${rule.suffix} ».`
  const fixed = rule.fixedValue ?? rule.fixedPart ?? ''
  const fixedPosition = rule.fixedPosition ?? (rule.fixedPart ? 1 : null)
  if (fixed && fixedPosition != null && Array.from(code).slice(fixedPosition - 1, fixedPosition - 1 + Array.from(fixed).length).join('') !== fixed) {
    return label + `Segment fixe attendu : « ${fixed} » à la position ${fixedPosition}.`
  }
  if (rule.uniqueFrom != null && !(index > 0 && rule.allowDuplicates)) {
    const required = rule.uniqueTo ?? rule.uniqueFrom
    if (received < required) return label + `La partie unique nécessite au moins ${required} caractères.`
  }
  return ''
}
