const tunisDateTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Tunis',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
})

export function dmcPeriod(period, now = new Date(), { includeFuture = false } = {}) {
  const parts = Object.fromEntries(tunisDateTime.formatToParts(now).map(part => [part.type, part.value]))
  const date = `${parts.year}-${parts.month}-${parts.day}`
  const hour = Number(parts.hour)

  if (period === 'today') return { label: `Aujourd’hui (${date})`, windows: [{ date, from: 0, to: 24 }] }
  if (period !== 'shift') throw new Error('Période DMC invalide.')
  if (hour >= 6 && hour < 14) return { label: 'Matin (06h–14h)', windows: [{ date, from: 6, to: 14 }] }
  if (hour >= 14 && hour < 22) return { label: 'Après-midi (14h–22h)', windows: [{ date, from: 14, to: 22 }] }
  if (hour >= 22) {
    const windows = [{ date, from: 22, to: 24 }]
    if (includeFuture) {
      const next = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1))
        .toISOString().slice(0, 10)
      windows.push({ date: next, from: 0, to: 6 })
    }
    return { label: 'Nuit (22h–06h)', windows }
  }

  const previous = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) - 1))
    .toISOString().slice(0, 10)
  return {
    label: 'Nuit (22h–06h)',
    windows: [{ date: previous, from: 22, to: 24 }, { date, from: 0, to: 6 }],
  }
}

export function aggregateDmcReports(windows, reports) {
  if (windows.length !== reports.length) throw new Error('Données DMC incomplètes.')
  const totals = new Map()

  windows.forEach((window, index) => {
    const report = reports[index]
    if (!report || report.date !== window.date || !Array.isArray(report.lignes)) {
      throw new Error('Réponse de production Gamma invalide.')
    }
    report.lignes.forEach(row => {
      if (!Number.isInteger(row.heure) || row.heure < 0 || row.heure > 23) {
        throw new Error('Heure de production invalide.')
      }
      if (row.heure < window.from || row.heure >= window.to) return
      if (typeof row.projet !== 'string' || typeof row.ligne !== 'string'
        || !Number.isFinite(row.delibera) || !Number.isFinite(row.produitConforme)) {
        throw new Error('Données de production Gamma ou Délibéra invalides.')
      }
      const projet = row.projet.trim()
      const ligne = row.ligne.trim()
      const key = JSON.stringify([projet.toLocaleUpperCase('fr-FR'), ligne.toLocaleUpperCase('fr-FR')])
      const total = totals.get(key) || { projet, ligne, delibera: 0, gamma: 0 }
      total.delibera += row.delibera
      total.gamma += row.produitConforme
      totals.set(key, total)
    })
  })

  return [...totals.values()].sort((a, b) =>
    a.projet.localeCompare(b.projet, 'fr') || a.ligne.localeCompare(b.ligne, 'fr'))
}
