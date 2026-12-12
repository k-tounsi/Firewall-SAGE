import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { douchageApi } from '../api/douchage.api.js'
import { GaliaLabelDiagram } from './DouchageGuide.jsx'
import DouchageResumeChoice from './DouchageResumeChoice.jsx'

export default function DouchageLotSetup({ current, references, submitting, error, onClose, onConfirm, onHelp }) {
  const [pn, setPn] = useState(current?.pnGalia || '')
  const [preparation, setPreparation] = useState(null)
  const [typeIndex, setTypeIndex] = useState('')
  const [quantity, setQuantity] = useState('')
  const [containerScan, setContainerScan] = useState('')
  const [containerLookup, setContainerLookup] = useState(null)
  const [resumeSelection, setResumeSelection] = useState(null)
  const [resolving, setResolving] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [resumePrompt, setResumePrompt] = useState(null)
  const dialog = useRef(null)
  const pnInput = useRef(null)
  const quantityInput = useRef(null)
  const containerInput = useRef(null)
  const typeInput = useRef(null)
  const confirmButton = useRef(null)
  const inFlight = useRef(false)
  const busy = resolving || submitting
  const type = typeIndex === '' ? null : preparation?.types[Number(typeIndex)]
  const availableResumes = preparation?.lotsAReprendre.filter(lot =>
    lot.projet === type?.projet && lot.ligne === type?.ligne && lot.version === type?.version)
  const resume = containerLookup?.lotAReprendre || resumeSelection
  const quantityValue = resume ? String(resume.quantite) : quantity
  const digits = quantityValue.trim().replace(/^Q/i, '')
  const amount = /^[0-9]+$/.test(digits) ? Number(digits) : 0
  const validQuantity = Number.isInteger(amount) && amount > 0 && amount <= 2147483647
  const stage = !preparation ? 'P' : !type ? 'TYPE' : !validQuantity ? 'Q' : !containerLookup ? 'S' : 'VALIDATE'

  function resetContainer() {
    setContainerScan('')
    setContainerLookup(null)
    setResumeSelection(null)
  }

  async function resolve(value = pn) {
    if (inFlight.current || submitting) return
    inFlight.current = true
    setResolving(true)
    setLookupError('')
    setPreparation(null)
    setTypeIndex('')
    setQuantity('')
    resetContainer()
    try {
      const result = await douchageApi.prepare(value.trim())
      setPn(result.pnGalia)
      setPreparation(result)
      setTypeIndex(result.types.length === 1 ? '0' : '')
      setQuantity('')
      const previous = result.lotsAReprendre.find(lot => lot.id === current?.id)
      if (previous) {
        const index = result.types.findIndex(type =>
          type.projet === previous.projet && type.ligne === previous.ligne && type.version === previous.version)
        if (index >= 0) {
          setTypeIndex(String(index))
          setResumeSelection(previous)
          setContainerScan(previous.numeroContenant || '')
        }
      }
      if (!previous && result.lotsAReprendre?.length) setResumePrompt(result.lotsAReprendre)
    } catch (error) {
      setLookupError(error.response?.data?.error || error.message)
    } finally {
      inFlight.current = false
      setResolving(false)
    }
  }

  async function resolveContainer() {
    if (inFlight.current || submitting) return
    if (!preparation || !type || !validQuantity) {
      setLookupError('Validez P, le type et la quantité Q avant de scanner le contenant S/M.')
      return
    }
    inFlight.current = true
    setResolving(true)
    setLookupError('')
    setContainerLookup(null)
    try {
      const result = await douchageApi.contenant(preparation.pnGalia, containerScan.trim())
      const previous = result.lotAReprendre
      if (resumeSelection && ((previous && previous.id !== resumeSelection.id)
        || (resumeSelection.numeroContenant && resumeSelection.numeroContenant !== result.numeroContenant))) {
        throw new Error('Ce code S/M ne correspond pas au lot choisi. Choisissez un nouveau contenant ou scannez le code de ce lot.')
      }
      if (previous) {
        const index = preparation.types.findIndex(type =>
          type.projet === previous.projet && type.ligne === previous.ligne && type.version === previous.version)
        if (index < 0) throw new Error("Le type du contenant n'est plus présent dans le catalogue Projets.")
        setTypeIndex(String(index))
      }
      setContainerScan(result.numeroContenant)
      setContainerLookup(result)
    } catch (error) {
      setLookupError(error.response?.data?.error || error.message)
    } finally {
      inFlight.current = false
      setResolving(false)
    }
  }

  useEffect(() => {
    const previous = document.activeElement
    if (current?.pnGalia) resolve(current.pnGalia)
    else pnInput.current?.focus()
    return () => previous?.focus()
  }, [current?.pnGalia])

  useEffect(() => {
    if (busy) return
    if (stage === 'P') pnInput.current?.focus()
    else if (stage === 'TYPE') typeInput.current?.focus()
    else if (stage === 'Q') quantityInput.current?.focus()
    else if (stage === 'S') containerInput.current?.focus()
    else confirmButton.current?.focus()
    // Quantity typing must not move focus to S/M before Enter.
  }, [preparation, typeIndex, busy, resumeSelection, containerLookup])

  function confirm(event) {
    event.preventDefault()
    if (busy) return
    if (!preparation) { resolve(); return }
    if (!type || !validQuantity) {
      setLookupError('Choisissez le type détecté et scannez Q suivi de la quantité, ou saisissez une quantité positive.')
      return
    }
    if (!containerLookup) {
      setLookupError('Scannez et validez le code S/M du contenant avant de commencer.')
      containerInput.current?.focus()
      return
    }
    setLookupError('')
    onConfirm({ pnGalia: preparation.pnGalia, quantite: amount, ...type, repriseLotId: resume?.id ?? null,
      numeroContenant: containerLookup.numeroContenant })
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); if (!busy) onClose() }
    if (event.key !== 'Tab') return
    const elements = dialog.current.querySelectorAll('button:not([disabled]),select:not([disabled]),input:not([disabled])')
    const first = elements[0]
    const last = elements[elements.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  return createPortal(
    <div className="delibera-setup-overlay">
    <form ref={dialog} className="delibera-setup douchage-lot-setup" role="dialog" aria-modal="true"
      aria-labelledby="douchage-setup-title" onSubmit={confirm} onKeyDown={handleKeyDown}>
      <header>
        <div>
          <span>PRÉPARATION DU LOT</span>
          <h3 id="douchage-setup-title">Préparer le lot de douchage</h3>
          <p>Scannez P… puis Q… puis S/M (S…) pour chaque nouveau carton. Un lot repris conserve sa quantité.</p>
        </div>
        <button type="button" aria-label="Fermer la préparation" disabled={busy} onClick={onClose}>×</button>
      </header>
      <div className="douchage-live-guidance">
        <p className="douchage-next-action" role="status">
          {stage === 'P' ? '→ Scannez le code P de votre étiquette GALIA'
            : stage === 'TYPE' ? '→ Choisissez la correspondance du lot'
            : stage === 'Q' ? '→ Scannez le code Q de la quantité'
            : stage === 'S' ? '→ Scannez le code S/M du contenant (commence par S)'
            : '→ Appuyez sur Entrée pour commencer le lot'}
        </p>
        <button type="button" disabled={busy} onClick={onHelp}>Voir le guide illustré</button>
      </div>
      <div className="delibera-setup__fields" aria-busy={busy}>
        <GaliaLabelDiagram activeCode={stage} />
        <label htmlFor="douchage-reference-code">1. Scanner le PN GALIA (commence par P)</label>
        <input ref={pnInput} id="douchage-reference-code" className="form-input" value={pn} disabled={busy}
          autoComplete="off" placeholder="P112584523R02" maxLength={128} onChange={event => {
            setPn(event.target.value); setPreparation(null); setTypeIndex(''); setQuantity(''); resetContainer(); setLookupError('')
          }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); resolve() } }} />
        <button type="button" disabled={busy || !pn.trim()} onClick={() => resolve()}>Détecter le PN GALIA</button>
        {references.length > 0 && <label>Ou choisir une référence enregistrée
          <select value={references.some(ref => ref.pnGalia === pn) ? pn : ''} disabled={busy}
            onChange={event => { setPn(event.target.value); resolve(event.target.value) }}>
            <option value="">Choisir une référence</option>
            {references.map(ref => <option key={ref.id} value={ref.pnGalia}>{ref.pnGalia}</option>)}
          </select>
        </label>}
        {preparation?.types.length > 1 && <>
          <label htmlFor="douchage-type">Plusieurs types correspondent : choisissez celui du lot</label>
          <select ref={typeInput} id="douchage-type" value={typeIndex} disabled={busy}
            onChange={event => { setTypeIndex(event.target.value); setQuantity(''); resetContainer(); setLookupError('') }}>
            <option value="">Choisir le type</option>
            {preparation.types.map((type, index) => <option key={index} value={String(index)}>
              {type.projet} / {type.ligne || 'Sans ligne'} / {type.version || 'Sans version'}
            </option>)}
          </select>
        </>}
        {type && <div className="douchage-detected-type" role="status">
          <p><strong>Projet :</strong> {type.projet}</p>
          <p><strong>Ligne :</strong> {type.ligne || 'Sans ligne'}</p>
          <p><strong>Version :</strong> {type.version || 'Sans version'}</p>
        </div>}
        {preparation && <>
          {availableResumes?.length > 0 && <label htmlFor="douchage-resume">
            Reprendre un carton en cours, ou préparer un nouveau contenant
            <select id="douchage-resume" value={resume?.id || ''} disabled={busy}
              onChange={event => {
                const previous = availableResumes.find(lot => String(lot.id) === event.target.value) || null
                setResumeSelection(previous); setQuantity(''); setContainerLookup(null)
                setContainerScan(previous?.numeroContenant || ''); setLookupError('')
              }}>
              <option value="">Nouveau contenant : scanner Q puis S/M</option>
              {availableResumes.map(lot => <option key={lot.id} value={lot.id}>
                Lot #{lot.id} — {lot.numeroContenant || 'Ancien lot sans S/M'} — {lot.avancement} / {lot.quantite}
              </option>)}
            </select>
          </label>}
          <label htmlFor="douchage-lot-quantity">2. Scanner la quantité (Q60 ou 60)</label>
          <input ref={quantityInput} id="douchage-lot-quantity" className="form-input" value={quantityValue}
            disabled={busy} readOnly={Boolean(resume)} maxLength={11}
            placeholder="Scanner Q60 ou saisir 60" autoComplete="off"
            onChange={event => { setQuantity(event.target.value); setLookupError('') }}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                if (validQuantity) containerInput.current?.focus()
                else confirm(event)
              }
            }} />
          <p>{resume
            ? `Reprise du lot #${resume.id} : ${resume.avancement} / ${resume.quantite}. Quantité conservée.`
            : 'Nouveau carton : scannez son code Q ou saisissez sa quantité, même si la référence existe déjà.'}</p>
          <label htmlFor="douchage-container-code">3. Scanner le numéro du contenant S/M (commence par S)</label>
          <input ref={containerInput} id="douchage-container-code" className="form-input" value={containerScan}
            disabled={busy || !type || !validQuantity} readOnly={Boolean(containerLookup)}
            maxLength={128} placeholder="S260144248" autoComplete="off" spellCheck={false}
            onChange={event => { setContainerScan(event.target.value); setContainerLookup(null); setLookupError('') }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); resolveContainer() } }} />
          <button type="button" disabled={busy || !validQuantity || !containerScan.trim()} onClick={resolveContainer}>
            Vérifier le contenant S/M
          </button>
          {containerLookup && <p role="status">{resume
            ? `Contenant ${containerLookup.numeroContenant} : reprise du lot #${resume.id}, ${resume.avancement} / ${resume.quantite}.`
            : `Nouveau contenant ${containerLookup.numeroContenant} : prêt à contrôler.`}</p>}
          {resumeSelection && !resumeSelection.numeroContenant && <p>L'ancien lot recevra ce numéro S/M à la validation ; sa progression sera conservée.</p>}
          {(containerLookup || resumeSelection) && <button type="button" disabled={busy} onClick={() => {
            resetContainer(); setQuantity(''); setLookupError('')
          }}>Changer le contenant</button>}
        </>}
        {busy && <p role="status">{resolving ? 'Vérification du PN ou du contenant…' : 'Validation du lot…'}</p>}
        {(lookupError || error) && <div className="douchage-error" role="alert">{lookupError || error}</div>}
      </div>
      <footer>
        <button type="button" disabled={busy} onClick={onClose}>Annuler</button>
        <button ref={confirmButton} type="submit" disabled={busy || !type || !validQuantity || !containerLookup}>Valider et commencer le scan</button>
      </footer>
    </form>
    {resumePrompt && <DouchageResumeChoice lots={resumePrompt}
      onChoose={previous => {
        const index = preparation?.types.findIndex(type =>
          type.projet === previous.projet && type.ligne === previous.ligne && type.version === previous.version)
        if (index >= 0) setTypeIndex(String(index))
        setResumeSelection(previous)
        setQuantity('')
        setContainerLookup(null)
        setContainerScan(previous.numeroContenant || '')
        setResumePrompt(null)
      }}
      onNew={() => setResumePrompt(null)} />}
    </div>, document.body
  )
}
