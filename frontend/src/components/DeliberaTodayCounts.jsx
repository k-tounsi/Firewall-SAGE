import { useEffect, useState } from 'react'
import { deliberaApi } from '../api/delibera.api.js'
import { lineFamilyKey } from '../utils/dmcComparison.js'

const tunisTime = () => new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit',
}).format(new Date())

export default function DeliberaTodayCounts({ projet, ligne, version }) {
  const [counts, setCounts] = useState(null)
  const [error, setError] = useState(false)
  const [lineTotals, setLineTotals] = useState(null)
  const [lineError, setLineError] = useState(false)
  const [time, setTime] = useState(tunisTime)
  const family = lineFamilyKey(ligne)

  useEffect(() => {
    const timer = window.setInterval(() => setTime(tunisTime()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!projet || ligne === null || version === null) return
    let active = true
    let pending = false
    let refreshQueued = false
    setCounts(null)
    setError(false)
    setLineTotals(null)
    setLineError(false)
    async function refresh() {
      if (pending) { refreshQueued = true; return }
      pending = true
      try {
        const [versionResult, lineResult] = await Promise.allSettled([
          deliberaApi.getTodayScanCounts({ projet, ligne, version: version ?? '' }),
          deliberaApi.getTodayLineCounts(projet),
        ])
        if (active) {
          if (versionResult.status === 'fulfilled') setCounts(versionResult.value)
          if (lineResult.status === 'fulfilled') {
            const totals = { ok: 0, nok: 0 }
            for (const row of lineResult.value) {
              if (lineFamilyKey(row.LIGNE) !== family) continue
              totals.ok += Number(row.OK ?? 0)
              totals.nok += Number(row.NOK ?? 0)
            }
            setLineTotals(totals)
          }
          setError(versionResult.status === 'rejected')
          setLineError(lineResult.status === 'rejected')
        }
      } finally {
        pending = false
        if (active && refreshQueued) { refreshQueued = false; refresh() }
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    const onRecordChanged = () => refresh()
    window.addEventListener('delibera-record-changed', onRecordChanged)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('delibera-record-changed', onRecordChanged) }
  }, [projet, ligne, version, family])

  if (!projet || ligne === null || version === null) return null
  const ok = Number(counts?.ok || 0)
  const nok = Number(counts?.nok || 0)
  const total = ok + nok
  const conformity = total ? Math.round(ok / total * 100) : null
  const formatLineTotal = value => {
    if (lineTotals) return Number(value ?? 0).toLocaleString('fr-FR')
    return lineError ? '—' : '…'
  }
  return <section className="delibera-today-counts" aria-label="Coiffes scannées aujourd’hui">
    <div className="delibera-today-counts__header">
      <span className="delibera-today-counts__calendar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg></span>
      <div className="delibera-today-counts__title"><span>Aujourd’hui</span><strong>{projet} / {ligne || 'Sans ligne'} / {version || 'Sans version'}</strong></div>
      <time className="delibera-today-counts__time">{time}</time>
    </div>
    {error && !counts ? <span className="delibera-today-counts__error">Compteurs indisponibles</span> : <>
      <div className="delibera-today-counts__cards" aria-live="polite">
        <div className="delibera-today-counts__ok"><span className="delibera-today-counts__icon" aria-hidden="true">✓</span><span>OK</span><strong>{counts ? ok.toLocaleString('fr-FR') : '…'}</strong></div>
        <div className="delibera-today-counts__nok"><span className="delibera-today-counts__icon" aria-hidden="true">×</span><span>NOK</span><strong>{counts ? nok.toLocaleString('fr-FR') : '…'}</strong></div>
      </div>
      <div className="delibera-today-counts__conformity"><span>Conformité</span><div className="delibera-today-counts__track"><span style={{ width: `${conformity || 0}%` }} /></div><strong>{conformity === null ? '—' : `${conformity} %`}</strong><small>· {counts ? total.toLocaleString('fr-FR') : '…'} scan{total > 1 ? 's' : ''}</small></div>
    </>}
    <div className="delibera-today-counts__line-totals" aria-label="Totaux de la grande ligne, toutes versions" aria-live="polite">
      <span>Total OK <strong>{formatLineTotal(lineTotals?.ok)}</strong></span>
      <span>Total NOK <strong>{formatLineTotal(lineTotals?.nok)}</strong></span>
    </div>
  </section>
}
