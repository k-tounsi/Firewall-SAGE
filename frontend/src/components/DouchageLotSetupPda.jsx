import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { douchageApi } from '../api/douchage.api.js'
import './DouchageLotSetupPda.css'

export default function DouchageLotSetupPda({ current, references, submitting, error, onClose, onConfirm }) {
  const [pn, setPn] = useState(current?.pnGalia || '')
  const [preparation, setPreparation] = useState(null)
  const [typeIndex, setTypeIndex] = useState('')
  const [quantity, setQuantity] = useState('')
  const [container, setContainer] = useState('')
  const [containerLookup, setContainerLookup] = useState(null)
  const [resume, setResume] = useState(null)
  const [lookupError, setLookupError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef(null)
  const pnInput = useRef(null)
  const quantityInput = useRef(null)
  const containerInput = useRef(null)
  const confirmButton = useRef(null)
  const pnTimer = useRef(null)
  const quantityTimer = useRef(null)
  const containerTimer = useRef(null)
  const inFlight = useRef(false)

  const type = typeIndex === '' ? null : preparation?.types[Number(typeIndex)]
  const quantityDigits = quantity.trim().replace(/^Q/i, '')
  const quantityValue = resume ? String(resume.quantite) : quantityDigits
  const amount = /^[0-9]+$/.test(quantityValue) ? Number(quantityValue) : 0
  const validQuantity = Number.isInteger(amount) && amount > 0 && amount <= 2147483647

  useEffect(() => {
    pnInput.current?.focus()
  }, [])

  useEffect(() => () => {
    clearTimeout(pnTimer.current)
    clearTimeout(quantityTimer.current)
    clearTimeout(containerTimer.current)
  }, [])

  function resetContainer() {
    setContainer('')
    setContainerLookup(null)
  }

  async function resolvePn(value = pn) {
    const code = value.trim()
    if (!code || inFlight.current || busy || submitting) return
    inFlight.current = true
    setBusy(true)
    setLookupError('')
    try {
      const result = await douchageApi.prepare(code)
      setPn(result.pnGalia)
      setPreparation(result)
      setTypeIndex(result.types.length === 1 ? '0' : '')
      setQuantity('')
      resetContainer()
      setResume(null)
      if (result.lotsAReprendre?.length) {
        setResume(result.lotsAReprendre[0])
        setQuantity(String(result.lotsAReprendre[0].quantite))
        setContainer(result.lotsAReprendre[0].numeroContenant || '')
        const firstType = result.types.findIndex(type =>
          type.projet === result.lotsAReprendre[0].projet
          && type.ligne === result.lotsAReprendre[0].ligne
          && type.version === result.lotsAReprendre[0].version)
        if (firstType >= 0) setTypeIndex(String(firstType))
      }
      window.setTimeout(() => quantityInput.current?.focus(), 20)
    } catch (error) {
      setLookupError(error.response?.data?.error || error.message)
      pnInput.current?.focus()
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  async function resolveContainer(value = container) {
    if (!preparation || !type || !validQuantity || inFlight.current || busy || submitting) return
    const code = value.trim()
    if (!code) return
    inFlight.current = true
    setBusy(true)
    setLookupError('')
    try {
      const result = await douchageApi.contenant(preparation.pnGalia, code)
      setContainer(result.numeroContenant)
      setContainerLookup(result)
      if (result.lotAReprendre) setResume(result.lotAReprendre)
      window.setTimeout(() => confirmButton.current?.focus(), 20)
    } catch (error) {
      setLookupError(error.response?.data?.error || error.message)
      containerInput.current?.focus()
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function onPnChange(value) {
    setPn(value.toUpperCase())
    setPreparation(null)
    setTypeIndex('')
    setQuantity('')
    resetContainer()
    setResume(null)
    clearTimeout(pnTimer.current)
    if (/^(?:P[A-Z0-9]{12,127}|[A-Z0-9]{12,127})$/i.test(value.trim())) {
      pnTimer.current = window.setTimeout(() => resolvePn(value), 300)
    }
  }

  function onQuantityChange(value) {
    if (resume) return
    setQuantity(value.toUpperCase())
    clearTimeout(quantityTimer.current)
    const digits = value.trim().replace(/^Q/i, '')
    if (/^[0-9]+$/.test(digits) && Number(digits) > 0) {
      quantityTimer.current = window.setTimeout(() => containerInput.current?.focus(), 300)
    }
  }

  function onContainerChange(value) {
    setContainer(value.toUpperCase())
    setContainerLookup(null)
    clearTimeout(containerTimer.current)
    if (/^(?:S[A-Z0-9]{1,127}|[0-9]{1,127})$/i.test(value.trim())) {
      containerTimer.current = window.setTimeout(() => resolveContainer(value), 300)
    }
  }

  function confirm(event) {
    event?.preventDefault()
    if (busy || !preparation || !type || !validQuantity || !containerLookup) return
    onConfirm({
      pnGalia: preparation.pnGalia,
      quantite: amount,
      ...type,
      repriseLotId: resume?.id ?? null,
      numeroContenant: containerLookup.numeroContenant,
    })
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!busy) onClose()
    }
  }

  return createPortal(
    <div className="douchage-pda-overlay">
      <form ref={dialog} className="douchage-pda-setup" role="dialog" aria-modal="true"
        aria-labelledby="douchage-pda-setup-title" onSubmit={confirm} onKeyDown={handleKeyDown}>
        <header>
          <div>
            <span>NOUVEAU CARTON</span>
            <h3 id="douchage-pda-setup-title">Préparer P → Q → S/M</h3>
          </div>
          <button type="button" aria-label="Fermer la préparation" disabled={busy} onClick={onClose}>×</button>
        </header>

        <main>
          <label htmlFor="pda-pn">1. PN GALIA (avec ou sans P)</label>
          <input ref={pnInput} id="pda-pn" className="douchage-pda-large-input"
            value={pn} disabled={busy} autoComplete="off" placeholder="P..."
            onChange={event => onPnChange(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                resolvePn()
              }
            }} />

          {preparation?.types.length > 1 && (
            <label htmlFor="pda-type">Type
              <select id="pda-type" value={typeIndex} disabled={busy}
                onChange={event => setTypeIndex(event.target.value)}>
                <option value="">Choisir</option>
                {preparation.types.map((candidate, index) => (
                  <option key={index} value={String(index)}>
                    {candidate.projet} / {candidate.ligne || '-'} / {candidate.version || '-'}
                  </option>
                ))}
              </select>
            </label>
          )}

          {preparation && (
            <>
              {resume && (
                <div className="douchage-pda-resume" role="status">
                  Lot incomplet #{resume.id} : {resume.avancement} / {resume.quantite}
                  <button type="button" onClick={() => { setResume(null); setQuantity(''); resetContainer() }}>
                    Nouveau carton
                  </button>
                </div>
              )}
              <label htmlFor="pda-quantity">2. QUANTITÉ</label>
              <input ref={quantityInput} id="pda-quantity" className="douchage-pda-large-input"
                value={quantityValue} disabled={busy} readOnly={Boolean(resume)}
                placeholder="Q22"
                onChange={event => onQuantityChange(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    if (validQuantity) containerInput.current?.focus()
                  }
                }} />

              <label htmlFor="pda-container">3. CONTENANT S/M</label>
              <input ref={containerInput} id="pda-container" className="douchage-pda-large-input"
                value={container} disabled={busy || !validQuantity} readOnly={Boolean(containerLookup)}
                placeholder="S..."
                onChange={event => onContainerChange(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    resolveContainer()
                  }
                }} />

              {containerLookup && (
                <div className="douchage-pda-ready" role="status">
                  S/M validé : {containerLookup.numeroContenant}
                </div>
              )}
            </>
          )}

          {(lookupError || error) && (
            <div className="douchage-pda-setup-error" role="alert">{lookupError || error}</div>
          )}
        </main>

        <footer>
          <button type="button" disabled={busy} onClick={onClose}>Fermer</button>
          <button ref={confirmButton} type="submit"
            disabled={busy || !preparation || !type || !validQuantity || !containerLookup}>
            Commencer
          </button>
        </footer>
      </form>
    </div>,
    document.body
  )
}
