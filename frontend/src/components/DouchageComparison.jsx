import { useEffect, useRef, useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'
import { projectsApi } from '../api/projects.api.js'
import Pagination from './Pagination.jsx'

function initialFilters() {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return { project: '', from: today, to: today, source: '' }
}
const dateText = value => value ? value.replace('T', ' ').slice(0, 19) : 'Non renseignée'

function ComparisonBars({ title, description, items, onSelect, selected }) {
  const max = Math.max(1, ...items.map(item => item.count))
  return <section className="comparison-chart">
    <h4>{title}</h4><p>{description}</p>
    {!items.length ? <p>Aucune donnée pour ces filtres.</p> : <div className="comparison-bars">
      {items.map(item => <div className="comparison-bar-row" key={item.label}>
        <div className="comparison-bar-label"><span>{item.label}</span><strong>{item.count.toLocaleString('fr-FR')}</strong></div>
        <div className="comparison-bar-track" aria-hidden="true"><span style={{ width: `${100 * item.count / max}%` }} /></div>
        {onSelect && item.value && <button type="button" className="comparison-link" aria-pressed={selected === item.value}
          onClick={() => onSelect(item.value)}>{selected === item.value ? 'Sélectionné ✓' : 'Explorer →'}</button>}
      </div>)}
    </div>}
  </section>
}

export default function DouchageComparison() {
  const [filters, setFilters] = useState(initialFilters)
  const [activeFilters, setActiveFilters] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [projects, setProjects] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [projectsError, setProjectsError] = useState(false)
  const [retry, setRetry] = useState(0)
  const started = useRef(false)

  useEffect(() => {
    if (!started.current) {
      started.current = true
      load(filters, 1)
    }
  }, [])

  useEffect(() => {
    let active = true
    setProjectsLoading(true)
    setProjectsError(false)
    projectsApi.getProjects().then(data => {
      if (active) setProjects([...new Set((data?.projects || []).map(p => String(p.name ?? p).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)))
    }).catch(() => {
      if (active) setProjectsError(true)
    }).finally(() => { if (active) setProjectsLoading(false) })
    return () => { active = false }
  }, [retry])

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
        project: selected.project.trim() || undefined, source: selected.source || undefined, page,
      })
      setActiveFilters({ ...selected })
      setResult(data)
    } catch (failure) {
      setError(failure.response?.data?.error || failure.message || 'Impossible de charger la comparaison.')
    } finally {
      setBusy(false)
    }
  }

  function explore(key, value) {
    const selected = { ...activeFilters, [key]: activeFilters[key] === value ? '' : value }
    setFilters(selected)
    load(selected, 1)
  }

  return <section className="card douchage-panel">
    <div className="douchage-history-heading">
      <div><h3>Comparaison des scans</h3><p>Délibéra, Firewall et CSL comparés à l’historique Douchage.</p></div>
    </div>
    <form className="douchage-filters douchage-reporting-filters" onSubmit={event => { event.preventDefault(); load(filters, 1) }}>
      <label>Projet<select className="form-input" value={filters.project} disabled={projectsLoading || projectsError} onChange={event => setFilters({ ...filters, project: event.target.value })}>
        <option value="">{projectsLoading ? 'Chargement des projets…' : 'Tous les projets'}</option>
        {projects.map(project => <option key={project} value={project}>{project}</option>)}
      </select></label>
      <label>Du<input type="date" className="form-input" value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} /></label>
      <label>Au<input type="date" className="form-input" value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} /></label>
      <div className="douchage-filter-actions"><button className="btn btn-primary" type="submit" disabled={busy}>Analyser</button></div>
    </form>
    <details className="comparison-guide"><summary>Comment lire cette comparaison ?</summary>
      <p>Les codes complets sont comparés sans tenir compte de la casse ni des espaces autour. Les trois codes Délibéra sont inclus. Tous les résultats Douchage (OK, NOK et MÉLANGE) sont recherchés sur tout l’historique disponible.</p>
      <p>Les dates filtrent la création dans Délibéra et le contrôle dans Firewall et CSL. Un code non trouvé peut avoir été supprimé ou appartenir à un projet qui ne passe pas par Douchage.</p>
    </details>
    {projectsError && <p role="alert">Impossible de charger les projets. <button type="button" className="btn" onClick={() => setRetry(value => value + 1)}>Réessayer</button></p>}
    {busy && <p role="status">Analyse en cours…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p><strong>{result.total}</strong> code(s) par projet non trouvés dans l’historique Douchage disponible.
        {' '}Filtres : {activeFilters.project || 'Tous les projets'} · {activeFilters.from || 'Sans date de début'} – {activeFilters.to || 'Sans date de fin'} · {activeFilters.source || 'Toutes les sources'}</p>
      <section className="bi-decision">
        <span className="bi-eyebrow">Aide à la décision</span><h4>Priorités de vérification</h4>
        <div className="bi-insights">
          <article><span>Codes à vérifier</span><strong>{result.total}</strong><p>Codes par projet absents de l’historique disponible.</p></article>
          <article><span>Projet le plus concerné</span><strong>{result.projects?.[0]?.project || '—'}</strong><p>{result.projects?.[0]?.count || 0} code(s) à vérifier.</p>
            {result.projects?.[0]?.project && <button type="button" className="report-explore" onClick={() => explore('project', result.projects[0].project)}>Examiner ce projet →</button>}</article>
          <article><span>Prochaine action</span><strong>{result.total ? 'Vérifier les codes' : 'Aucun écart trouvé'}</strong>
            <p>{result.total ? 'Contrôlez les sources et dates dans le détail ci-dessous.' : 'Élargissez la période pour poursuivre l’analyse.'}</p></article>
        </div>
      </section>
      <div className="douchage-history-kpis douchage-reporting-kpis comparison-kpis">
        <article><span>Codes par projet</span><strong>{result.total}</strong></article>
        <article><span>Délibéra</span><strong>{result.delibera}</strong></article>
        <article><span>Firewall</span><strong>{result.firewall}</strong></article>
        <article><span>CSL</span><strong>{result.csl}</strong></article>
      </div>
      <div className="comparison-charts">
        <ComparisonBars title="Répartition par source" description="Codes non retrouvés dans Douchage, par module. Un code peut figurer dans plusieurs modules."
          items={[{ label: 'Délibéra', value: 'delibera', count: result.delibera }, { label: 'Firewall', value: 'firewall', count: result.firewall }, { label: 'CSL', value: 'csl', count: result.csl }]}
          selected={activeFilters.source} onSelect={source => explore('source', source)} />
        <ComparisonBars title="Projets à examiner" description="Les 8 projets avec le plus de codes non retrouvés, sur toute la sélection."
          items={(result.projects || []).map(p => ({ label: p.project || 'Non renseigné', value: p.project, count: p.count }))}
          selected={activeFilters.project} onSelect={project => explore('project', project)} />
      </div>
      {(activeFilters.source || activeFilters.project) && <button type="button" className="report-explore" onClick={() => {
        const selected = { ...activeFilters, project: '', source: '' }; setFilters(selected); load(selected, 1)
      }}>Retirer les filtres projet et source</button>}
      <h4>Codes à vérifier</h4>
      <p>Consultez les sources et les dates pour rechercher chaque code dans son module d’origine.</p>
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
