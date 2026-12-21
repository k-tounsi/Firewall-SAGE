import { useEffect, useState } from 'react'
import http, { unwrap } from '../utils/api.js'
import { erpApi } from '../api/erp.api.js'
import { comparisonForDmcRow, comparisonKey, deliberaErpGap, groupDmcRows, lineFamilyKey, projectKey } from '../utils/dmcComparison.js'
import './DmcProgress.css'

const shiftHours = hour => hour >= 6 && hour < 14 ? [6, 7, 8, 9, 10, 11, 12, 13]
  : hour >= 14 && hour < 22 ? [14, 15, 16, 17, 18, 19, 20, 21]
    : [22, 23, 0, 1, 2, 3, 4, 5]

const tunisHour = () => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Tunis', hour: '2-digit', hourCycle: 'h23',
}).format(new Date()))

const tunisDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

const compareValue = (row, field) => row ? Number(row[field] || 0).toLocaleString('fr-FR') : '—'

export default function DmcProduction() {
  const [date, setDate] = useState(tunisDate)
  const [today, setToday] = useState(tunisDate)
  const [data, setData] = useState(null)
  const [comparison, setComparison] = useState(null)
  const [erpComparison, setErpComparison] = useState(null)
  const [comparisonError, setComparisonError] = useState('')
  const [error, setError] = useState('')
  const [project, setProject] = useState('')
  const [line, setLine] = useState('')
  const [hour, setHour] = useState('')
  const [currentHour, setCurrentHour] = useState(tunisHour)
  useEffect(() => {
    let active = true
    let pending = false
    setData(null)
    setComparison(null)
    setErpComparison(null)
    async function refresh() {
      if (pending) return
      pending = true
      try {
        const response = await http.get('/dmc/production', { params: { date }, timeout: 55000 }).then(unwrap)
        let previousDateValue = null
        if (currentHour < 6) {
          const previousDate = new Date(`${date}T12:00:00Z`)
          previousDate.setUTCDate(previousDate.getUTCDate() - 1)
          previousDateValue = previousDate.toISOString().slice(0, 10)
          const previous = await http.get('/dmc/production', { params: { date: previousDateValue }, timeout: 55000 }).then(unwrap)
          response.production = [
            ...(Array.isArray(previous.production) ? previous.production.filter(row => Number(row.hourly) >= 22) : []),
            ...(Array.isArray(response.production) ? response.production : []),
          ]
        }
        if (active) { setData(response); setError('') }
        const days = [...(previousDateValue ? [previousDateValue] : []), date]
        const [oracleResult, erpResult] = await Promise.allSettled([
          Promise.all(days.map(day => http.get('/dmc/comparison', { params: { date: day }, timeout: 55000 }).then(unwrap))),
          Promise.all(days.map(day => erpApi.getHourlyQualityProduction(day))),
        ])
        const mergeReports = (reports, getRows, fields) => {
          const byKey = new Map()
          reports.forEach((report, index) => {
            for (const row of getRows(report)) {
              if (previousDateValue && index === 0 && Number(row.heure) < 22) continue
              if (previousDateValue && index === 1 && Number(row.heure) >= 22) continue
              const key = comparisonKey(row.projet, row.ligne, row.heure)
              const entry = byKey.get(key) || { projet: row.projet, ligne: row.ligne, heure: Number(row.heure), ...Object.fromEntries(fields.map(field => [field, 0])) }
              for (const field of fields) entry[field] += Number(row[field] || 0)
              byKey.set(key, entry)
            }
          })
          return [...byKey.values()]
        }
        if (active) {
          setComparison(oracleResult.status === 'fulfilled' ? mergeReports(oracleResult.value, report => Array.isArray(report) ? report : [], ['delibera', 'firewall', 'csl']) : null)
          setErpComparison(erpResult.status === 'fulfilled' ? mergeReports(erpResult.value, report => report?.lignes || [], ['produitConforme']) : null)
          setComparisonError([
            ...(oracleResult.status === 'rejected' ? ['Délibéra / Firewall / CSL indisponibles'] : []),
            ...(erpResult.status === 'rejected' ? ['ERP indisponible'] : []),
          ].join(' · '))
        }
      } catch (failure) {
        if (active) setError(failure.response?.data?.error || failure.message)
      } finally { pending = false }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [date, currentHour < 6])
  useEffect(() => {
    const timer = window.setInterval(() => { setCurrentHour(tunisHour()); setToday(tunisDate()) }, 60000)
    return () => window.clearInterval(timer)
  }, [])
  const all = Array.isArray(data?.production) ? data.production : []
  const configuredTargets = Array.isArray(data?.targets) ? data.targets : []
  const projectOptions = [...new Set([...all.map(row => row.prj), ...configuredTargets.map(row => row.project)].filter(Boolean).map(projectKey))].sort((a, b) => a.localeCompare(b, 'fr'))
  const hours = shiftHours(currentHour)
  const shiftRows = groupDmcRows(all.filter(row => hours.includes(Number(row.hourly))))
  const projectRows = shiftRows.filter(row => !project || projectKey(row.prj) === project)
  const lineOptions = [...new Set([
    ...all.filter(row => !project || projectKey(row.prj) === project).map(row => projectKey(row.prj) === 'P74' ? row.lig : lineFamilyKey(row.lig)),
    ...configuredTargets.filter(row => !project || projectKey(row.project) === project).map(row => projectKey(row.project) === 'P74' ? row.line : lineFamilyKey(row.line)),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
  const selectedHour = hour && hours.includes(Number(hour)) ? hour : ''
  const rows = projectRows.filter(row => (!line || row.lig === line) && (!selectedHour || Number(row.hourly) === Number(selectedHour)))
  const production = rows.reduce((sum, row) => sum + Number(row.prod || 0), 0)
  const target = rows.reduce((sum, row) => sum + Number(row.target || 0), 0)
  return <section className="dash-content dmc-production-page"><div className="dmc-progress-card">
    <header className="dmc-production-heading"><h1>DMC — Production en temps réel</h1><p><span className="dmc-live-dot" />Source DMC</p></header>
    <div className="dmc-production-stats">
      <div className="dmc-stat dmc-stat-primary"><span className="dmc-stat-icon" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"><path d="m24 5 17 9-17 9L7 14l17-9Z"/><path d="m7 22 17 9 17-9M7 30l17 9 17-9"/></svg></span><div><span>Pièces produites</span><strong>{production.toLocaleString('fr-FR')}</strong></div></div>
      <div className="dmc-stat"><span className="dmc-stat-icon" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="24" cy="24" r="13"/><circle cx="24" cy="24" r="5" fill="currentColor"/><path d="M24 2v9M24 37v9M2 24h9M37 24h9"/></svg></span><div><span>Target</span><strong>{target.toLocaleString('fr-FR')}</strong></div></div>
      <div className="dmc-stat dmc-stat-completion"><div className="dmc-progress-ring" style={{ '--progress': `${Math.min(target ? production / target * 100 : 0, 100)}%` }}><strong>{target ? `${(production / target * 100).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %` : '—'}</strong></div><div className="dmc-completion-detail"><span>Réalisation</span><div className="dmc-progress-track"><span style={{ width: `${Math.min(target ? production / target * 100 : 0, 100)}%` }} /></div></div></div>
    </div>
    <div className="dmc-production-filters"><label><span>Date</span><input type="date" value={date} max={today} onChange={event => { if (event.target.value && event.target.value <= today) setDate(event.target.value) }} /></label>
      <label><span>Projet</span><select value={project} onChange={event => { setProject(event.target.value); setLine('') }}><option value="">Tous les projets</option>
        {projectOptions.map(value => <option key={value}>{value}</option>)}</select></label>
      <label><span>Ligne</span><select value={line} onChange={event => setLine(event.target.value)}><option value="">Toutes les lignes</option>
        {lineOptions.map(value => <option key={value}>{value}</option>)}</select></label>
      <label><span>Horaire</span><select value={selectedHour} onChange={event => setHour(event.target.value)}><option value="">Tout le shift actuel</option>
        {hours.map(value => <option key={value} value={value}>{String(value).padStart(2, '0')}h–{String((value + 1) % 24).padStart(2, '0')}h</option>)}</select></label></div>
    {error && <p role="alert">{error}</p>}
    {comparisonError && <p role="status" className="dmc-comparison-note">{comparisonError}</p>}
    {!data ? <p role="status">Chargement DMC…</p> : <>
      <p className="dmc-comparison-note">Comparaison par projet, ligne et heure selon les correspondances DMC / application. « — » indique une correspondance absente ou une source indisponible. Délibéra − ERP est calculé seulement lorsque les deux valeurs sont disponibles.</p>
      <div className="table-wrapper dmc-production-table-wrap"><table className="data-table dmc-production-table"><thead><tr>{['Heure', 'Projet', 'Ligne', 'Équipe', 'Target', 'Scan GAMMA', 'Écart', 'Scan Délibera', 'Délibéra − ERP'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => {
          const erpMatched = comparisonForDmcRow(row, shiftRows, erpComparison)
          const matched = comparisonForDmcRow(row, shiftRows, comparison)
          const difference = Number(row.prod || 0) - Number(row.target || 0)
          const scanGap = deliberaErpGap(matched, erpMatched)
          return <tr key={index}><td data-label="Heure">{row.hourly}h</td><td data-label="Projet">{row.prj}</td><td data-label="Ligne">{row.lig}</td><td data-label="Équipe">{row.eq}</td><td data-label="Target">{row.target}</td><td data-label="Scan GAMMA" className="dmc-production-value">{row.prod}</td>
            <td data-label="Écart"><span className={`dmc-difference ${difference > 0 ? 'positive' : difference < 0 ? 'negative' : 'neutral'}`}>{difference > 0 ? '+' : ''}{difference}</span></td>
            <td data-label="Scan Délibera">{compareValue(matched, 'delibera')}</td>
            <td data-label="Délibéra − ERP" className="dmc-source-gap"><strong>{scanGap === null ? '—' : `${scanGap > 0 ? '+' : ''}${scanGap.toLocaleString('fr-FR')}`}</strong></td></tr>
        })}{!rows.length && <tr className="dmc-empty-row"><td colSpan={9}>Aucune donnée pour cette sélection.</td></tr>}</tbody></table></div>
      <details className="dmc-production-targets"><summary>Targets configurés dans DMC</summary><div className="table-wrapper"><table className="data-table"><thead><tr><th>Projet</th><th>Ligne</th><th>Équipe</th><th>Date d’effet</th><th>Target initial</th></tr></thead>
        <tbody>{(Array.isArray(data.targets) ? data.targets : []).filter(row => !project || projectKey(row.project) === project).map(row =>
          <tr key={row.id}><td>{row.project}</td><td>{row.line}</td><td>{row.shift}</td><td>{row.effectiveDate}</td><td>{row.initialTarget}</td></tr>)}</tbody></table></div></details>
    </>}
  </div></section>
}
