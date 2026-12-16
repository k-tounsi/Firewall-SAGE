import { useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'
import Pagination from './Pagination.jsx'

const emptyFilters = { project: '', from: '', to: '' }
const dateText = value => value ? value.replace('T', ' ').slice(0, 19) : 'Non renseignée'

export default function DouchageComparison() {
  const [filters, setFilters] = useState(emptyFilters)
  const [activeFilters, setActiveFilters] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load(selected, page) {
    if (busy) return
    if (selected.from && selected.to && selected.from > selected.to) {
      setError('La date de début doit précéder la date de fin.')
      return
    }
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const data = await douchageApi.comparison({
        from: selected.from || undefined, to: selected.to || undefined,
        project: selected.project.trim() || undefined, page,
      })
      setActiveFilters({ ...selected })
      setResult(data)
    } catch (failure) {
      setError(failure.response?.data?.error || failure.message || 'Impossible de charger la comparaison.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="card douchage-panel">
    <div className="douchage-history-heading">
      <div><h3>Comparaison des scans</h3><p>Délibéra, Firewall et CSL comparés à l’historique Douchage.</p></div>
    </div>
    <p>Les codes complets sont comparés sans tenir compte de la casse ni des espaces autour. Les trois codes Délibéra sont inclus. Tous les résultats Douchage (OK, NOK et MÉLANGE) sont recherchés sur tout l’historique disponible.</p>
    <p>Un code non trouvé n’est pas une preuve d’absence : des scans peuvent avoir été supprimés, et certains projets ne passent pas par Douchage. Les dates filtrent les enregistrements des trois autres modules : date de création dans Délibéra (y compris les codes complémentaires), date du contrôle dans Firewall et CSL.</p>
    <form className="douchage-filters douchage-reporting-filters" onSubmit={event => { event.preventDefault(); load(filters, 1) }}>
      <label>Projet<input className="form-input" value={filters.project} onChange={event => setFilters({ ...filters, project: event.target.value })} placeholder="Tous les projets" /></label>
      <label>Du<input type="date" className="form-input" value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} /></label>
      <label>Au<input type="date" className="form-input" value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} /></label>
      <div className="douchage-filter-actions"><button className="btn btn-primary" type="submit" disabled={busy}>Analyser</button></div>
    </form>
    {busy && <p role="status">Analyse en cours…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p><strong>{result.total}</strong> code(s) par projet non trouvés dans l’historique Douchage disponible.
        {' '}Filtres : {activeFilters.project || 'Tous les projets'} · {activeFilters.from || 'Sans date de début'} – {activeFilters.to || 'Sans date de fin'}</p>
      <div className="douchage-history-kpis douchage-reporting-kpis">
        <article><span>Codes par projet</span><strong>{result.total}</strong></article>
        <article><span>Délibéra</span><strong>{result.delibera}</strong></article>
        <article><span>Firewall</span><strong>{result.firewall}</strong></article>
        <article><span>CSL</span><strong>{result.csl}</strong></article>
      </div>
      <p>Les totaux par source peuvent se chevaucher : un même code peut être présent dans plusieurs modules.</p>
      <div className="table-wrapper douchage-history-table">
        <table className="data-table">
          <thead><tr><th>Code complet</th><th>Projet</th><th>Sources</th><th>Premier enregistrement</th><th>Dernier enregistrement</th></tr></thead>
          <tbody>{result.rows.map(row => <tr key={`${row.project || ''}\u0000${row.code}`}>
            <td><span className="douchage-scan-code">{row.code}</span></td><td>{row.project || 'Non renseigné'}</td>
            <td>{row.sources}</td><td>{dateText(row.firstSeen)}</td><td>{dateText(row.lastSeen)}</td>
          </tr>)}
          {!result.rows.length && <tr><td colSpan={5}>Aucun code non trouvé pour ces filtres.</td></tr>}</tbody>
        </table>
      </div>
      <Pagination page={result.page} totalPages={Math.ceil(result.total / result.pageSize)}
        total={result.total} limit={result.pageSize} onPage={page => load(activeFilters, page)} />
    </>}
  </section>
}
