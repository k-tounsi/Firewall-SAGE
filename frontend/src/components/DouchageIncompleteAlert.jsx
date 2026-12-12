import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageIncompleteAlert({ lot, busy, onConfirm, onCancel }) {
  const dialog = useRef(null)
  const acknowledge = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    acknowledge.current?.focus()
    return () => node.close()
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-incomplete-alert" role="alertdialog" aria-modal="true"
      aria-labelledby="douchage-incomplete-title" aria-describedby="douchage-incomplete-message"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
      <header><h2 id="douchage-incomplete-title">Mettre le lot incomplet</h2></header>
      <div className="douchage-incomplete-content">
        <p id="douchage-incomplete-message">Vous avez {lot.avancement} pièces OK sur {lot.quantite} attendues.</p>
        <dl>
          <dt>Lot</dt><dd>#{lot.id}</dd>
          <dt>PN GALIA</dt><dd>{lot.pnGalia}</dd>
          <dt>Contenant S/M</dt><dd>{lot.numeroContenant || 'Ancien lot sans S/M'}</dd>
        </dl>
        <p><strong>Le lot sera conservé dans l'historique comme INCOMPLET.</strong> Il pourra être repris uniquement avec son PN et son contenant.</p>
      </div>
      <footer>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>Annuler</button>
        <button ref={acknowledge} type="button" className="btn btn-danger" disabled={busy} onClick={onConfirm}>OK, j'ai lu — mettre incomplet</button>
      </footer>
    </dialog>, document.body
  )
}
