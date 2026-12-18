export default function InventoryPdaAlert({ alert, onAcknowledge }) {
  if (!alert) return null
  return (
    <div className={`inventory-pda-alert inventory-alert-${typeof alert === 'object' ? alert.kind || 'info' : 'info'}`} role="alert">
      {typeof alert === 'object' && ['duplicate', 'melange', 'nok', 'error'].includes(alert.kind) &&
        <strong>{alert.kind === 'duplicate' ? 'Doublon refusé' : alert.kind === 'melange' ? 'Mélange refusé' : 'Scan refusé'}</strong>}
      <span>{typeof alert === 'string' ? alert : (alert.message || '')}</span>
      {onAcknowledge && <button type="button" onClick={onAcknowledge}>OK</button>}
    </div>
  )
}
