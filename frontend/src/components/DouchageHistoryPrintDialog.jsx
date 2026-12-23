import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { douchageApi } from '../api/douchage.api.js'
import { ecoPackInventoryApi } from '../api/ecopackInventory.api.js'
import './DouchagePrintHistory.css'

const errorText = error => error.response?.data?.error || error.message || "L'impression a échoué."

function PrintIcon({ document = false }) {
  return <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{document
      ? <><path d="M6 2h8l5 5v15H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" /><path d="M14 2v6h5M8 17l3-3 2 2 2-3 2 4H8Z" /></>
      : <><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 15h12v6H6zM18 12h.01" /></>}</svg>
}

export default function DouchageHistoryPrintDialog({ lotId, kind = 'douchage', onClose, onSent }) {
  const dialog = useRef(null)
  const [printers, setPrinters] = useState([])
  const [destination, setDestination] = useState(() => sessionStorage.getItem('douchage-print-destination') || 'local')
  const [printerIp, setPrinterIp] = useState(() => sessionStorage.getItem('douchage-print-ip') || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])

  useEffect(() => {
    let alive = true
    douchageApi.printers().then(rows => { if (alive) setPrinters(rows) })
      .catch(failure => { if (alive) setError(errorText(failure)) })
    return () => { alive = false }
  }, [])

  async function print() {
    if (busy) return
    const printer = printers.find(row => String(row.id) === destination && row.enabled
      && row.ipAddress === printerIp.trim())
    if (destination !== 'local' && !printer) { setError('Choisissez une imprimante réseau active et vérifiez son adresse IP.'); return }
    const preview = destination === 'local' ? window.open('', '_blank') : null
    if (destination === 'local' && !preview) { setError('Autorisez la fenêtre d’impression du navigateur.'); return }
    setBusy(true)
    setError('')
    try {
      if (destination === 'local') {
        const pdf = kind === 'inventory'
          ? await ecoPackInventoryApi.labelPdf(lotId)
          : await douchageApi.labelPdf(lotId)
        const url = URL.createObjectURL(pdf)
        const printLoadedPdf = () => {
          if (preview.location.href !== url) return
          preview.removeEventListener('load', printLoadedPdf)
          try { preview.focus(); preview.print() } catch { /* Le PDF reste ouvert pour impression manuelle. */ }
        }
        preview.addEventListener('load', printLoadedPdf)
        preview.location.href = url
        window.setTimeout(() => URL.revokeObjectURL(url), 120000)
      } else {
        if (kind === 'inventory') await ecoPackInventoryApi.print(lotId, printer.id)
        else await douchageApi.printLot(lotId, printer.id)
      }
      sessionStorage.setItem('douchage-print-destination', destination)
      if (printer) sessionStorage.setItem('douchage-print-ip', printer.ipAddress)
      onSent?.(destination !== 'local')
      onClose()
    } catch (failure) {
      preview?.close()
      setError(errorText(failure))
    } finally { setBusy(false) }
  }

  return createPortal(<dialog ref={dialog} className="douchage-reprint-dialog" aria-labelledby="history-print-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
      <header className="douchage-reprint-header">
        <span className="douchage-reprint-icon"><PrintIcon /></span>
        <h3 id="history-print-title">Impression directe</h3>
        <strong className="douchage-reprint-lot">Lot #{lotId}</strong>
        <button type="button" className="douchage-reprint-close" disabled={busy} onClick={onClose} aria-label="Fermer">×</button>
      </header>
      <div className="douchage-reprint-format"><PrintIcon document /><span>Étiquette A5 paysage (210 × 148 mm).</span></div>
      <div className="douchage-reprint-field"><label htmlFor="douchage-print-destination">Destination</label>
        <div className="douchage-reprint-select"><PrintIcon /><select id="douchage-print-destination" className="form-select" value={destination} disabled={busy} onChange={event => {
          setDestination(event.target.value)
          setPrinterIp(printers.find(row => String(row.id) === event.target.value)?.ipAddress || '')
        }}>
          <option value="local">Imprimante locale du PC · boîte d’impression</option>
          {printers.filter(printer => printer.enabled && printer.ipAddress).map(printer =>
            <option key={printer.id} value={printer.id}>{printer.name} · IP {printer.ipAddress}</option>)}
        </select></div>
      </div>
      {destination !== 'local' && <div className="douchage-reprint-field"><label htmlFor="douchage-print-ip">Adresse IP de l’imprimante active</label>
        <input id="douchage-print-ip" className="form-input" value={printerIp} inputMode="decimal" disabled={busy}
          onChange={event => setPrinterIp(event.target.value)} />
      </div>}
      <p className="douchage-reprint-hint">{destination === 'local'
        ? 'La boîte d’impression normale du PC s’ouvre avec le PDF A5. Choisissez l’imprimante locale configurée.'
        : 'L’adresse IP doit correspondre à l’imprimante réseau active sélectionnée. Ce choix est conservé pendant la session.'}</p>
      {error && <p className="douchage-error" role="alert">{error}</p>}
      <div className="douchage-reprint-actions">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Annuler</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={print}><PrintIcon />{busy ? 'Envoi…' : 'Imprimer'}</button>
      </div>
  </dialog>, document.body)
}
