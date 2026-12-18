import { notify, confirmAction, promptAction } from '../utils/sweetDialogs.js'
import { useEffect, useRef, useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'
import Pagination from './Pagination.jsx'
import './DouchagePrintHistory.css'

const emptyFilters = { search: '', date: '', status: '' }
const dateText = value => value ? value.slice(0, 10).split('-').reverse().join('/') + ' ' + value.slice(11, 19) : 'Non disponible'
const errorText = error => error.response?.data?.error || error.message || "L'opération a échoué."
const statusText = {
  ENVOYE: 'Envoyé au réseau',
  ECHEC: "Échec d'envoi",
  EN_COURS: 'Envoi non confirmé',
}

export default function DouchagePrintHistory({ canWrite, user, onPrintingChange }) {
  const [view, setView] = useState('lots')
  const [filters, setFilters] = useState(emptyFilters)
  const [query, setQuery] = useState({ ...emptyFilters, page: 1 })
  const [data, setData] = useState(null)
  const [printers, setPrinters] = useState([])
  const [printerId, setPrinterId] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [printing, setPrinting] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const inFlight = useRef(false)
  const administrator = ['ADMIN', 'SUPERADMIN'].includes(user?.role?.toUpperCase())

  useEffect(() => {
    let alive = true
    setLoading(true)
    setData(null)
    setLoadError('')
    const request = view === 'prints'
      ? douchageApi.printHistory(query)
      : douchageApi.lotHistory({ search: query.search, date: query.date, page: query.page })
        .then(async lots => ({
          ...lots,
          latest: lots.lots.length ? await douchageApi.latestPrints(lots.lots.map(lot => lot.id)) : [],
        }))
    request.then(rows => { if (alive) setData({ view, result: rows }) })
      .catch(failure => { if (alive) setLoadError(errorText(failure)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [view, query, revision])

  useEffect(() => {
    let alive = true
    douchageApi.printers().then(rows => { if (alive) setPrinters(rows) })
      .catch(failure => { if (alive) setError(errorText(failure)) })
    return () => { alive = false }
  }, [])

  function changeView(next) {
    setView(next)
    setFilters(emptyFilters)
    setQuery({ ...emptyFilters, page: 1 })
    setNotice('')
  }

  async function reprint(row) {
    if (inFlight.current) return
    const lotId = view === 'prints' ? row.lotId : row.id
    if (!(await confirmAction(`Réimprimer l'étiquette du lot #${lotId} ? Vérifiez qu'aucune impression n'est déjà en attente.`))) return
    inFlight.current = true
    setPrinting(true)
    onPrintingChange?.(true)
    setError('')
    setNotice('')
    try {
      const result = await douchageApi.printLot(lotId, printerId || undefined)
      setNotice(result.message)
      setRevision(value => value + 1)
    } catch (failure) {
      setError(errorText(failure))
      // The server may have recorded a failed or uncertain send; refresh without retrying it.
      setRevision(value => value + 1)
    } finally {
      inFlight.current = false
      setPrinting(false)
      onPrintingChange?.(false)
    }
  }

  const result = data?.view === view ? data.result : null
  const rows = result ? (view === 'prints' ? result.entries : result.lots) : []
  const latest = new Map((result?.latest || []).map(entry => [entry.lotId, entry]))

  return (
    <section className="card douchage-panel douchage-print-history" aria-labelledby="print-history-title">
      <h3 id="print-history-title">Historique des impressions</h3>
      <p>Retrouvez une étiquette par lot, contenant S/M, PN, opérateur ou date, puis consultez ses détails ou réimprimez-la.</p>
      <p className="douchage-print-explanation">Les envois réseau sont journalisés à partir de cette mise à jour, hors pages de test.
        « Envoyé » ne confirme pas la sortie papier. Les impressions du navigateur ne sont pas suivies.
        Sans envoi enregistré, le statut des impressions antérieures est inconnu.</p>
      <div className="douchage-actions" role="group" aria-label="Historique à afficher">
        <button type="button" className={`btn ${view === 'lots' ? 'btn-primary' : 'btn-outline'}`}
          disabled={printing} aria-pressed={view === 'lots'} onClick={() => changeView('lots')}>Tous les lots</button>
        <button type="button" className={`btn ${view === 'prints' ? 'btn-primary' : 'btn-outline'}`}
          disabled={printing} aria-pressed={view === 'prints'} onClick={() => changeView('prints')}>Impressions réseau</button>
      </div>
      <form className="douchage-filters" onSubmit={event => {
        event.preventDefault()
        setQuery({ ...filters, page: 1 })
      }}>
        <label>Recherche
          <input className="form-input" placeholder="Lot, contenant S/M, PN, opérateur" maxLength={128}
            value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value })} />
        </label>
        <label>{view === 'prints' ? "Date d'envoi (Tunis)" : 'Date de préparation (Tunis)'}
          <input type="date" className="form-input" value={filters.date}
            onChange={event => setFilters({ ...filters, date: event.target.value })} />
        </label>
        {view === 'prints' && <label>Résultat
          <select className="form-select" value={filters.status}
            onChange={event => setFilters({ ...filters, status: event.target.value })}>
            <option value="">Tous les résultats</option>
            {Object.entries(statusText).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>}
        <button className="btn btn-primary" disabled={printing}>Rechercher</button>
        <button type="button" className="btn btn-outline" disabled={printing} onClick={() => {
          setFilters(emptyFilters); setQuery({ ...emptyFilters, page: 1 }); setRevision(value => value + 1)
        }}>Réinitialiser</button>
        <button type="button" className="btn btn-outline" disabled={loading || printing}
          onClick={() => setRevision(value => value + 1)}>Actualiser</button>
      </form>
      {canWrite && <label className="douchage-print-destination">Imprimante pour la réimpression
        <select className="form-select" value={printerId} disabled={printing}
          onChange={event => setPrinterId(event.target.value)}>
          <option value="">Imprimante réseau par défaut</option>
          {printers.filter(printer => printer.enabled && printer.ipAddress).map(printer =>
            <option key={printer.id} value={printer.id}>{printer.name} — {printer.ipAddress}</option>)}
        </select>
      </label>}
      {error && <div className="douchage-error" role="alert">{error}</div>}
      {loadError && <div className="douchage-error" role="alert">{loadError}</div>}
      {notice && <div className="douchage-notice" role="status">{notice}</div>}
      {loading && <p role="status">Chargement de l'historique…</p>}
      {result && <>
        <p><strong>{result.total}</strong> {view === 'prints' ? 'envoi(s)' : 'lot(s)'}</p>
        <div className="table-wrapper"><table className="data-table">
          <thead><tr>
            <th>{view === 'prints' ? "Date d'envoi" : 'Date de préparation'}</th>
            <th>Lot / Contenant S/M</th><th>PN GALIA</th><th>Opérateur</th>
            <th>{view === 'prints' ? 'Imprimante / IP / Résultat' : 'Dernier envoi / Imprimante / IP'}</th><th>Actions</th>
          </tr></thead>
          <tbody>{rows.map(row => {
            const lotId = view === 'prints' ? row.lotId : row.id
            const owner = view === 'prints' ? row.lotOperator : row.operateur
            const importedWithoutContext = owner === 'IMPORT_EXCEL_DATE_PIECE' && !row.projet
            const attempt = view === 'prints' ? row : latest.get(row.id)
            return <tr key={row.id}>
              <td>{importedWithoutContext && view === 'lots' ? (row.createdAt?.slice(0, 10).split('-').reverse().join('/') || 'Non disponible')
                : dateText(view === 'prints' ? row.requestedAt : row.createdAt)}
                {importedWithoutContext && view === 'lots' && <small> Date pièce Excel ; date du contrôle inconnue</small>}</td>
              <td><strong>#{lotId}</strong><br />{row.numeroContenant || 'Sans S/M'}</td>
              <td>{row.pnGalia}</td><td>{view === 'prints' ? row.requestedBy : owner}</td>
              <td>{view === 'lots' && <>{row.avancement} / {row.quantite} OK<br /></>}
                {attempt ? <>{view === 'lots' && <>{dateText(attempt.requestedAt)}<br /></>}
                  {attempt.printerName}<br />
                  <span className="douchage-print-ip">{attempt.ipAddress ? `IP : ${attempt.ipAddress}:${attempt.port}` : 'IP indisponible'}</span><br />
                  <strong>{statusText[attempt.status] || attempt.status}</strong></>
                  : <strong>Aucun envoi enregistré ; impression antérieure inconnue</strong>}</td>
              <td>
                <details><summary>Détails</summary><dl>
                  <dt>Opérateur du lot</dt><dd>{owner}</dd>
                  <dt>Projet / Ligne / Version</dt><dd>{row.projet || '-'} / {row.ligne || '-'} / {row.version || '-'}</dd>
                  <dt>Quantité</dt><dd>{row.quantite}</dd>
                  <dt>{importedWithoutContext ? 'Dernière date pièce Excel' : 'Fin du contrôle (Tunis)'}</dt>
                  <dd>{importedWithoutContext ? ((view === 'prints' ? row.validationAt : row.lastScanAt)?.slice(0, 10).split('-').reverse().join('/') || 'Non disponible')
                    : dateText(view === 'prints' ? row.validationAt : row.lastScanAt)}</dd>
                  {view === 'prints' && <>
                    <dt>Envoi n°</dt><dd>{row.id}</dd>
                    <dt>Destination</dt><dd>{row.ipAddress}:{row.port}</dd>
                    <dt>Fin de la tentative (Tunis)</dt><dd>{dateText(row.finishedAt)}</dd>
                    <dt>Message</dt><dd>{row.errorMessage || (row.status === 'ENVOYE'
                      ? 'Données transmises ; sortie papier non confirmée.'
                      : 'Vérifiez la file et le papier avant de relancer.')}</dd>
                  </>}
                </dl></details>
                {importedWithoutContext && <small>Import Excel : date du contrôle et contexte inconnus.</small>}
                {canWrite && (view === 'prints' || (row.avancement === row.quantite && (row.projet || importedWithoutContext))) &&
                  (administrator || (!importedWithoutContext && owner === user?.matricule)) &&
                  <button type="button" className="btn btn-primary" disabled={printing || loading}
                    onClick={() => reprint(row)}>Réimprimer</button>}
              </td>
            </tr>
          })}
          {!rows.length && <tr><td colSpan={6}>{view === 'prints'
            ? 'Aucun envoi enregistré pour ces filtres. Pour les lots, ouvrez « Tous les lots ».'
            : 'Aucun lot pour ces filtres.'}</td></tr>}
          </tbody>
        </table></div>
        <Pagination page={result.page} totalPages={result.totalPages} total={result.total} limit={50}
          onPage={page => { if (!printing) setQuery(previous => ({ ...previous, page })) }} />
      </>}
    </section>
  )
}
