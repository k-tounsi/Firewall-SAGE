import { normalizeDouchageContainer } from './douchageContainer.js'

export function classifyGaliaCodes(values) {
  const found = { pn: new Set(), quantity: new Set(), container: new Set() }
  for (const value of values) {
    const code = value.trim().toUpperCase()
    if (/^P[A-Z0-9]{12,20}$/.test(code)) found.pn.add(code)
    else if (/^Q[0-9]{1,3}$/.test(code)) found.quantity.add(code)
    else if (/^S[A-Z0-9]{1,9}$/.test(code)) found.container.add(code)
  }
  return Object.fromEntries(Object.entries(found).map(([key, codes]) => [key, [...codes]]))
}

export async function validateGalia(values, api) {
  const pn = values.pn.trim().toUpperCase()
  const quantity = values.quantity.trim().toUpperCase().replace(/^Q/, '')
  const container = normalizeDouchageContainer(values.container)
  const issues = []
  if (!/^P[A-Z0-9]{12,20}$/.test(pn)) {
    issues.push('PN GALIA invalide : saisissez P suivi de 12 à 20 lettres ou chiffres.')
  }
  if (!/^Q[0-9]{1,3}$/.test(values.quantity.trim().toUpperCase()) || Number(quantity) < 1) {
    issues.push('Quantité invalide : saisissez Q suivi de 1 à 3 chiffres uniquement, pour une quantité positive.')
  }
  if (!/^S[A-Z0-9]{1,9}$/.test(container) || values.container.trim().length > 10) {
    issues.push('Contenant S/M invalide : le code ne doit pas dépasser 10 caractères.')
  }
  if (issues.length) return { status: 'NOK', issues }

  try {
    const preparation = await api.prepare(pn)
    if (preparation.types.length !== 1 && values.typeIndex === '') {
      return { status: 'CHOIX', types: preparation.types, issues: ['Plusieurs correspondances existent : choisissez le projet, la ligne et la version du lot.'] }
    }
    const type = preparation.types[Number(values.typeIndex || 0)]
    if (!type) return { status: 'NOK', issues: ['La correspondance sélectionnée n’est plus disponible. Relancez la vérification.'] }
    const resolved = await api.contenant(preparation.pnGalia, container)
    const previous = resolved.lotAReprendre
    if (previous && !preparation.types.some(item => item.projet === previous.projet && item.ligne === previous.ligne && item.version === previous.version)) {
      return { status: 'NOK', issues: ['Le type du contenant n’existe plus dans Projets. Vérifiez la référence et le contenant.'] }
    }
    if (previous && (previous.projet !== type.projet || previous.ligne !== type.ligne || previous.version !== type.version)) {
      return { status: 'NOK', issues: ['Le contenant est associé à un autre type. Choisissez sa correspondance ou utilisez un autre contenant.'] }
    }
    return { status: 'OK', type, pn: preparation.pnGalia, quantity: previous ? previous.quantite : Number(quantity), container: resolved.numeroContenant, resumed: Boolean(previous), resumeId: previous?.id ?? null }
  } catch (error) {
    const status = error.response?.status
    if (status === 401) {
      return { status: 'INCOMPLET', issues: ['Votre session a expiré.', 'Déconnectez-vous, reconnectez-vous, puis recommencez la vérification.'] }
    }
    if (status === 403) {
      return { status: 'INCOMPLET', issues: ['Votre session n’a pas accès à la vérification Douchage.', 'Reconnectez-vous avec un compte autorisé ou demandez l’accès au module Douchage.'] }
    }
    if (status >= 400 && status < 500 && status !== 429) {
      return { status: 'NOK', issues: [error.response?.data?.error || 'Les données GALIA sont refusées.', 'Vérifiez les codes, puis la correspondance dans Projets → Références.'] }
    }
    return { status: 'INDISPONIBLE', issues: ['Vérification impossible : contrôlez votre connexion réseau, puis réessayez.'] }
  }
}

export async function verifyGaliaUniqueness(values, outcome, api) {
  if (outcome.status !== 'OK') return outcome
  try {
    const matches = await api.uniqueness({
      pn: outcome.pn,
      quantity: values.quantity.trim().toUpperCase(),
      container: outcome.container,
    })
    if (matches.total && !outcome.resumed) {
      return { status: 'NOK', issues: ['Cette combinaison P / Q / S-M existe déjà. Vérifiez le lot avant de continuer.'] }
    }
    return outcome
  } catch (error) {
    return { status: 'INDISPONIBLE', issues: [error.response?.data?.error || 'Contrôle d’unicité indisponible. Réessayez avant de commencer.'] }
  }
}
