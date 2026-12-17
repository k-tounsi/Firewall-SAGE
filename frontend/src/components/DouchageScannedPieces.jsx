import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { douchageApi } from '../api/douchage.api.js'

export default function DouchageScannedPieces({ lot, onClose }) {
  const dialog = useRef(null)
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const node = dialog.current
    const previous = document.activeElement
    node.showModal()
    return () => { node.close(); previous?.focus() }
  }, [])
  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    douchageApi.history({ lotId: lot.id, resultat: 'OK', page })
      .then(result => { if (active) setData(result) })
      .catch(failure => { if (active) setError(failure.message || 'Impossible de charger les pièces.') })
    return () => { active = false }
  }, [lot.id, page])
  return createPortal(
    <dialog ref={dialog} className="douchage-pieces-dialog" aria-labelledby="pieces-dialog-title"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header><div><span>Traçabilité du lot #{lot.id}</span><h2 id="pieces-dialog-title">Pièces déjà douchées</h2></div>
        <button type="button" className="lot-choice-close" onClick={onClose} aria-label="Fermer la liste">×</button></header>
      <div className="pieces-dialog-body">
        {error ? <p role="alert">{error}</p> : !data ? <p role="status">Chargement des pièces…</p> : <>
          <p><strong>{data.total}</strong> pièce(s) conforme(s) enregistrée(s).</p>
          {!data.scans.length ? <p>Aucune pièce conforme enregistrée dans ce lot.</p> :
            <div className="pieces-list">{data.scans.map(scan => <article key={scan.id}>
              <strong>{scan.scanBrut}</strong>
              <span>{scan.dateScan ? new Date(scan.dateScan).toLocaleString('fr-FR') : 'Date indisponible'} · {scan.operateur}</span>
            </article>)}</div>}
          {data.totalPages > 1 && <nav className="pieces-dialog-pages" aria-label="Pages des pièces">
            <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button>
            <span>{page} / {data.totalPages}</span>
            <button type="button" className="btn btn-outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Suivant</button>
          </nav>}
        </>}
      </div>
      <footer><button type="button" className="btn btn-primary" onClick={onClose}>Fermer</button></footer>
    </dialog>, document.body
  )
}
