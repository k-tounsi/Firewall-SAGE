import { useState } from 'react'

const colors = ['ok', 'nok', 'melange']
const labels = ['OK', 'NOK', 'Mélange']
const percent = (n, total) => total ? `${(n / total * 100).toFixed(1)} %` : '—'
const counts = row => [row.okCount || 0, row.nokCount || 0, row.melangeCount || 0]
const sum = values => values.reduce((a, b) => a + b, 0)

function Legend() {
  return <div className="report-legend">{labels.map((label, i) => <span key={label}><i className={`report-dot ${colors[i]}`} />{label}</span>)}</div>
}

export function ReportingChart({ title, rows = [], ranking = false, onSelect }) {
  const [expanded, setExpanded] = useState(false)
  const [sort, setSort] = useState('anomalies')
  const anomalyCount = row => (row.nokCount || 0) + (row.melangeCount || 0)
  const volume = row => sum(counts(row))
  const rate = row => volume(row) ? anomalyCount(row) / volume(row) : 0
  const metric = sort === 'rate' ? rate : sort === 'volume' ? volume : anomalyCount
  const ordered = [...rows].sort((a, b) => metric(b) - metric(a) || anomalyCount(b) - anomalyCount(a))
  const max = rows.reduce((largest, row) => {
    const values = counts(row)
    return Math.max(largest, ranking ? values[1] + values[2] : sum(values))
  }, 0)
  return <section className="douchage-reporting-card report-chart">
    <h4>{title}</h4><Legend />
    <div className="bi-switch" role="group" aria-label={`Trier : ${title}`}>
      {[['anomalies', 'Anomalies'], ['rate', 'Taux'], ['volume', 'Volume']].map(([key, label]) =>
        <button type="button" key={key} aria-pressed={sort === key} onClick={() => { setSort(key); setExpanded(false) }}>{label}</button>)}
    </div>
    <p className="report-empty">Tri par {sort === 'rate' ? 'taux d’anomalies' : sort === 'volume' ? 'volume de scans' : 'nombre d’anomalies'}{ranking ? ' parmi les 10 PN les plus concernés' : ''}.</p>
    {!rows.length ? <p className="report-empty">Aucun résultat pour ces filtres.</p> :
      <div className="report-bars">{(expanded ? ordered : ordered.slice(0, 8)).map((row, index) => {
        const values = counts(row)
        const total = sum(values)
        const anomalies = values[1] + values[2]
        return <div className="report-bar-row" key={ranking ? `${row.pnGalia}:${row.project}` : row.label ?? index}>
          <div className="report-bar-label"><strong>{row.label ?? row.pnGalia}{ranking && ` (${row.project || 'Sans projet'})`}</strong>
            <span>{ranking ? `${row.lots} lot(s) · ${anomalies} anomalie(s)` : `${total} scan(s) · ${percent(anomalies, total)} anomalies`}</span></div>
          <div className="report-bar-track" role="img" aria-label={values.map((v, i) => `${labels[i]} ${v}`).join(', ')}>
            {values.map((value, i) => value > 0 && (!ranking || i !== 0) && <span key={i} className={colors[i]} title={`${labels[i]} : ${value}`}
              style={{ width: `${max ? value / max * 100 : 0}%` }} />)}
          </div>
          {onSelect && <button type="button" className="report-explore" onClick={() => onSelect(row)}>Filtrer sur ce résultat →</button>}
        </div>
      })}</div>}
    {rows.length > 8 && <button type="button" className="report-expand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? 'Afficher moins' : `Afficher les ${rows.length} résultats`}</button>}
  </section>
}

export function ReportingDecisions({ data, onProject }) {
  const projects = (data.projects || []).filter(row => row.scans > 0).map(row => ({
    ...row, anomalies: (row.nokCount || 0) + (row.melangeCount || 0),
  })).filter(row => row.anomalies > 0).sort((a, b) => b.anomalies - a.anomalies)
  const focus = projects[0]
  const rate = data.scans ? ((data.nokCount + data.melangeCount) / data.scans * 100) : 0
  return <section className="bi-decision">
    <div><span className="bi-eyebrow">Aide à la décision</span><h4>Points de vigilance</h4></div>
    <div className="bi-insights">
      <article><span>Taux global d’anomalies</span><strong>{data.scans ? percent(data.nokCount + data.melangeCount, data.scans) : '—'}</strong>
        <p>{data.scans ? `${data.nokCount + data.melangeCount} anomalies sur ${data.scans} scans.` : 'Aucun scan sur cette période.'}</p></article>
      <article><span>Projet avec le plus d’anomalies</span><strong>{focus?.label || 'Aucun'}</strong>
        <p>{focus ? `${focus.anomalies} anomalies sur ${focus.scans} scans · ${percent(focus.anomalies, focus.scans)}.` : 'Aucune anomalie enregistrée.'}</p>
        {focus && focus.label !== 'Sans projet' && <button className="report-explore" type="button" onClick={() => onProject(focus.label)}>Analyser ce projet →</button>}</article>
      <article><span>Références à vérifier</span><strong>{data.topPn?.length || 0}</strong>
        <p>{data.topPn?.length ? `Consultez le classement des PN pour identifier les causes. Taux global : ${rate.toFixed(1)} %.` : 'Aucun PN avec anomalie dans la sélection.'}</p></article>
    </div>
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
  const [metric, setMetric] = useState('volume')
  const shown = expanded ? rows : rows.slice(-12)
  const value = row => metric === 'rate' ? (row.scans ? ((row.nokCount || 0) + (row.melangeCount || 0)) / row.scans * 100 : 0) : row.scans || 0
  const max = metric === 'rate' ? 100 : Math.max(1, ...shown.map(value))
  const points = shown.map((row, i) => ({
    x: shown.length === 1 ? 180 : 16 + i * 328 / Math.max(1, shown.length - 1),
    y: 110 - value(row) / max * 90,
    row,
  }))
  const line = points.map(p => `${p.x},${p.y}`).join(' ')
  return <section className="douchage-reporting-card report-chart">
    <h4>{title}</h4>
    <div className="bi-switch" role="group" aria-label="Mesure du graphique">
      <button type="button" aria-pressed={metric === 'volume'} onClick={() => setMetric('volume')}>Volume</button>
      <button type="button" aria-pressed={metric === 'rate'} onClick={() => setMetric('rate')}>Taux d’anomalies</button>
    </div>
    <p className="report-empty">{metric === 'rate' ? 'Part des scans NOK et mélange · échelle 0–100 %' : 'Volume de scans dans le temps'}</p>
    {!shown.length ? <p className="report-empty">Aucun résultat pour ces filtres.</p> : <>
      <svg className="report-trend" viewBox="0 0 360 138" role="img" aria-label={shown.map(row => `${row.label} : ${row.scans} scans`).join('; ')}>
        {[20, 65, 110].map(y => <line key={y} x1="16" x2="344" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" />)}
        {points.length > 1 && <polygon points={`16,110 ${line} 344,110`} fill="#d7eee1" />}
        <polyline points={line} fill="none" stroke="#16734f" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map(({ x, y, row }, i) => <circle key={i} cx={x} cy={y} r="3.5" fill="#16734f"><title>{row.label} · {row.scans} scans</title></circle>)}
        <text x="16" y="132" fontSize="10" fill="#64748b">{shown[0].label}</text>
        {shown.length > 1 && <text x="344" y="132" textAnchor="end" fontSize="10" fill="#64748b">{shown[shown.length - 1].label}</text>}
      </svg>
      <div className="report-trend-values">{shown.map(row => <span key={row.label}>{row.label} <strong>{metric === 'rate' ? percent((row.nokCount || 0) + (row.melangeCount || 0), row.scans) : row.scans}</strong></span>)}</div>
    </>}
    {rows.length > 12 && <button type="button" className="report-expand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? 'Afficher les 12 derniers' : 'Afficher toute la période'}</button>}
  </section>
}
