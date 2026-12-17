import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './StatusScrapDialog.css'

export default function StatusScrapDialog({ barcode, onCancel, onConfirm }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const input = useRef(null)

  useEffect(() => { input.current?.focus() }, [])

  async function submit(event) {
    event.preventDefault()
    if (!reason.trim() || saving) return
    setSaving(true)
    setError('')
    try { await onConfirm(reason.trim()) }
    catch (failure) { setError(failure.response?.data?.error || failure.message || 'Mise au rebut impossible.') }
    finally { setSaving(false) }
  }

  return createPortal(<div className="status-scrap-overlay" onMouseDown={event => {
    if (event.target === event.currentTarget && !saving) onCancel()
  }}>
    <form className="status-scrap-dialog" role="dialog" aria-modal="true" aria-labelledby="status-scrap-title"
      onSubmit={submit} onKeyDown={event => { if (event.key === 'Escape' && !saving) { event.preventDefault(); onCancel() } }}>
      <header>
        <span className="status-scrap-icon" aria-hidden="true">!</span>
        <div><span className="status-scrap-eyebrow">CHANGEMENT DE STATUT</span><h3 id="status-scrap-title">Mise au rebut</h3></div>
        <button type="button" aria-label="Fermer" disabled={saving} onClick={onCancel}>×</button>
      </header>
      <div className="status-scrap-body">
        <p>Cette pièce sera marquée <strong>Scrap</strong>. Le motif et l’acteur seront conservés dans son historique.</p>
        <div className="status-scrap-barcode"><span>Code-barres</span><strong>{barcode}</strong></div>
        <label htmlFor="status-scrap-reason">Motif de mise au rebut <span aria-hidden="true">*</span></label>
        <textarea id="status-scrap-reason" ref={input} value={reason} maxLength={2000} rows={4} required disabled={saving}
          placeholder="Décrivez le défaut ou la raison de la mise au rebut…"
          onChange={event => { setReason(event.target.value); setError('') }} />
        <small>{reason.length} / 2000 caractères</small>
        {error && <p className="status-scrap-error" role="alert">{error}</p>}
      </div>
      <footer><button type="button" disabled={saving} onClick={onCancel}>Annuler</button>
        <button type="submit" className="status-scrap-confirm" disabled={!reason.trim() || saving}>{saving ? 'Enregistrement…' : 'Confirmer la mise au rebut'}</button></footer>
    </form>
  </div>, document.body)
}
