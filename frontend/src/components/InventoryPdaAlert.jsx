export default function InventoryPdaAlert({ alert, onAcknowledge }) {
  if (!alert) return null
  return (
    <div className="inventory-pda-alert" role="alert">
      <span>{typeof alert === 'string' ? alert : (alert.message || '')}</span>
      {onAcknowledge && <button type="button" onClick={onAcknowledge}>OK</button>}
    </div>
  )
}
