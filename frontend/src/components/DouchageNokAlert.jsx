import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageNokAlert({ alert, onAcknowledge }) {
  const dialog = useRef(null)
  const message = useRef(null)
  const acknowledge = useRef(null)
  const duplicate = alert.kind === 'duplicate'
  const melange = alert.kind === 'melange'
  const title = duplicate ? 'DOUBLON — Pièce déjà lue'
    : melange ? 'MÉLANGE — Pièce d\'une autre référence'
    : 'NOK — Pièce non conforme'

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    message.current.focus()
    return () => node.close()
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-nok-alert" role="alertdialog" aria-modal="true"
      aria-labelledby="douchage-nok-title" aria-describedby="douchage-nok-message"
      onCancel={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape' || (event.key === 'Enter' && event.target !== acknowledge.current)) {
          event.preventDefault()
        }
      }}>
      <header><h2 id="douchage-nok-title">{title}</h2></header>
      <div className="douchage-nok-content">
        <p ref={message} id="douchage-nok-message" tabIndex={-1}>{alert.message}</p>
        <dl>
          <dt>Référence GALIA attendue</dt><dd>{alert.pnGalia}</dd>
          <dt>Scan lu</dt><dd>{alert.scanBrut}</dd>
        </dl>
        {duplicate
          ? <p><strong>Cette pièce n'est pas comptée une seconde fois.</strong> Vérifiez le lot avant de continuer.</p>
          : melange
            ? <p><strong>Prière d'insérer le TAMPON.</strong> Cette pièce appartient à une autre référence PN GALIA et n'est pas comptée dans ce lot.</p>
            : <p><strong>Cette pièce n'est pas comptée.</strong> Vérifiez sa référence avant de continuer.</p>}
        <p>Le douchage est bloqué jusqu'à confirmation de lecture.</p>
      </div>
      <footer><button ref={acknowledge} type="button" onClick={onAcknowledge}>OK, j'ai lu</button></footer>
    </dialog>, document.body
  )
}
