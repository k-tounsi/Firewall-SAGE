import { notify, confirmAction, promptAction } from '../utils/sweetDialogs.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { douchageApi } from '../api/douchage.api.js'
import DouchageUiIcon from './DouchageUiIcon.jsx'
import { galiaInputError, isGaliaControlEnabled } from '../utils/galiaInputRules.js'
import DouchageResumeChoice from './DouchageResumeChoice.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'

export default function DouchageLotSetup({ current, submitting, error, onClose, onConfirm, onHelp, pda = false }) {
  const { user } = useAuth()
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
  const [inputControl] = useState(isGaliaControlEnabled)
  const [touched, setTouched] = useState({})
  const fieldError = (field, value) => inputControl ? galiaInputError(field, value) : ''
  const touch = field => setTouched(previous => ({ ...previous, [field]: true }))
  const dialog = useRef(null)
  const pnInput = useRef(null)
  const quantityInput = useRef(null)
  const containerInput = useRef(null)
  const typeInput = useRef(null)
  const confirmButton = useRef(null)
  const inFlight = useRef(false)
  const attemptedPn = useRef('')
  const attemptedContainer = useRef('')
  const autoStartedContainer = useRef('')
  const busy = resolving || submitting
  const type = typeIndex === '' ? null : preparation?.types[Number(typeIndex)]
  const resume = containerLookup?.lotAReprendre || resumeSelection
  const quantityValue = resume ? String(resume.quantite) : quantity
  const digits = quantityValue.trim().replace(/^Q/i, '')
  const amount = /^[0-9]+$/.test(digits) ? Number(digits) : 0
  const validQuantity = Number.isInteger(amount) && amount > 0 && amount <= 2147483647 && !fieldError('quantity', quantityValue)
  const stage = !preparation ? 'P' : !type ? 'TYPE' : !validQuantity ? 'Q' : !containerLookup ? 'S' : 'VALIDATE'

  function resetContainer() {
    autoStartedContainer.current = ''
    setContainerScan('')
    setContainerLookup(null)
    setResumeSelection(null)
    attemptedContainer.current = ''
  }

  async function rejectInput(field, message) {
    setLookupError('')
    setTouched(previous => ({ ...previous, [field]: false }))
    if (field === 'pn') { setPn(''); attemptedPn.current = ''; setPreparation(null) }
    if (field === 'quantity') setQuantity('')
    if (field === 'container') resetContainer()
    await notify(message)
    const input = field === 'pn' ? pnInput : field === 'quantity' ? quantityInput : containerInput
    window.setTimeout(() => input.current?.focus(), 0)
  }

  async function resolve(value = pn) {
    if (inFlight.current || submitting) return
    const invalid = fieldError('pn', value)
    if (invalid) { await rejectInput('pn', invalid); return }
    attemptedPn.current = value.trim()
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
    } catch (error) {
      const message = error.response?.data?.error || error.message
      await rejectInput('pn', message)
    } finally {
      inFlight.current = false
      setResolving(false)
    }
  }

  async function resolveContainer() {
    if (inFlight.current || submitting) return
    const invalid = fieldError('container', containerScan)
    if (invalid) { await rejectInput('container', invalid); return }
    if (!preparation || !type || !validQuantity) {
      setLookupError('Validez P, le type et la quantité Q avant de scanner le contenant S/M.')
      return
    }
    attemptedContainer.current = containerScan.trim()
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
        setResumePrompt([previous])
      }
      setContainerScan(result.numeroContenant)
      setContainerLookup(result)
    } catch (error) {
      const message = error.response?.data?.error || error.message
      await rejectInput('container', message)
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
    const value = pn.trim()
    if (busy || preparation || !value || attemptedPn.current === value) return
    const timer = window.setTimeout(() => resolve(value), 350)
    return () => window.clearTimeout(timer)
  }, [pn, preparation, busy])

  useEffect(() => {
    const value = containerScan.trim()
    if (busy || !preparation || !type || !validQuantity || containerLookup || !value || attemptedContainer.current === value) return
    const timer = window.setTimeout(() => resolveContainer(), 350)
    return () => window.clearTimeout(timer)
  }, [containerScan, containerLookup, preparation, type, validQuantity, busy])

  useEffect(() => {
    if (busy || !quantity.trim() || validQuantity) return
    const timer = window.setTimeout(() => rejectInput('quantity', fieldError('quantity', quantity)
      || 'Quantité invalide. Saisissez un entier positif avec ou sans Q.'), 500)
    return () => window.clearTimeout(timer)
  }, [quantity, validQuantity, busy])

  useEffect(() => {
    if (busy || !preparation || !type || !validQuantity || !containerLookup
      || containerLookup.lotAReprendre || resumeSelection || resumePrompt) return
    const container = containerLookup.numeroContenant
    if (autoStartedContainer.current === container) return
    autoStartedContainer.current = container
    onConfirm({ pnGalia: preparation.pnGalia, quantite: amount, ...type,
      repriseLotId: null, numeroContenant: container })
  }, [busy, preparation, type, validQuantity, containerLookup, resumeSelection, resumePrompt, amount, onConfirm])

  useEffect(() => {
    if (busy) return
    if (stage === 'P') pnInput.current?.focus()
    else if (stage === 'TYPE') typeInput.current?.focus()
    else if (stage === 'Q' || stage === 'S') {
      const input = stage === 'Q' ? quantityInput.current : containerInput.current
      const timer = window.setTimeout(() => {
        input?.focus({ preventScroll: true })
        input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, stage === 'S' ? 350 : 0)
      return () => window.clearTimeout(timer)
    }
    else confirmButton.current?.focus()
    // Quantity typing must not move focus to S/M before Enter.
  }, [stage, quantity, preparation, typeIndex, busy, resumeSelection, containerLookup])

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

  async function restartLot() {
    const previous = resumePrompt?.[0]
    if (!previous || inFlight.current) return
    inFlight.current = true
    setResolving(true)
    setLookupError('')
    setResumePrompt(null)
    try {
      const updated = await douchageApi.restartLot(previous.id, previous.avancement)
      openExistingLot(updated)
    } catch (error) {
      setContainerLookup(null)
      setLookupError(error.response?.data?.error || error.message)
    } finally {
      inFlight.current = false
      setResolving(false)
    }
  }

  function openExistingLot(previous) {
    setResumePrompt(null)
    onConfirm({
      pnGalia: preparation.pnGalia, quantite: previous.quantite,
      projet: previous.projet, ligne: previous.ligne || '', version: previous.version || '',
      repriseLotId: previous.id, numeroContenant: previous.numeroContenant,
    })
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
    <div className={`delibera-setup-overlay${pda ? ' pda-setup-overlay' : ''}`}>
    <form ref={dialog} className={`delibera-setup douchage-lot-setup${pda ? ' pda-simple-setup' : ''}`} role="dialog" aria-modal="true"
      aria-labelledby="douchage-setup-title" onSubmit={confirm} onKeyDown={handleKeyDown}>
      <header>
        <div className="setup-header-icon"><DouchageUiIcon name="box" /></div>
        <div>
          <span>PRÉPARATION DU LOT</span>
          <h3 id="douchage-setup-title">{pda ? 'Préparer le lot' : 'Préparer le lot de douchage'}</h3>
          <p>Scannez P… puis Q… puis S/M (S…) pour chaque nouveau carton. Un lot repris conserve sa quantité.</p>
        </div>
        <button type="button" aria-label="Fermer la préparation" disabled={busy} onClick={onClose}>×</button>
      </header>
      <div className="douchage-live-guidance">
        <div className="setup-guide-icon"><DouchageUiIcon name="barcode" /></div>
        <div className="setup-guide-text"><small>Étape {stage === 'P' ? 1 : stage === 'TYPE' || stage === 'Q' ? 2 : 3} sur 3</small>
        <p className="douchage-next-action" role="status">
          {stage === 'P' ? '→ Scannez le code P de votre étiquette GALIA'
            : stage === 'TYPE' ? '→ Choisissez la correspondance du lot'
            : stage === 'Q' ? '→ Scannez le code Q de la quantité'
            : stage === 'S' ? '→ Scannez le code du contenant, avec ou sans préfixe S ou M'
            : '→ Appuyez sur Entrée pour commencer le lot'}
        </p>
        </div>
        <button type="button" disabled={busy} onClick={onHelp}>Voir le guide illustré</button>
      </div>
      <div className="delibera-setup__fields" aria-busy={busy}>
        {preparation && <div className="setup-reference-summary" role="status">
          <div><small>Référence GALIA validée</small><strong>{preparation.pnGalia}</strong></div>
          <button type="button" disabled={busy} onClick={() => {
            pnInput.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
            pnInput.current?.focus({ preventScroll: true })
            pnInput.current?.select()
          }}>Modifier le PN</button>
        </div>}
        {stage === 'P' && !pda && <>
        <div className="setup-galia-reference" aria-label="Rappel des zones de l’étiquette GALIA">
          <div className="setup-label-example" aria-hidden="true">
            <strong>GALIA</strong><div className="setup-label-bars" />
            <span className={stage === 'P' ? 'active' : ''}>P : P112584523R02</span>
            <span className={stage === 'Q' ? 'active' : ''}>Q : Q60</span>
            <span className={stage === 'S' ? 'active' : ''}>S/M : S260144248</span>
          </div>
          <div className="setup-code-reminder">
            <strong>Rappel · Zones à scanner</strong>
            {[['P', 'Référence GALIA', 'Numéro de référence'], ['Q', 'Quantité', 'Q60 = 60 pièces'], ['S', 'Contenant S/M', 'Numéro du contenant']].map(([code, title, description], index) =>
              <div key={code} className={stage === code ? 'active' : ''}><b>{index + 1}</b><span><strong>{code === 'S' ? 'S/M' : code} – {title}</strong><small>{description}</small></span><DouchageUiIcon name={code === 'Q' ? 'layers' : code === 'S' ? 'box' : 'barcode'} /></div>)}
          </div>
        </div>
        <p className="setup-diagram-note"><DouchageUiIcon name="info" /> Schéma illustratif : repérez ces zones sur votre étiquette.</p>
        </>}
        <label htmlFor="douchage-reference-code">1. Scanner le PN GALIA (avec ou sans P)</label>
        <div className="setup-input-wrap"><DouchageUiIcon name="barcode" />
        <input ref={pnInput} id="douchage-reference-code" className="form-input" value={pn} disabled={busy}
          aria-invalid={Boolean(touched.pn && fieldError('pn', pn))} onBlur={() => touch('pn')}
          autoComplete="off" placeholder="P112584523R02" maxLength={128} onChange={event => {
            setPn(event.target.value); setPreparation(null); setTypeIndex(''); setQuantity(''); resetContainer(); setLookupError('')
          }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); resolve() } }} /></div>
        <p>La référence est recherchée automatiquement dans le catalogue Projets.</p>
        {touched.pn && fieldError('pn', pn) && <p className="setup-field-error" role="alert">{fieldError('pn', pn)}</p>}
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
          <p><DouchageUiIcon name="box" /><strong>Projet :</strong> {type.projet}</p>
          <p><DouchageUiIcon name="layers" /><strong>Ligne :</strong> {type.ligne || 'Sans ligne'}</p>
          <p><strong>Version :</strong> {type.version || 'Sans version'}</p>
        </div>}
        {preparation && <>
          <label htmlFor="douchage-lot-quantity">2. Scanner la quantité (Q60 ou 60)</label>
          <div className="setup-input-wrap"><DouchageUiIcon name="barcode" />
          <input ref={quantityInput} id="douchage-lot-quantity" className="form-input" value={quantityValue}
            aria-invalid={Boolean(touched.quantity && fieldError('quantity', quantityValue))} onBlur={() => touch('quantity')}
            disabled={busy} readOnly={Boolean(resume)} maxLength={11}
            placeholder="Scanner Q60 ou saisir 60" autoComplete="off"
            onChange={event => { setQuantity(event.target.value); setLookupError('') }}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                if (validQuantity) containerInput.current?.focus()
                else confirm(event)
              }
            }} /></div>
          <p>{resume
            ? `Reprise du lot #${resume.id} : ${resume.avancement} / ${resume.quantite}. Quantité conservée.`
            : 'Nouveau carton : scannez son code Q ou saisissez sa quantité, même si la référence existe déjà.'}</p>
          {touched.quantity && fieldError('quantity', quantityValue) && <p className="setup-field-error" role="alert">{fieldError('quantity', quantityValue)}</p>}
          <label htmlFor="douchage-container-code">3. Scanner le numéro du contenant S/M (avec ou sans S ou M)</label>
          <div className="setup-input-wrap"><DouchageUiIcon name="barcode" />
          <input ref={containerInput} id="douchage-container-code" className="form-input" value={containerScan}
            aria-invalid={Boolean(touched.container && fieldError('container', containerScan))} onBlur={() => touch('container')}
            disabled={busy || !type || !validQuantity} readOnly={Boolean(containerLookup)}
            maxLength={128} placeholder="S260144248" autoComplete="off" spellCheck={false}
            onChange={event => { attemptedContainer.current = ''; setContainerScan(event.target.value); setContainerLookup(null); setLookupError('') }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); resolveContainer() } }} /></div>
          {touched.container && fieldError('container', containerScan) && <p className="setup-field-error" role="alert">{fieldError('container', containerScan)}</p>}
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
        <button ref={confirmButton} type="submit" disabled={busy || !type || !validQuantity || !containerLookup}>{pda ? 'Commencer le scan' : 'Valider et commencer le scan'}</button>
      </footer>
    </form>
    {resumePrompt && <DouchageResumeChoice lots={resumePrompt}
      canRestart={resumePrompt[0]?.operateur === user?.matricule}
      onChoose={openExistingLot}
      onRestart={restartLot}
      onNew={() => {
        setResumePrompt(null); resetContainer(); setLookupError('')
        window.setTimeout(() => containerInput.current?.focus(), 0)
      }} />}
    </div>, document.body
  )
}
