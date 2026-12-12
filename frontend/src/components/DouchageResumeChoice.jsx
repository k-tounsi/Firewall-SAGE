import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageResumeChoice({ lots, onChoose, onNew }) {
  const [selectedId, setSelectedId] = useState(lots[0]?.id ? String(lots[0].id) : '')
  const dialog = useRef(null)
  const choose = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    choose.current?.focus()
    return () => node.close()
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-lot-choice" role="alertdialog" aria-modal="true"
      aria-labelledby="douchage-resume-choice-title" aria-describedby="douchage-resume-choice-message"
      onCancel={event => { event.preventDefault(); onNew() }}>
      <header><h2 id="douchage-resume-choice-title">Lot incomplet détecté</h2></header>
      <div className="douchage-lot-choice-content">
        <p id="douchage-resume-choice-message">Ce PN possède déjà un ou plusieurs lots incomplets. Voulez-vous continuer un lot existant ?</p>
        <div className="douchage-resume-options">
          {lots.map(lot => (
            <label key={lot.id}>
              <input type="radio" name="resume-lot" value={lot.id}
                checked={selectedId === String(lot.id)}
                onChange={event => setSelectedId(event.target.value)} />
              <span>
                <strong>Lot #{lot.id}</strong>
                <span>{lot.numeroContenant || 'Ancien lot sans S/M'} — {lot.avancement} / {lot.quantite}</span>
                <span>{lot.projet} / {lot.ligne || 'Sans ligne'} / {lot.version || 'Sans version'}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      <footer>
        <button type="button" className="btn btn-outline" onClick={onNew}>Préparer un nouveau carton</button>
        <button ref={choose} type="button" className="btn btn-primary"
          onClick={() => onChoose(lots.find(lot => String(lot.id) === selectedId))}>
          Continuer le lot sélectionné
        </button>
      </footer>
    </dialog>, document.body
  )
}
