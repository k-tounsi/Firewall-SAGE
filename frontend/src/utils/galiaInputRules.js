export const galiaControlKey = 'douchage.galiaInputControl'

export function isGaliaControlEnabled() {
  try { return localStorage.getItem(galiaControlKey) !== 'off' } catch { return true }
}

export function setGaliaControlEnabled(enabled) {
  try { localStorage.setItem(galiaControlKey, enabled ? 'on' : 'off') } catch { /* storage unavailable */ }
}

export function galiaInputError(field, value) {
  const code = value.trim().toUpperCase()
  if (!code) return ''
  if (field === 'pn') {
    const digits = code.startsWith('P') ? code.slice(1) : code
    return /^[A-Z0-9]{12,20}$/.test(digits) ? '' : 'PN GALIA : 12 à 20 lettres ou chiffres, avec ou sans P.'
  }
  if (field === 'quantity') {
    const digits = code.replace(/^Q/, '')
    return /^[0-9]{1,3}$/.test(digits) && Number(digits) > 0 ? '' : 'Quantité : 1 à 3 chiffres, avec ou sans Q.'
  }
  if (field === 'container') {
    return /^(?=.{1,10}$)[A-Z0-9]+$/.test(code) && code !== 'S' && code !== 'M' ? '' : 'Contenant : 10 caractères alphanumériques maximum, avec ou sans préfixe S ou M.'
  }
  return ''
}
