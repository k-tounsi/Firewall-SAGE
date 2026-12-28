import { useEffect, useState } from 'react'
import http, { unwrap } from '../utils/api.js'
import { shiftDmcRows } from '../utils/deliberaDmc.js'
import { dmcPeriod } from '../utils/dmcProgress.js'
import { erpApi } from '../api/erp.api.js'
import '../pages/DmcProgress.css'

const value = result => result.status === 'fulfilled' ? result.value : null
const formatCount = count => count == null ? '—' : count.toLocaleString('fr-FR')
const formatGap = gap => gap > 0 ? `+${formatCount(gap)}` : formatCount(gap)

export default function DeliberaCurrentDmc({ scanType }) {
  const { projet, ligne, version = '' } = scanType || {}
  const selection = JSON.stringify([projet, ligne, version])
  const [state, setState] = useState(null)

  useEffect(() => {
    if (!projet) return
    let active = true
    let pending = false
    async function refresh() {
      if (pending) return
      pending = true
      const now = new Date()
      const { windows } = dmcPeriod('shift', now, { includeFuture: true })
      const today = dmcPeriod('today', now).windows[0].date
      const selected = { projet, ligne: ligne ?? '', version }
      try {
        const reports = await Promise.all(windows.map(async window => {
          const { date } = window
          if (date > today) {
            return { rows: shiftDmcRows(window, selected, { production: [] }, {}, []), error: false }
          }
          const [production, scans, erp] = await Promise.allSettled([
            http.get('/dmc/production', { params: { date }, timeout: 55000 }).then(unwrap),
            http.get('/delibera/records/hourly-counts', { params: { date, ...selected }, timeout: 55000 }).then(unwrap),
            erpApi.getHourlyQualityProduction(date),
          ])
          return {
            rows: shiftDmcRows(window, selected, value(production), value(scans), value(erp)?.lignes),
            error: [production, scans, erp].some(result => result.status === 'rejected'),
          }
        }))
        if (active) setState({ selection, rows: reports.flatMap(report => report.rows), error: reports.some(report => report.error) })
      } finally { pending = false }
    }

    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [projet, ligne, version, selection])

  if (!projet) return null
  const report = state?.selection === selection ? state : null
  return <section className="delibera-current-dmc" aria-label="Production DMC du shift en cours">
    {!report ? <p className="delibera-current-dmc__message">Chargement des données DMC…</p> : <>
      {report.error && <p className="delibera-current-dmc__message delibera-current-dmc__message--error">
        Certaines données sont indisponibles. Nouvelle tentative dans 10 secondes.
      </p>}
      <div className="delibera-current-dmc__table-wrap dmc-production-table-wrap">
        <table className="delibera-current-dmc__table dmc-production-table">
          <thead><tr><th>Heure</th><th>Projet</th><th>Ligne</th><th>Équipe</th><th>Target</th><th>Scan GAMMA</th><th>Écart</th><th>Scan Délibéra</th><th>Délibéra − ERP</th></tr></thead>
          <tbody>{report.rows.map(row => {
            const gap = row.prod == null || row.target == null ? null : row.prod - row.target
            const scanGap = row.delibera == null || row.erp == null ? null : row.delibera - row.erp
            return <tr key={`${row.date}-${row.hourly}`}>
              <td data-label="Heure">{String(row.hourly).padStart(2, '0')}h</td>
              <td data-label="Projet">{row.prj}</td>
              <td data-label="Ligne">{row.lig || 'Sans ligne'}</td>
              <td data-label="Équipe">{row.eq}</td>
              <td data-label="Target">{formatCount(row.target)}</td>
              <td data-label="Scan GAMMA" className="dmc-production-value">{formatCount(row.prod)}</td>
              <td data-label="Écart"><span className={`dmc-difference ${gap > 0 ? 'positive' : gap < 0 ? 'negative' : 'neutral'}`}>{formatGap(gap)}</span></td>
              <td data-label="Scan Délibéra">{formatCount(row.delibera)}</td>
              <td data-label="Délibéra − ERP" className="dmc-source-gap"><strong>{formatGap(scanGap)}</strong></td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </>}
  </section>
}
