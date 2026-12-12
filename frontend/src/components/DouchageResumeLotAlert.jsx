import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageResumeLotAlert({ lot, busy, onContinue, onCancel }) {
  const dialog = useRef(null)
  const continueButton = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    continueButton.current?.focus()
    return () => node.close()
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-resume-lot-alert" role="alertdialog" aria-modal="true"
      aria-labelledby="douchage-resume-lot-title" aria-describedby="douchage-resume-lot-message"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
      <header><h2 id="douchage-resume-lot-title">Lot incomplet trouvé</h2></header>
      <div className="douchage-resume-lot-content">
        <p id="douchage-resume-lot-message">Ce code-barres appartient déjà au lot incomplet <strong>#{lot.id}</strong>.</p>
        <dl>
          <dt>PN GALIA</dt><dd>{lot.pnGalia}</dd>
          <dt>Contenant S/M</dt><dd>{lot.numeroContenant || 'Ancien lot sans S/M'}</dd>
          <dt>Avancement</dt><dd>{lot.avancement} / {lot.quantity || lot.quantite}</dd>
        </dl>
        <p>Voulez-vous continuer sur ce lot incomplet ?</p>
      </div>
      <footer>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>Rester sur le lot actuel</button>
        <button ref={continueButton} type="button" className="btn btn-primary" disabled={busy} onClick={onContinue}>Continuer le lot #{lot.id}</button>
      </footer>
    </dialog>, document.body
  )
}
