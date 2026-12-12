import { useEffect, useState } from 'react'
import { projectsApi } from '../api/projects.api.js'

const scopes = { PROJECT: 'Projet', VERSION: 'Version', REFERENCE: 'PDEF / version' }
const value = item => item === null || item === undefined || item === '' ? '—' : String(item)

function Settings({ settings }) {
  if (!settings || !Array.isArray(settings.rules)) return <span>Paramètres indisponibles</span>
  return <div style={{ minWidth: 250 }}>
    <div>Contrôles : <strong>{settings.controlsEnabled ? 'activés' : 'désactivés'}</strong></div>
    <div>Longueur Firewall / CSL : {value(settings.barcodeLength)}</div>
    {settings.configured === false && <div>Valeurs héritées</div>}
    {settings.rules.map((rule, index) => <div key={index} style={{ marginTop: 8 }}>
      <strong>Code {index + 1}</strong>
      <div>Longueur : {value(rule.length)} · Début : {value(rule.prefix)} · Fin : {value(rule.suffix)}</div>
      <div>Segment fixe : {value(rule.fixedValue ?? rule.fixedPart)} · Position : {value(rule.fixedPosition ?? (rule.fixedValue == null && rule.fixedPart ? 1 : null))}</div>
      <div>Partie unique : {value(rule.uniqueFrom)} à {rule.uniqueFrom != null && rule.uniqueTo == null ? 'fin du code' : value(rule.uniqueTo)}</div>
      {index > 0 && <div>Doublons : {rule.allowDuplicates ? 'autorisés' : 'interdits'}</div>}
    </div>)}
  </div>
}

export default function ScanSettingsHistory({ projects }) {
  const [project, setProject] = useState('')
  const [page, setPage] = useState(1)
  const [history, setHistory] = useState(null)
  const [current, setCurrent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [currentLoading, setCurrentLoading] = useState(false)
  const [error, setError] = useState('')
  const [currentError, setCurrentError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    projectsApi.scanSettingsHistory(project || undefined, page)
      .then(data => {
        if (!Array.isArray(data?.rows)) throw new Error('Réponse historique invalide.')
        if (active) setHistory(data)
      })
      .catch(e => { if (active) setError(e.response?.data?.error || e.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [project, page, refresh])

  useEffect(() => {
    let active = true
    setCurrent(null); setCurrentError('')
    if (!project) { setCurrentLoading(false); return () => { active = false } }
    setCurrentLoading(true)
    projectsApi.scanSettingsConfigurations(project)
      .then(data => {
        if (!Array.isArray(data?.rows)) throw new Error('Réponse des paramètres invalide.')
        if (active) setCurrent(data.rows)
      })
      .catch(e => { if (active) setCurrentError(e.response?.data?.error || e.message) })
      .finally(() => { if (active) setCurrentLoading(false) })
    return () => { active = false }
  }, [project, refresh])

  return <div className="proj-panel">
    <h3>Historique des conditions de scan et d’unicité</h3>
    <p>Les modifications sont enregistrées à partir de la mise en service de cet historique. Les anciens auteurs et valeurs ne peuvent pas être reconstitués.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', margin: '16px 0' }}>
      <label>Projet<br />
        <select className="form-input" value={project} onChange={e => { setProject(e.target.value); setPage(1) }}>
          <option value="">Tous les projets</option>
          {projects.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </label>
      <button className="btn btn-secondary" onClick={() => setRefresh(n => n + 1)}>Actualiser</button>
    </div>
    {error && <div className="alert alert-error" role="alert">Historique : {error}</div>}
    {loading ? <p role="status">Chargement de l’historique…</p> : !error && history && <>
      <p>{history.total} modification(s) · Page {page} / {Math.max(1, Math.ceil(history.total / 25))}</p>
      <div className="table-container"><table className="data-table">
        <thead><tr><th>Date / heure</th><th>Utilisateur</th><th>Projet</th><th>Portée</th><th>Avant</th><th>Après</th></tr></thead>
        <tbody>
          {history.rows.map(row => <tr key={row.id}>
            <td>{new Date(row.occurredAt).toLocaleString('fr-FR')}</td>
            <td>{row.actor}</td><td>{row.project}</td>
            <td>{scopes[row.scope] || row.scope}{row.pdef && <div>PDEF : {row.pdef}</div>}{row.scope !== 'PROJECT' && <div>Version : {row.version || 'Sans version'}</div>}</td>
            <td><Settings settings={row.before} /></td><td><Settings settings={row.after} /></td>
          </tr>)}
          {!history.rows.length && <tr><td colSpan={6}>Aucune modification enregistrée.</td></tr>}
        </tbody>
      </table></div>
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <button className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Précédent</button>
        <button className="btn btn-secondary" disabled={page * 25 >= history.total} onClick={() => setPage(n => n + 1)}>Suivant</button>
      </div>
    </>}
    <h3 style={{ marginTop: 28 }}>Paramètres actuellement enregistrés</h3>
    <p>Sélectionnez un projet pour consulter ses paramètres existants, même si les contrôles sont désactivés. Leur auteur et date d’origine ne sont pas connus.</p>
    {currentError && <div className="alert alert-error" role="alert">Paramètres : {currentError}</div>}
    {currentLoading && <p role="status">Chargement des paramètres…</p>}
    {current && <div className="table-container"><table className="data-table">
      <thead><tr><th>Portée</th><th>PDEF</th><th>Version</th><th>Paramètres enregistrés</th></tr></thead>
      <tbody>{current.map((row, index) => <tr key={`${row.scope}-${row.pdef || ''}-${row.version || ''}-${index}`}>
        <td>{scopes[row.scope] || row.scope}</td><td>{value(row.pdef)}</td>
        <td>{row.scope === 'PROJECT' ? '—' : row.version || 'Sans version'}</td>
        <td><Settings settings={row.settings} /></td>
      </tr>)}</tbody>
    </table></div>}
  </div>
}
