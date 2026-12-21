import { useEffect, useState } from 'react'
import http, { unwrap } from '../utils/api.js'
import { currentDmcRows } from '../utils/deliberaDmc.js'
import { comparisonForDmcRow, deliberaErpGap } from '../utils/dmcComparison.js'
import { erpApi } from '../api/erp.api.js'
import '../pages/DmcProgress.css'

function tunisSlot() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(part => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
}

export default function DeliberaCurrentDmc({ scanType }) {
  const [state, setState] = useState({ rows: null, allRows: [], scans: null, erp: null, hour: tunisSlot().hour, error: false })

  useEffect(() => {
    if (!scanType?.projet || !scanType?.ligne) return
    let active = true
    let pending = false
    setState({ rows: null, allRows: [], scans: null, erp: null, hour: tunisSlot().hour, error: false })
    async function refresh() {
      if (pending) return
      pending = true
      const slot = tunisSlot()
      try {
        const [productionResult, scansResult, erpResult] = await Promise.allSettled([
          http.get('/dmc/production', { params: { date: slot.date }, timeout: 55000 }).then(unwrap),
          http.get('/dmc/comparison', { params: { date: slot.date }, timeout: 55000 }).then(unwrap),
          erpApi.getHourlyQualityProduction(slot.date),
        ])
        if (active) {
          const allRows = productionResult.status === 'fulfilled' && Array.isArray(productionResult.value?.production) ? productionResult.value.production : []
          setState({ rows: productionResult.status === 'fulfilled' ? currentDmcRows(allRows, scanType, slot.hour) : null,
            allRows, scans: scansResult.status === 'fulfilled' && Array.isArray(scansResult.value) ? scansResult.value : null,
            erp: erpResult.status === 'fulfilled' && Array.isArray(erpResult.value?.lignes) ? erpResult.value.lignes : null,
            hour: slot.hour, error: productionResult.status === 'rejected' || scansResult.status === 'rejected' })
        }
      } catch {
        if (active) setState(previous => ({ ...previous, hour: slot.hour, error: true }))
      } finally { pending = false }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [scanType?.projet, scanType?.ligne])

  const hour = state.hour
  return <section className="delibera-current-dmc" aria-label="Production DMC du créneau actuel">
    <div className="delibera-current-dmc__header">
      <div><span className="delibera-current-dmc__eyebrow">Source DMC · créneau actuel</span><h3>Production de la ligne choisie</h3></div>
      <span className="delibera-current-dmc__slot">{hour}h–{(hour + 1) % 24}h</span>
    </div>
    {!scanType?.projet || !scanType?.ligne ? <p className="delibera-current-dmc__message">Choisissez le projet et la ligne pour afficher leur production DMC.</p>
      : <>
        <p className="delibera-current-dmc__selection">{scanType.projet} / {scanType.ligne}</p>
        {state.error && <p className="delibera-current-dmc__message delibera-current-dmc__message--error">Données DMC ou Délibéra indisponibles. Nouvelle tentative dans 10 secondes.</p>}
        {state.rows === null ? <p className="delibera-current-dmc__message">Chargement des données DMC…</p>
          : state.rows.length === 0 ? <p className="delibera-current-dmc__message">Aucune ligne DMC pour ce projet, cette ligne et ce créneau.</p>
            : <div className="delibera-current-dmc__table-wrap dmc-production-table-wrap"><table className="delibera-current-dmc__table dmc-production-table">
              <thead><tr><th>Heure</th><th>Projet</th><th>Ligne</th><th>Équipe</th><th>Target</th><th>Scan GAMMA</th><th>Écart</th><th>Scan Délibera</th><th>Délibéra − ERP</th></tr></thead>
              <tbody>{state.rows.map((row, index) => {
                const gap = Number(row.prod || 0) - Number(row.target || 0)
                const scans = comparisonForDmcRow(row, state.allRows, state.scans)
                const erp = comparisonForDmcRow(row, state.allRows, state.erp)
                const scanGap = deliberaErpGap(scans, erp)
                return <tr key={`${row.hourly}-${row.prj}-${row.lig}-${row.eq}-${index}`}>
                  <td data-label="Heure">{row.hourly}h</td><td data-label="Projet">{row.prj}</td><td data-label="Ligne">{row.lig}</td><td data-label="Équipe">{row.eq}</td><td data-label="Target">{row.target}</td><td data-label="Scan GAMMA" className="dmc-production-value">{row.prod}</td><td data-label="Écart"><span className={`dmc-difference ${gap > 0 ? 'positive' : gap < 0 ? 'negative' : 'neutral'}`}>{gap > 0 ? '+' : ''}{gap}</span></td><td data-label="Scan Délibera">{scans ? Number(scans.delibera || 0).toLocaleString('fr-FR') : '—'}</td><td data-label="Délibéra − ERP" className="dmc-source-gap"><strong>{scanGap === null ? '—' : `${scanGap > 0 ? '+' : ''}${scanGap.toLocaleString('fr-FR')}`}</strong></td>
                </tr>
              })}</tbody>
            </table></div>}
      </>}
  </section>
}
