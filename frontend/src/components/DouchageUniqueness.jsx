import { useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'

const fields = [
  { key: 'pn', label: 'Référence P', placeholder: 'Ex. P112584523R02' },
  { key: 'quantity', label: 'Quantité Q', placeholder: 'Ex. Q22' },
  { key: 'container', label: 'Contenant S/M', placeholder: 'Ex. S260144248' },
]
const statusLabels = { TERMINE: 'Complet', INCOMPLET: 'Incomplet', EN_COURS: 'En cours' }

export default function DouchageUniqueness() {
  const [enabled, setEnabled] = useState({ pn: true, quantity: true, container: true })
  const [values, setValues] = useState({ pn: '', quantity: '', container: '' })
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function check(event) {
    event.preventDefault()
    if (busy) return
    const active = fields.filter(field => enabled[field.key])
    if (!active.length) { setResult(null); setError('Activez au moins un champ.'); return }
    if (active.some(field => !values[field.key].trim())) {
      setResult(null); setError('Renseignez tous les champs activés.'); return
    }
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await douchageApi.uniqueness(Object.fromEntries(active.map(field => [field.key, values[field.key]]))))
    } catch (failure) {
      setError(failure.response?.data?.error || failure.message || 'Impossible de vérifier les champs.')
    } finally {
      setBusy(false)
    }
  }

  function resetResult() { setResult(null); setError('') }

  return <section className="card douchage-panel">
    <h3>Contrôle d’unicité P / Q / S/M</h3>
    <p>Activez les champs à contrôler. Un doublon correspond à un lot enregistré dont tous les champs activés sont identiques.</p>
    <form onSubmit={check}>
      <div className="douchage-filters douchage-reporting-filters">
        {fields.map(field => <div key={field.key}>
          <label><input type="checkbox" checked={enabled[field.key]} disabled={busy}
            onChange={event => { setEnabled({ ...enabled, [field.key]: event.target.checked }); resetResult() }} />
            {' '}{field.label} : {enabled[field.key] ? 'ON' : 'OFF'}</label>
          <input className="form-input" aria-label={field.label} value={values[field.key]} maxLength={128}
            required={enabled[field.key]} disabled={busy || !enabled[field.key]} autoComplete="off"
            placeholder={field.placeholder} onChange={event => {
              setValues({ ...values, [field.key]: event.target.value }); resetResult()
            }} />
        </div>)}
      </div>
      <div className="douchage-filter-actions"><button type="submit" className="btn btn-primary" disabled={busy}>Vérifier</button></div>
    </form>
    <p>La recherche est indicative et ne réserve pas de lot. Les lots supprimés ne sont pas inclus.</p>
    {busy && <p role="status">Vérification en cours…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <div className="douchage-reporting-card" role="status">
      {result.total > 0 ? <>
        <h4>Doublon : {result.total} lot(s) correspondant(s)</h4>
        {result.total > result.lots.length && <p>Les {result.lots.length} lots les plus récents sont affichés.</p>}
        <div className="table-wrapper"><table className="data-table">
          <thead><tr><th>Lot</th><th>P</th><th>Q</th><th>S/M</th><th>Projet</th><th>Opérateur</th><th>État</th></tr></thead>
          <tbody>{result.lots.map(lot => <tr key={lot.id}>
            <td>#{lot.id}</td><td>{lot.pnGalia}</td><td>{lot.quantite}</td><td>{lot.numeroContenant || '—'}</td>
            <td>{lot.projet || '—'}</td><td>{lot.operateur}</td><td>{statusLabels[lot.status] || lot.status}</td>
          </tr>)}</tbody>
        </table></div>
      </> : <><h4>Aucun doublon trouvé</h4><p>Aucun lot enregistré ne correspond à tous les champs activés.</p></>}
    </div>}
  </section>
}
