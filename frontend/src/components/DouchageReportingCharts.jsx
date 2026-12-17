import { useState } from 'react'

const colors = ['ok', 'nok', 'melange']
const labels = ['OK', 'NOK', 'Mélange']
const percent = (n, total) => total ? `${(n / total * 100).toFixed(1)} %` : '—'
const counts = row => [row.okCount || 0, row.nokCount || 0, row.melangeCount || 0]
const sum = values => values.reduce((a, b) => a + b, 0)

function Legend() {
  return <div className="report-legend">{labels.map((label, i) => <span key={label}><i className={`report-dot ${colors[i]}`} />{label}</span>)}</div>
}

export function ReportingChart({ title, rows = [], ranking = false }) {
  const [expanded, setExpanded] = useState(false)
  const max = rows.reduce((largest, row) => {
    const values = counts(row)
    return Math.max(largest, ranking ? values[1] + values[2] : sum(values))
  }, 0)
  return <section className="douchage-reporting-card report-chart">
    <h4>{title}</h4><Legend />
    {!rows.length ? <p className="report-empty">Aucun résultat pour ces filtres.</p> :
      <div className="report-bars">{(expanded ? rows : rows.slice(0, 8)).map((row, index) => {
        const values = counts(row)
        const total = sum(values)
        const anomalies = values[1] + values[2]
        return <div className="report-bar-row" key={row.label ?? row.pnGalia ?? index}>
          <div className="report-bar-label"><strong>{row.label ?? row.pnGalia}</strong>
            <span>{ranking ? `${row.lots} lot(s) · ${anomalies} anomalie(s)` : `${total} scan(s) · ${percent(anomalies, total)} anomalies`}</span></div>
          <div className="report-bar-track" role="img" aria-label={values.map((v, i) => `${labels[i]} ${v}`).join(', ')}>
            {values.map((value, i) => value > 0 && (!ranking || i !== 0) && <span key={i} className={colors[i]} title={`${labels[i]} : ${value}`}
              style={{ width: `${max ? value / max * 100 : 0}%` }} />)}
          </div>
        </div>
      })}</div>}
    {rows.length > 8 && <button type="button" className="report-expand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? 'Afficher moins' : `Afficher les ${rows.length} résultats`}</button>}
  </section>
}

export function ReportingOverview({ data }) {
  const values = counts(data)
  const [ok, nok, mixed] = values
  const total = data.scans || 0
  const combined = sum(values)
  const first = combined ? ok / combined * 100 : 0
  const second = combined ? (ok + nok) / combined * 100 : 0
  return <div className="douchage-reporting-grid">
    <article className="douchage-reporting-card report-overview">
      <h4>Résultat des scans</h4>
      <div className="report-donut-layout">
        <div className="report-donut" role="img" aria-label={`${total} scans, ${ok} OK, ${nok} NOK, ${mixed} mélange`}
          style={{ background: combined ? `conic-gradient(#16835e 0% ${first}%, #dc4949 ${first}% ${second}%, #8555c5 ${second}% 100%)` : '#e2e8f0' }}>
          <div><strong>{total}</strong><span>scans</span></div>
        </div>
        <div className="report-donut-legend">{values.map((value, i) => <div key={i}>
          <i className={`report-dot ${colors[i]}`} /><span>{labels[i]}</span><strong>{value}</strong>
        </div>)}</div>
      </div>
    </article>
    <article className="douchage-reporting-card report-overview report-rate">
      <h4>Taux d’anomalies</h4><strong>{percent(nok + mixed, total)}</strong>
      <div className="report-rate-track"><span style={{ width: `${total ? Math.min(100, (nok + mixed) / total * 100) : 0}%` }} /></div>
      <p>{nok + mixed} scan(s) NOK ou mélange sur {total} scans contrôlés.</p>
    </article>
  </div>
}

export function ReportingTrend({ title, rows = [] }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? rows : rows.slice(-12)
  const max = Math.max(1, ...shown.map(row => row.scans || 0))
  const points = shown.map((row, i) => ({
    x: shown.length === 1 ? 180 : 16 + i * 328 / Math.max(1, shown.length - 1),
    y: 110 - (row.scans || 0) / max * 90,
    row,
  }))
  const line = points.map(p => `${p.x},${p.y}`).join(' ')
  return <section className="douchage-reporting-card report-chart">
    <h4>{title}</h4>
    <p className="report-empty">Volume de scans dans le temps</p>
    {!shown.length ? <p className="report-empty">Aucun résultat pour ces filtres.</p> : <>
      <svg className="report-trend" viewBox="0 0 360 138" role="img" aria-label={shown.map(row => `${row.label} : ${row.scans} scans`).join('; ')}>
        {[20, 65, 110].map(y => <line key={y} x1="16" x2="344" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" />)}
        {points.length > 1 && <polygon points={`16,110 ${line} 344,110`} fill="#d7eee1" />}
        <polyline points={line} fill="none" stroke="#16734f" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map(({ x, y, row }, i) => <circle key={i} cx={x} cy={y} r="3.5" fill="#16734f"><title>{row.label} · {row.scans} scans</title></circle>)}
        <text x="16" y="132" fontSize="10" fill="#64748b">{shown[0].label}</text>
        {shown.length > 1 && <text x="344" y="132" textAnchor="end" fontSize="10" fill="#64748b">{shown[shown.length - 1].label}</text>}
      </svg>
      <div className="report-trend-values">{shown.map(row => <span key={row.label}>{row.label} <strong>{row.scans}</strong></span>)}</div>
    </>}
    {rows.length > 12 && <button type="button" className="report-expand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? 'Afficher les 12 derniers' : 'Afficher toute la période'}</button>}
  </section>
}
