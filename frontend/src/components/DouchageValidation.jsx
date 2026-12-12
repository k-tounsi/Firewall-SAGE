import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageValidation({ validation, onClose, onNext, onDirectPrint }) {
  const dialog = useRef(null)
  const { lot, dateValidation } = validation
  const date = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short', timeStyle: 'medium', timeZone: 'Africa/Tunis',
  }).format(new Date(dateValidation + '+01:00'))

  useEffect(() => {
    const previous = document.activeElement
    const node = dialog.current
    node.showModal()
    return () => { node.close(); previous?.focus() }
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-validation" aria-labelledby="douchage-validation-title"
      onCancel={event => { event.preventDefault(); onClose() }}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}>
      <header className="douchage-no-print">
        <h2 id="douchage-validation-title">Carton complet — Étiquette de validation</h2>
        <button type="button" onClick={onClose} aria-label="Fermer la validation">×</button>
      </header>
      <section className="douchage-validation-label" aria-label="Étiquette de conformité du contenant">
        <h2>CONTENU DU CONTENANT CONFORME</h2>
        <p className="douchage-validation-pn">{lot.pnGalia.replace(/^P/i, '')}</p>
        <dl>
          <dt>Lot de douchage</dt><dd>#{lot.id}</dd>
          <dt>N° contenant (S/M)</dt><dd>{lot.numeroContenant || 'Ancien lot sans S/M'}</dd>
          <dt>Projet / Ligne / Version</dt><dd>{lot.projet} / {lot.ligne || 'Sans ligne'} / {lot.version || 'Sans version'}</dd>
          <dt>Pièces OK uniques contrôlées</dt><dd>{lot.avancement} / {lot.quantite}</dd>
          <dt>Opérateur</dt><dd>{lot.operateur}</dd>
          <dt>Fin du contrôle (Africa/Tunis)</dt><dd>{date}</dd>
        </dl>
        <p>Contrôle de douchage : référence des pièces conforme à la GALIA du contenant.</p>
      </section>
      <footer className="douchage-no-print">
        <p>Impression A5 (148 × 210 mm). Collez cette validation sur le carton correspondant.</p>
        <button type="button" onClick={() => window.print()}>Imprimer l'étiquette A5</button>
        {onDirectPrint && <button type="button" onClick={() => onDirectPrint(lot.id)}>Impression directe réseau</button>}
        {onNext && <button type="button" onClick={onNext}>Préparer le lot suivant</button>}
        <button type="button" onClick={onClose}>Fermer</button>
      </footer>
    </dialog>, document.body
  )
}
