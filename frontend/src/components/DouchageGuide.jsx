import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export function DouchageSteps({ activeStep, autoScan = true, variant = 'douchage', countMode = 'CONNUE' }) {
  const inventory = variant === 'inventory'
  const steps = inventory
    ? [
        ['Préparer l’inventaire', countMode === 'RAFALE' ? 'Choisir le scan en rafale ; Q sera calculé à la fermeture' : 'Saisir la référence P, la quantité Q et le contenant S/M'],
        ['Compter les pièces', autoScan ? 'Scanner une pièce à la fois ; validation automatique' : 'Scanner une pièce, puis valider'],
        ['Clôturer le lot', 'Vérifier les quantités et imprimer l’étiquette'],
      ]
    : [
        ['Préparer le carton', 'Scanner P, Q puis S/M sur l’étiquette GALIA'],
        ['Contrôler les pièces', autoScan ? 'Une pièce à la fois ; lecture automatique sans Entrée' : 'Une pièce, puis Entrée'],
        ['Terminer le lot', 'Vérifier le total et préparer le carton suivant'],
      ]
  return <ol className="douchage-steps" aria-label={inventory ? 'Étapes de l’inventaire' : 'Étapes du douchage'}>
    {steps.map(([title, description], index) => <li key={title}
      className={activeStep === index + 1 ? 'active' : activeStep > index + 1 ? 'complete' : ''}
      aria-current={activeStep === index + 1 ? 'step' : undefined}>
      <strong><span className="douchage-step-number" aria-hidden="true">{activeStep > index + 1 ? '✓' : index + 1}</span>{title}</strong><span>{description}</span>
    </li>)}
  </ol>
}

export function GaliaLabelDiagram({ activeCode }) {
  const pnColor = activeCode === 'P' ? '#2563eb' : '#64748b'
  const quantityColor = activeCode === 'Q' ? '#c2410c' : '#64748b'
  const containerColor = activeCode === 'S' ? '#059669' : '#64748b'
  return <figure className="douchage-galia-diagram">
    <svg viewBox="0 0 600 260" role="img"
      aria-label="Schéma GALIA : flèche 1 vers PART NUMBER (P), flèche 2 vers QUANTITY (Q), flèche 3 vers SERIAL NUMBER (S/M)">
      <rect x="190" y="8" width="402" height="244" rx="10" fill="#fff" stroke="#cbd5e1" strokeWidth="2" />
      <rect x="200" y="16" width="382" height="70" rx="6" fill={activeCode === 'P' ? '#eff6ff' : '#f8fafc'} />
      <rect x="200" y="94" width="382" height="70" rx="6" fill={activeCode === 'Q' ? '#fff7ed' : '#f8fafc'} />
      <text x="216" y="39" fontSize="16" fontWeight="700" fill={pnColor}>PART NUMBER / RÉFÉRENCE (P)</text>
      <text x="216" y="69" fontSize="23" fontWeight="700" fill={pnColor}>P + numéro de référence</text>
      <text x="216" y="117" fontSize="16" fontWeight="700" fill={quantityColor}>QUANTITY / QUANTITÉ (Q)</text>
      <text x="216" y="147" fontSize="23" fontWeight="700" fill={quantityColor}>Q60 = 60 pièces</text>
      <circle cx="28" cy="51" r="23" fill={pnColor} />
      <text x="28" y="59" fontSize="24" fontWeight="700" fill="#fff" textAnchor="middle">1</text>
      <path d="M62 51H180M166 40L180 51L166 62" fill="none" stroke={pnColor} strokeWidth="5" />
      <circle cx="28" cy="129" r="23" fill={quantityColor} />
      <text x="28" y="137" fontSize="24" fontWeight="700" fill="#fff" textAnchor="middle">2</text>
      <path d="M62 129H180M166 118L180 129L166 140" fill="none" stroke={quantityColor} strokeWidth="5" />
      <rect x="200" y="172" width="382" height="70" rx="6" fill={activeCode === 'S' ? '#ecfdf5' : '#f8fafc'} />
      <text x="216" y="195" fontSize="16" fontWeight="700" fill={containerColor}>SERIAL NUMBER / CONTENANT (S/M)</text>
      <text x="216" y="225" fontSize="23" fontWeight="700" fill={containerColor}>S + numéro du contenant</text>
      <circle cx="28" cy="207" r="23" fill={containerColor} />
      <text x="28" y="215" fontSize="24" fontWeight="700" fill="#fff" textAnchor="middle">3</text>
      <path d="M62 207H180M166 196L180 207L166 218" fill="none" stroke={containerColor} strokeWidth="5" />
    </svg>
    <figcaption>Repérez ces zones sur votre étiquette. Ce schéma n'est pas un code-barres à scanner.</figcaption>
  </figure>
}

export default function DouchageGuide({ onClose }) {
  const dialog = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const node = dialog.current
    node.showModal()
    return () => { node.close(); previous?.focus() }
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-help" aria-labelledby="douchage-guide-title"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header>
        <h2 id="douchage-guide-title">Comment faire le douchage ?</h2>
        <button type="button" onClick={onClose} aria-label="Fermer le guide">×</button>
      </header>
      <div className="douchage-help-content">
        <DouchageSteps activeStep={1} />
        <h3>1. Sur l'étiquette du carton</h3>
        <GaliaLabelDiagram activeCode="P" />
        <p>Scannez <strong>P...</strong>, puis Entrée : projet, ligne et version sont détectés.
          Si plusieurs types existent, choisissez celui du lot.</p>
        <p>Pour chaque nouveau carton, scannez <strong>Q60</strong> ou saisissez <strong>60</strong>.
          Un lot inachevé du même opérateur et du même type est repris avec sa quantité et son avancement.
          Appuyez sur <strong>Entrée</strong> pour passer au code S/M.</p>
        <p>Puis scannez le <strong>numéro du contenant S/M</strong>, par exemple <strong>S260144248</strong>,
          et appuyez sur Entrée. Ce code commence par S et identifie ce carton, pas une pièce.</p>
        <p>Un numéro déjà connu propose uniquement son lot incomplet, avec sa quantité et sa progression.
          Un carton terminé, un autre PN ou un autre opérateur ne peut pas réutiliser ce numéro.
          Confirmez avec <strong>Valider et commencer le scan</strong> ou Entrée.</p>
        <h3>2. Sur chaque pièce</h3>
        <p>Scannez le code de la pièce : la validation est automatique après une pause de lecture.
          Attendez le résultat avant la pièce suivante. Le curseur revient automatiquement dans le champ de scan.</p>
        <p>Pour saisir un code au clavier, désactivez <strong>Validation automatique (douchette)</strong>,
          puis utilisez Entrée ou le bouton Valider. La préparation P/Q/S du carton reste validée par Entrée.</p>
        <ul className="douchage-result-guide">
          <li><strong className="douchage-badge ok">OK</strong> Pièce conforme : le compteur avance.</li>
          <li><strong className="douchage-badge nok">NOK</strong> Mauvaise référence : vérifiez la pièce, elle n'est pas comptée.</li>
          <li><strong className="douchage-badge melange">MÉLANGE</strong> Pièce appartenant à une autre référence connue : priere d'inserer le TAMPON.</li>
          <li><strong className="douchage-guide-duplicate">DOUBLON</strong> Déjà lu : ne pas compter une seconde fois.</li>
        </ul>
        <h3>3. Quand le compteur est complet</h3>
        <p>Le scan se bloque. Cliquez sur <strong>Préparer le lot suivant</strong>, puis scannez sa GALIA.</p>
      </div>
      <footer><button type="button" onClick={onClose}>J'ai compris, continuer</button></footer>
    </dialog>, document.body
  )
}
