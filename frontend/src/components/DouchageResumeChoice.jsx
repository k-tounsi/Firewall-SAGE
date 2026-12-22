import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

function ContainerIllustration() {
  return <svg className="lot-choice-illustration" viewBox="0 0 220 130" aria-hidden="true">
    <defs>
      <linearGradient id="box-front" x2="1" y2="1"><stop stopColor="#73b8a4" /><stop offset="1" stopColor="#397c68" /></linearGradient>
      <linearGradient id="scanner-body" x2="1" y2="1"><stop stopColor="#426d60" /><stop offset=".55" stopColor="#17382e" /><stop offset="1" stopColor="#10291f" /></linearGradient>
      <filter id="scanner-glow"><feGaussianBlur stdDeviation="4" /></filter>
    </defs>
    <path d="M99 42 157 25 207 37 151 55Z" fill="#9acdbb" />
    <path d="M99 42 151 55 151 113 99 99Z" fill="url(#box-front)" />
    <path d="M151 55 207 37 207 94 151 113Z" fill="#33705b" />
    <path d="m170 34 16 4-14 5-16-4z" fill="#6ca78f" />
    <g transform="translate(113 60) rotate(12)">
      <rect width="30" height="36" rx="3" fill="#e7fff2" />
      {[5, 8, 12, 15, 19, 23, 26].map((x, i) => <path key={x} d={`M${x} 5v25`} stroke="#215b43" strokeWidth={i % 3 === 0 ? 2 : 1} />)}
    </g>
    <path d="M72 42 124 69" stroke="#42ff9c" strokeWidth="7" filter="url(#scanner-glow)" />
    <g transform="rotate(18 54 65)">
      <path d="M39 51 60 52 56 107Q49 119 36 110Z" fill="url(#scanner-body)" stroke="#537c67" />
      <path d="M23 30Q26 20 39 20L77 23Q89 25 90 38L86 53Q82 59 69 57L30 52Q19 47 23 30Z" fill="url(#scanner-body)" stroke="#60b892" strokeWidth="2" />
      <path d="M84 28q8 11 0 25" fill="none" stroke="#58f1aa" strokeWidth="3" />
    </g>
  </svg>
}

export default function DouchageResumeChoice({ lots, onChoose, onNew, onRestart, canRestart = true }) {
  const dialog = useRef(null)
  const [choice, setChoice] = useState(null)
  const backButton = useRef(null)
  const lot = lots[0]
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    if (choice) backButton.current?.focus()
  }, [choice])
  if (!lot) return null
  return createPortal(
    <dialog ref={dialog} className="douchage-lot-choice" aria-labelledby="lot-choice-title"
      onCancel={event => { event.preventDefault(); if (choice) setChoice(null); else onNew() }}>
      <header>
        <div className="lot-choice-header-row"><span><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" /></svg> Lot à reprendre</span>
          <button type="button" className="lot-choice-close" aria-label="Fermer et effacer le contenant S/M" onClick={onNew}>×</button></div>
        <h2 id="lot-choice-title">{choice ? 'Êtes-vous sûr ?' : 'Un lot est déjà ouvert avec ce S/M'}</h2>
        <ContainerIllustration />
      </header>
      <div className="douchage-lot-choice-content">
        <p className="lot-choice-description">Le contenant <strong>{lot.numeroContenant}</strong> est associé au lot ouvert <b>#{lot.id}</b>.
          {' '}{lot.avancement} pièce(s) douchée(s) sur {lot.quantite}.</p>
        {choice ? <div className="lot-choice-confirm">
          <p>{choice === 'continue' ? 'Continuer avec les pièces déjà douchées ?' : 'Retirer les anciens scans et recommencer à zéro ? Leur trace sera archivée.'}</p>
          <div className="lot-choice-cards">
            <button ref={backButton} type="button" className="lot-choice-card restart" onClick={() => setChoice(null)}>
              <strong>Non, revenir aux choix</strong>
            </button>
            <button type="button" className="lot-choice-card continue" onClick={() => choice === 'continue' ? onChoose(lot) : onRestart()}>
              <strong>Oui, confirmer</strong>
            </button>
          </div>
        </div> : <div className="lot-choice-cards">
          <button type="button" className="lot-choice-card continue" onClick={() => onChoose(lot)}>
            <span className="lot-choice-symbol" aria-hidden="true">▶</span>
            <span className="lot-choice-card-text"><strong>Continuer le lot</strong><em>✓ Recommandé</em>
              <span>Garder les {lot.avancement} pièces déjà douchées et scanner la suite.</span></span>
          </button>
          {canRestart && <button type="button" className="lot-choice-card restart" onClick={() => setChoice('restart')}>
            <span className="lot-choice-symbol" aria-hidden="true">↻</span>
            <span className="lot-choice-card-text"><strong>Repartir de zéro</strong>
              <span>Retirer les anciens scans du lot et recommencer à 0. Leur trace sera archivée.</span></span>
          </button>}
        </div>}
      </div>
    </dialog>, document.body
  )
}
