import { useEffect, useState } from 'react'
import { erpApi } from '../api/erp.api.js'
import { aggregateDmcReports, dmcPeriod } from '../utils/dmcProgress.js'
import './DmcProgress.css'

const REFRESH_INTERVAL = 30_000

export default function DmcProgress() {
  const [period, setPeriod] = useState('today')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    let pending = false
    setResult(null)
    setError('')

    async function refresh() {
      if (pending) return
      pending = true
      try {
        const selected = dmcPeriod(period)
        const reports = await Promise.all(selected.windows.map(window =>
          erpApi.getHourlyQualityProduction(window.date)))
        const rows = aggregateDmcReports(selected.windows, reports)
        if (active) {
          setResult({ label: selected.label, rows, updatedAt: new Date() })
          setError('')
        }
      } catch (err) {
        if (active) setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Impossible de charger le DMC.')
      } finally {
        pending = false
      }
    }

    refresh()
    const timer = window.setInterval(refresh, REFRESH_INTERVAL)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [period, refreshKey])

  const number = value => value.toLocaleString('fr-FR')

  return (
    <section className="dash-content" aria-label="DMC production en temps réel">
      <div className="dmc-progress-card">
        <div className="dmc-progress-header">
          <div>
            <h3>DMC — Production en temps réel</h3>
            <p>Scans Délibéra et quantité conforme Gamma par projet et ligne · Actualisation toutes les 30 secondes</p>
          </div>
          <div className="dmc-progress-controls">
            <label htmlFor="dmc-period">Période</label>
            <select id="dmc-period" value={period} onChange={event => setPeriod(event.target.value)}>
              <option value="today">Aujourd’hui</option>
              <option value="shift">Shift en cours</option>
            </select>
            <button type="button" onClick={() => setRefreshKey(key => key + 1)}>Actualiser</button>
          </div>
        </div>
        {error && <p className="dmc-progress-error" role="alert">{error}{result ? ' — données précédentes affichées.' : ''}</p>}
        {!result && !error && <p>Chargement des données…</p>}
        {result && <>
          <p className="dmc-progress-meta">{result.label} · Dernière actualisation : {result.updatedAt.toLocaleTimeString('fr-FR')}</p>
          <div className="dmc-progress-table-wrap">
            <table className="dmc-progress-table">
              <thead><tr><th>Projet</th><th>Ligne</th><th>Scans Délibéra</th><th>Production conforme Gamma</th></tr></thead>
              <tbody>
                {result.rows.map(row => (
                  <tr key={JSON.stringify([row.projet, row.ligne])}>
                    <td>{row.projet}</td><td>{row.ligne}</td><td>{number(row.delibera)}</td><td>{number(row.gamma)}</td>
                  </tr>
                ))}
                {result.rows.length === 0 && <tr><td colSpan={4}>Aucune donnée pour cette période.</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
      </div>
    </section>
  )
}
