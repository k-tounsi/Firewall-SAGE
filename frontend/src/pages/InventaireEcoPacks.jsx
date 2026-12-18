import { notify, confirmAction, promptAction } from '../utils/sweetDialogs.js'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ecoPackInventoryApi as api } from '../api/ecopackInventory.api.js'
import { douchageApi } from '../api/douchage.api.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import Pagination from '../components/Pagination.jsx'
import DouchageGuide, { DouchageSteps } from '../components/DouchageGuide.jsx'
import InventoryPdaAlert from '../components/InventoryPdaAlert.jsx'
import * as XLSX from 'xlsx'
import './ControleDouchage.css'
import './InventaireEcoPacks.css'

const errorMessage = error => error.response?.data?.error || error.message || 'Opération impossible.'
const date = value => value ? value.replace('T', ' ').slice(0, 19) : '—'
const totalPages = total => Math.max(1, Math.ceil(total / 50))

export default function InventaireEcoPacks({ pda = false, section = 'inventory' }) {
  const { user, can, logout, isAdmin } = useAuth()
  const canWrite = can('douchage', 'write')
  const administrator = isAdmin || ['ADMIN', 'SUPERADMIN'].includes(String(user?.role || '').toUpperCase())
  const [pdaTab, setPdaTab] = useState('scan')
  const [showSetup, setShowSetup] = useState(pda)
  const [page, setPage] = useState(1)
  const [list, setList] = useState({ lots: [], total: 0 })
  const [detail, setDetail] = useState(null)
  const [quantity, setQuantity] = useState('')
  const [quantityKnown, setQuantityKnown] = useState(true)
  const [countMode, setCountMode] = useState('CONNUE')
  const [pnSetup, setPnSetup] = useState('')
  const [serialSetup, setSerialSetup] = useState('')
  const [scan, setScan] = useState('')
  const [autoScan, setAutoScan] = useState(true)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [reporting, setReporting] = useState(null)
  const [references, setReferences] = useState([])
  const [scanAlert, setScanAlert] = useState(null)
  const [lotAlert, setLotAlert] = useState(null)
  const [resetNotice, setResetNotice] = useState('')
  const [historyView, setHistoryView] = useState('lot')
  const [historyLots, setHistoryLots] = useState([])
  const [historyScans, setHistoryScans] = useState([])
  const [historyFilters, setHistoryFilters] = useState({ search: '', pn: '', status: '', date: '' })
  const inFlight = useRef(false)
  const attempted = useRef(null)
  const input = useRef(null)
  const setupPnInput = useRef(null)
  const setupQuantityInput = useRef(null)
  const setupSerialInput = useRef(null)
  const owner = detail?.lot.operator === user?.matricule
  const canScan = canWrite && owner && ['EN_COURS', 'TERMINE'].includes(detail?.lot.status)

  useEffect(() => {
    let active = true
    api.list(page).then(data => { if (active) setList(data) })
      .catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [page])

  useEffect(() => {
    if (pda || section !== 'reporting') return
    let active = true
    async function loadReporting() {
      const first = await api.list(1)
      const lots = [...(first.lots || [])]
      const total = Number(first.total || lots.length)
      for (let current = 2; lots.length < total; current++) {
        const next = await api.list(current)
        lots.push(...(next.lots || []))
        if (!next.lots?.length) break
      }
      if (!active) return
      let melange = 0
      let duplicate = 0
      let scanCount = 0
      for (const lot of lots) {
        const detail = await api.detail(lot.id, 1)
        const pieces = detail.pieces || []
        scanCount += Number(detail.total || pieces.length)
        for (const piece of pieces) {
          if (piece.indicator === 'MELANGE') melange++
          if (piece.indicator === 'DOUBLON') duplicate += Number(piece.indicatorCount || 1)
        }
        if (Number(detail.total || 0) > pieces.length) {
          const pages = Math.ceil(Number(detail.total) / 50)
          for (let piecePage = 2; piecePage <= pages; piecePage++) {
            const more = await api.detail(lot.id, piecePage)
            for (const piece of more.pieces || []) {
              if (piece.indicator === 'MELANGE') melange++
              if (piece.indicator === 'DOUBLON') duplicate += Number(piece.indicatorCount || 1)
            }
          }
        }
      }
      setReporting({
        lots: lots.length,
        complete: lots.filter(lot => lot.status === 'TERMINE').length,
        incomplete: lots.filter(lot => lot.status === 'INCOMPLET').length,
        current: lots.filter(lot => lot.status === 'EN_COURS').length,
        ok: lots.reduce((sum, lot) => sum + Number(lot.progress || 0), 0),
        quantity: lots.reduce((sum, lot) => sum + Number(lot.quantity || 0), 0),
        melange,
        duplicate,
        scans: scanCount,
      })
    }
    loadReporting().catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [pda, section])

  useEffect(() => {
    if (pda || section !== 'admin') return
    let active = true
    douchageApi.references(false)
      .then(rows => { if (active) setReferences(rows) })
      .catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [pda, section])

  useEffect(() => {
    if (pda || section !== 'history') return
    let active = true
    async function loadHistory() {
      const first = await api.list(1)
      const lots = [...(first.lots || [])]
      const total = Number(first.total || lots.length)
      for (let current = 2; lots.length < total; current++) {
        const next = await api.list(current)
        lots.push(...(next.lots || []))
        if (!next.lots?.length) break
      }
      if (!active) return
      setHistoryLots(lots)

      if (historyView === 'scan') {
        const scans = []
        for (const lot of lots) {
          const firstPieces = await api.detail(lot.id, 1)
          const pieces = [...(firstPieces.pieces || [])]
          const pieceTotal = Number(firstPieces.total || pieces.length)
          for (let piecePage = 2; pieces.length < pieceTotal; piecePage++) {
            const nextPieces = await api.detail(lot.id, piecePage)
            pieces.push(...(nextPieces.pieces || []))
            if (!nextPieces.pieces?.length) break
          }
          for (const piece of pieces) scans.push({
            lotId: lot.id,
            pn: lot.pn,
            sinterne: `SINV${lot.id}`,
            ...piece,
          })
        }
        if (active) setHistoryScans(scans)
      }
    }
    loadHistory().catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [pda, section, historyView])

  useEffect(() => {
    if (!autoScan || !canScan || busy || !scan.trim() || attempted.current === scan) return
    const timer = window.setTimeout(() => scanPiece(), 300)
    return () => window.clearTimeout(timer)
  }, [autoScan, canScan, scan, busy])

  useEffect(() => {
    if (canScan && !busy) input.current?.focus()
  }, [canScan, busy, detail?.lot.id])

  useEffect(() => {
    if (!showSetup) return
    const timer = window.setTimeout(() => {
      if (countMode === 'CONNUE') setupPnInput.current?.focus()
    }, 80)
    return () => window.clearTimeout(timer)
  }, [showSetup, countMode])

  async function run(operation) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try { await operation() }
    catch (err) { setError(errorMessage(err)) }
    finally { inFlight.current = false; setBusy(false) }
  }

  async function refreshList() { setList(await api.list(page)) }

  function exportInventoryHistory() {
    const rows = historyView === 'lot'
      ? filteredHistoryLots.map(lot => ({
          Lot: lot.id,
          P: lot.pn || '',
          S_interne: `SINV${lot.id}`,
          Quantite: lot.quantity,
          Pieces_OK: lot.progress,
          Etat: lot.status,
          Operateur: lot.operator,
          Date: lot.createdAt,
        }))
      : filteredHistoryScans.map(piece => ({
          Lot: piece.lotId,
          P: piece.pn || '',
          S_interne: piece.sinterne,
          Etiquette: piece.label,
          Resultat: piece.result,
          Indice: piece.indicator || '',
          Nombre_indice: piece.indicatorCount || 0,
          Date_piece: piece.pieceDate || '',
          Date_scan: piece.scannedAt,
          Operateur: piece.operator,
        }))
    const sheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, historyView === 'lot' ? 'Lots inventaire' : 'Scans inventaire')
    XLSX.writeFile(workbook, `historique-inventaire-${historyView}-${new Date().toISOString().slice(0,10)}.xlsx`)
  }

  async function downloadReferenceTemplate() {
    const blob = await douchageApi.referenceTemplate()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'modele_references_douchage.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function create(event) {
    event.preventDefault()
    const mode = countMode
    let amount = null
    if (mode === 'CONNUE') {
      amount = Number(String(quantity).replace(/^Q/i, ''))
      if (!Number.isInteger(amount) || amount < 1 || amount > 2147483647) {
        setError('Saisissez une quantité Q entière et positive.')
        return
      }
      if (!pnSetup.trim()) {
        setError('Scannez le code P de la référence.')
        return
      }
      if (!serialSetup.trim()) {
        setError('Scannez le code S/M du contenant.')
        return
      }
    }
    run(async () => {
      const created = await api.create({
        mode,
        quantity: mode === 'CONNUE' ? amount : null,
        pn: mode === 'CONNUE' ? pnSetup.trim() : null,
        serial: mode === 'CONNUE' ? serialSetup.trim() : null,
        poste: null,
      })
      setDetail(created)
      setQuantity('')
      setPnSetup('')
      setSerialSetup('')
      setScan('')
      setResult(null)
      setShowSetup(false)
      setPdaTab('scan')
      if (page === 1) await refreshList()
      else setPage(1)
    })
  }

  function changeMode(event) {
    event?.preventDefault()
    if (!detail?.lot?.id) return
    let amount = null
    if (countMode === 'CONNUE') {
      amount = Number(String(quantity).replace(/^Q/i, ''))
      if (!Number.isInteger(amount) || amount < 1) {
        setError('Saisissez une quantité Q entière et positive.')
        return
      }
      if (!pnSetup.trim() || !serialSetup.trim()) {
        setError('Le mode Quantité connue exige P, Q et S/M.')
        return
      }
    }
    run(async () => {
      const changed = await api.changeMode(detail.lot.id, {
        mode: countMode,
        quantity: countMode === 'CONNUE' ? amount : null,
        pn: countMode === 'CONNUE' ? pnSetup.trim() : null,
        serial: countMode === 'CONNUE' ? serialSetup.trim() : null,
        poste: null,
      })
      setDetail(changed)
      setShowSetup(false)
      setQuantity('')
      setPnSetup('')
      setSerialSetup('')
    })
  }

  async function cancelLastScan() {
    if (!detail?.lot?.id) return
    run(async () => {
      setDetail(await api.cancelLast(detail.lot.id))
      setResult(null)
      setScan('')
      attempted.current = null
      await refreshList()
    })
  }

  async function finishRafale() {
    if (!detail?.lot?.id) return
    run(async () => {
      setDetail(await api.finish(detail.lot.id))
      await refreshList()
    })
  }

  async function printInventoryLabel() {
    if (!detail?.lot?.id) return
    run(async () => {
      const resultPrint = await api.print(detail.lot.id)
      setLotAlert({
        kind: 'print',
        lotId: detail.lot.id,
        pn: detail.lot.pn,
        message: resultPrint.message || 'Étiquette inventaire envoyée à l’imprimante.',
      })
    })
  }

  function scanPiece(event) {
    event?.preventDefault()
    if (!canScan || inFlight.current || !scan.trim()) return
    const value = scan
    attempted.current = value
    run(async () => {
      try {
        const response = await api.scan(detail.lot.id, value)
        setDetail(response.detail)
        setResult(response)
        setScan('')
        attempted.current = null
        await refreshList()
        if (pda && response.detail?.lot?.status === 'TERMINE') {
          setLotAlert({
            kind: 'complete',
            lotId: response.detail.lot.id,
            pn: response.detail.lot.pn,
            message: `Lot d’inventaire #${response.detail.lot.id} terminé avec ${response.detail.lot.progress} pièce(s) OK sur ${response.detail.lot.quantity}.`,
          })
        }

        if (response.duplicate) {
          setScanAlert({
            kind: response.duplicate ? 'duplicate' : response.result === 'MELANGE' ? 'melange' : 'nok',
            message: response.message,
            lotId: response.detail?.lot?.id,
            pn: response.detail?.lot?.pn,
            scanBrut: value,
          })
        } else if (pda && response.result !== 'OK') {
          setScanAlert({
            kind: response.result === 'MELANGE' ? 'melange' : 'nok',
            message: response.message,
            lotId: response.detail?.lot?.id,
            pn: response.detail?.lot?.pn,
            scanBrut: value,
          })
        }
      } catch (err) {
        setScan('')
        attempted.current = null
        if (pda) {
          setScanAlert({
            kind: 'error',
            message: errorMessage(err),
            lotId: detail?.lot?.id,
            pn: detail?.lot?.pn,
            scanBrut: value,
          })
        } else {
          setError(errorMessage(err))
        }
      }
    })
  }

  function confirmDuplicate() {
    if (!scanAlert?.scanBrut || inFlight.current) return
    const value = scanAlert.scanBrut
    run(async () => {
      const response = await api.scan(detail.lot.id, value, true)
      setDetail(response.detail)
      setResult(response)
      setScanAlert(null)
      setScan('')
      attempted.current = null
      await refreshList()
      if (response.detail?.lot?.status === 'TERMINE') {
        setLotAlert({
          kind: 'complete',
          lotId: response.detail.lot.id,
          pn: response.detail.lot.pn,
          message: `Lot d’inventaire #${response.detail.lot.id} terminé avec ${response.detail.lot.progress} pièce(s) OK sur ${response.detail.lot.quantity}.`,
        })
      }
    })
  }

  function open(id, piecePage = 1) {
    run(async () => { setDetail(await api.detail(id, piecePage)); setScan(''); setResult(null); attempted.current = null; setPdaTab('scan'); setShowSetup(false) })
  }

  function changeStatus(resume) {
    run(async () => {
      setDetail(await (resume ? api.resume(detail.lot.id) : api.incomplete(detail.lot.id)))
      setScan('')
      setResult(null)
      if (!resume) {
        if (pda) setLotAlert({
          kind: 'incomplete',
          lotId: detail.lot.id,
          pn: detail.lot.pn,
          message: `Lot d’inventaire #${detail.lot.id} mis en incomplet. Vous pourrez le reprendre avec le même opérateur.`,
        })
      }
      await refreshList()
    })
  }

  function closeUnknownLot() {
    run(async () => {
      const closed = await api.close(detail.lot.id)
      setDetail(closed)
      setScan('')
      setResult(null)
      await refreshList()
      if (pda) setLotAlert({
        kind: 'complete',
        lotId: closed.lot.id,
        pn: closed.lot.pn,
        message: `Lot d’inventaire #${closed.lot.id} fermé. Quantité fixée à ${closed.lot.quantity} pièce(s) OK.`,
      })
    })
  }

  async function clearAllScans() {
    if (!administrator || !detail?.lot?.id) return
    if (!(await confirmAction(`Supprimer tous les scans du lot d’inventaire #${detail.lot.id} ? Le compteur sera remis à 0.`))) return
    run(async () => {
      const cleared = await api.clearScans(detail.lot.id)
      setDetail(cleared)
      setScan('')
      setResult(null)
      setLotAlert({
        kind: 'cleared',
        lotId: detail.lot.id,
        pn: null,
        message: `Tous les scans du lot d’inventaire #${detail.lot.id} ont été supprimés. Compteur remis à 0.`,
      })
      await refreshList()
    })
  }

  async function clearAllInventory() {
    if (!administrator) return
    if (!(await confirmAction('Supprimer TOUT l’historique Inventaire, tous les lots et tous les scans ? Cette action remet le reporting à zéro.'))) return
    run(async () => {
      await api.clearAll()
      setDetail(null)
      setHistoryLots([])
      setHistoryScans([])
      setReporting({ lots: 0, complete: 0, incomplete: 0, current: 0, ok: 0, quantity: 0 })
      setList({ lots: [], total: 0 })
      setResetNotice('Historique Inventaire supprimé. Reporting remis à zéro.')
    })
  }

  const filteredHistoryLots = (Array.isArray(historyLots) ? historyLots : []).filter(lot => {
    const haystack = `${lot.id} ${lot.pn || ''} SINV${lot.id} ${lot.operator || ''}`.toLowerCase()
    const searchMatch = !historyFilters.search || haystack.includes(historyFilters.search.toLowerCase())
    const pnMatch = !historyFilters.pn || (lot.pn || '').toLowerCase().includes(historyFilters.pn.toLowerCase())
    const statusMatch = !historyFilters.status || lot.status === historyFilters.status
    const dateMatch = !historyFilters.date || (lot.createdAt || '').slice(0, 10) === historyFilters.date
    return searchMatch && pnMatch && statusMatch && dateMatch
  })

  const filteredHistoryScans = (Array.isArray(historyScans) ? historyScans : []).filter(piece => {
    const haystack = `${piece.lotId} ${piece.pn || ''} ${piece.sinterne} ${piece.label || ''} ${piece.operator || ''}`.toLowerCase()
    const searchMatch = !historyFilters.search || haystack.includes(historyFilters.search.toLowerCase())
    const pnMatch = !historyFilters.pn || (piece.pn || '').toLowerCase().includes(historyFilters.pn.toLowerCase())
    const statusMatch = !historyFilters.status
      || piece.result === historyFilters.status
      || piece.indicator === historyFilters.status
    const dateMatch = !historyFilters.date || (piece.scannedAt || '').slice(0, 10) === historyFilters.date
    return searchMatch && pnMatch && statusMatch && dateMatch
  })

  if (pda) return (
    <div className="inventory-pda-shell">
      <header className="inventory-pda-header inventory-pda-header-new">
        <Link className="inventory-pda-menu" to="/pda">Menu</Link>
        <div>
          <strong>Zebra MC330L</strong>
          <span>Inventaire EcoPack</span>
        </div>
        <button type="button" className="inventory-pda-user" aria-label="Déconnexion" onClick={logout}>
          {user?.matricule || 'OUT'}
        </button>
      </header>
      <nav className="pda-app-switcher" aria-label="Choisir le mode Zebra">
        <Link to="/pda/controle-douchage">Contrôle douchage</Link>
        <Link className="active" to="/pda/inventaire-ecopacks" aria-current="page">Inventaire</Link>
      </nav>
      {error && <div className="inventory-pda-error" role="alert">{error}</div>}

      {pdaTab === 'scan' && <main className="inventory-pda-content">
        <section className="inventory-pda-lot">
          {detail ? <>
            <div className="inventory-pda-lot-top">
              <div><span>LOT</span><strong>#{detail.lot.id}</strong></div>
              <div><span>S INTERNE</span><strong>{detail.generatedS}</strong></div>
              <div><span>MODE</span><strong>{detail.lot.mode || 'CONNUE'}</strong></div>
            </div>
            <div className="inventory-pda-pn">
              <span>P DÉTECTÉ</span>
              <strong>{detail.lot.pn || 'En attente de la première pièce'}</strong>
            </div>
            <div className="inventory-pda-progress">
              <strong>{detail.lot.progress} / {detail.lot.quantityKnown ? detail.lot.quantity : '—'}</strong>
              {detail.lot.quantityKnown
                ? <progress max={detail.lot.quantity} value={detail.lot.progress} />
                : <progress max={1} value={detail.lot.progress > 0 ? 1 : 0} />}
            </div>
            {(detail.lot.duplicateCount > 0 || detail.lot.melange) && (
              <div className="inventory-indicator-warning" role="status">
                {detail.lot.duplicateCount > 0 && <strong>Doublon détecté : {detail.lot.duplicateCount}</strong>}
                {detail.lot.melange && <strong>Mélange de références : {detail.lot.melangeRefs || 'détecté'}</strong>}
              </div>
            )}
            <div className="inventory-pda-actions">
              {detail.lot.progress === 0 && detail.lot.status !== 'TERMINE' && (
                <button type="button" className="inventory-pda-secondary" disabled={busy}
                  onClick={() => {
                    setCountMode(detail.lot.mode === 'RAFALE' ? 'RAFALE' : 'CONNUE')
                    setQuantity(detail.lot.quantityKnown ? String(detail.lot.quantity) : '')
                    setPnSetup(detail.lot.pn || '')
                    setSerialSetup(detail.lot.serialCode || '')
                    setShowSetup(true)
                  }}>Changer de mode</button>
              )}
              {detail.lot.progress > 0 && detail.lot.status !== 'TERMINE' && (
                <button type="button" className="inventory-pda-secondary" disabled={busy}
                  onClick={cancelLastScan}>Annuler le dernier scan</button>
              )}
              {(detail.lot.mode === 'RAFALE' || !detail.lot.quantityKnown)
                && detail.lot.status !== 'TERMINE'
                && detail.lot.progress > 0 &&
                <button type="button" className="inventory-pda-primary" disabled={busy}
                  onClick={finishRafale}>Terminer le lot</button>}
              {!detail.lot.quantityKnown && detail.lot.status !== 'TERMINE' && detail.lot.progress > 0 &&
                <button type="button" className="inventory-pda-primary" disabled={busy}
                  onClick={closeUnknownLot}>Fermer l’Ecopack — fixer Q</button>}
              {detail.lot.status === 'EN_COURS' && (
                <button type="button" className="inventory-pda-danger" disabled={busy}
                  onClick={() => changeStatus(false)}>Mettre incomplet</button>
              )}
              {detail.lot.status === 'INCOMPLET' && (
                <button type="button" className="inventory-pda-primary" disabled={busy}
                  onClick={() => changeStatus(true)}>Reprendre le lot</button>
              )}
              {detail.lot.status === 'TERMINE' && (
                <>
                  <button type="button" className="inventory-pda-primary" disabled={busy}
                    onClick={printInventoryLabel}>Imprimer l’étiquette</button>
                  <button type="button" className="inventory-pda-secondary"
                    onClick={() => { setDetail(null); setScan(''); setResult(null); setShowSetup(true) }}>
                    Préparer le lot suivant
                  </button>
                </>
              )}
              {administrator && detail.lot.progress > 0 && detail.lot.status !== 'TERMINE' && (
                <button type="button" className="inventory-pda-danger" disabled={busy}
                  onClick={clearAllScans}>Supprimer tous les scans</button>
              )}
            </div>
          </> : <button type="button" className="inventory-pda-primary" disabled={!canWrite}
            onClick={() => setShowSetup(true)}>Préparer un lot</button>}
        </section>

        {detail && ['EN_COURS', 'TERMINE'].includes(detail.lot.status) && canScan && <section className="inventory-pda-scanner">
          <label htmlFor="inventory-piece">Scanner une pièce</label>
          <input id="inventory-piece" ref={input} value={scan} maxLength={512} readOnly={busy}
            autoComplete="off" spellCheck={false}
            onChange={event => { attempted.current = null; setScan(event.target.value) }} />
          <label className="inventory-pda-auto">
            <input type="checkbox" checked={autoScan} disabled={busy}
              onChange={event => setAutoScan(event.target.checked)} />
            Validation automatique
          </label>
          <button type="button" className="inventory-pda-secondary" disabled={busy || !scan.trim()}
            onClick={scanPiece}>Valider</button>
        </section>}
        {result && <div role="status" className={`inventory-pda-result ${result.duplicate ? 'duplicate' : result.result.toLowerCase()}`}>
          <strong>{result.duplicate ? 'DOUBLON' : result.result}</strong>
          <span>{result.message}</span>
        </div>}
      </main>}

      {pdaTab === 'history' && <main className="inventory-pda-history">
        <h2>Historique inventaire ({list.total})</h2>
        <div className="table-wrapper"><table className="data-table">
          <thead><tr><th>Lot</th><th>P</th><th>S interne</th><th>Progression</th><th>État</th><th></th></tr></thead>
          <tbody>{list.lots.map(lot => <tr key={lot.id}>
            <td>#{lot.id}</td><td>{lot.pn || 'En attente'}</td><td>SINV{lot.id}</td>
            <td>{lot.progress} / {lot.quantity}</td><td>{lot.status}</td>
            <td><button type="button" className="inventory-pda-secondary" onClick={() => open(lot.id)}>Ouvrir</button></td>
          </tr>)}
          {!list.lots.length && <tr><td colSpan={6}>Aucun lot d’inventaire.</td></tr>}</tbody>
        </table></div>
        <Pagination page={page} totalPages={totalPages(list.total)} total={list.total} limit={50}
          onPage={newPage => { if (!inFlight.current) setPage(newPage) }} />
      </main>}

      {showSetup && <div className="inventory-pda-overlay">
        <form className="inventory-pda-setup" role="dialog" aria-modal="true"
          aria-labelledby="inventory-pda-title" onSubmit={detail ? changeMode : create}>
          <header>
            <span>ÉTAPE 1 / 3</span>
            <h2 id="inventory-pda-title">Préparer un lot d’inventaire</h2>
          </header>
          <main>
            <div className="inventory-pda-mode-choice" role="radiogroup" aria-label="Mode de comptage">
              <button type="button" className={countMode === 'CONNUE' ? 'active' : ''}
                aria-pressed={countMode === 'CONNUE'} onClick={() => setCountMode('CONNUE')}>
                <strong>Quantité connue</strong>
                <span>P → Q → S/M</span>
              </button>
              <button type="button" className={countMode === 'RAFALE' ? 'active' : ''}
                aria-pressed={countMode === 'RAFALE'} onClick={() => setCountMode('RAFALE')}>
                <strong>Scan en rafale</strong>
                <span>Q automatique</span>
              </button>
            </div>
            {countMode === 'CONNUE' && <>
              <label htmlFor="inventory-pda-p"><span>1</span> Référence P</label>
              <input ref={setupPnInput} id="inventory-pda-p" className="inventory-pda-large-input" value={pnSetup}
                autoComplete="off" placeholder="P112584523R02"
                disabled={busy} onChange={event => {
                  const value = event.target.value.toUpperCase()
                  setPnSetup(value)
                  if (/^(?:P[A-Z0-9]{12,127}|[A-Z0-9]{12,127})$/i.test(value)) {
                    window.setTimeout(() => setupQuantityInput.current?.focus(), 300)
                  }
                }} />
              <label htmlFor="inventory-pda-q"><span>2</span> Quantité attendue Q</label>
              <input ref={setupQuantityInput} id="inventory-pda-q" type="text" inputMode="numeric"
                className="inventory-pda-large-input" value={quantity} disabled={busy}
                placeholder="Q60"
                onChange={event => {
                  const value = event.target.value.toUpperCase()
                  setQuantity(value)
                  const digits = value.replace(/^Q/i, '')
                  if (/^[0-9]+$/.test(digits) && Number(digits) > 0) {
                    window.setTimeout(() => setupSerialInput.current?.focus(), 300)
                  }
                }} />
              <label htmlFor="inventory-pda-s"><span>3</span> Série / contenant S/M</label>
              <input ref={setupSerialInput} id="inventory-pda-s" className="inventory-pda-large-input" value={serialSetup}
                autoComplete="off" placeholder="S260154365"
                disabled={busy} onChange={event => setSerialSetup(event.target.value.toUpperCase())} />
            </>}
            {countMode === 'RAFALE' && (
              <div className="inventory-pda-ready-notice">
                <strong>Scan en rafale prêt</strong>
                <span>P sera détecté au premier scan.</span>
                <span>S sera généré automatiquement.</span>
                <span>Q sera fixé sur « Terminer le lot ».</span>
              </div>
            )}
          </main>
          <footer>
            <button type="button" className="inventory-pda-secondary" onClick={() => setShowSetup(false)}>Annuler</button>
            <button type="submit" className="inventory-pda-primary"
              disabled={busy || (countMode === 'CONNUE' && (!quantity || !pnSetup.trim() || !serialSetup.trim()))}>
              {detail ? 'Changer de mode' : 'Préparer le lot'}
            </button>
          </footer>
        </form>
      </div>}
      {scanAlert && <InventoryPdaAlert alert={scanAlert} onAcknowledge={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} onContinue={confirmDuplicate} onCancel={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} />}
      {lotAlert && <InventoryPdaAlert alert={lotAlert} onAcknowledge={() => setLotAlert(null)} />}
    </div>
  )

  if (!pda && section === 'history') return (
    <div className="inventory-desktop">
      <div className="inventory-desktop-content">
        <div className="inventory-history-heading">
          <div><h2>Historique des lots d’inventaire</h2><p>Scans EcoPack indépendants de l’historique du douchage.</p></div>
          <div className="inventory-history-detail-actions">
            {administrator && <button type="button" className="btn btn-danger" disabled={busy}
              onClick={clearAllInventory}>Supprimer tout l’historique</button>}
            <button type="button" className="btn btn-primary" onClick={exportInventoryHistory}>Exporter Excel</button>
          </div>
        </div>
        <div className="inventory-history-view" role="group" aria-label="Vue historique inventaire">
          <button type="button" className={historyView === 'lot' ? 'active' : ''} aria-pressed={historyView === 'lot'}
            onClick={() => setHistoryView('lot')}>Par lot / P / S</button>
          <button type="button" className={historyView === 'scan' ? 'active' : ''} aria-pressed={historyView === 'scan'}
            onClick={() => setHistoryView('scan')}>Pièces / scans</button>
        </div>
        <form className="inventory-history-filters" onSubmit={event => event.preventDefault()}>
          <label>Recherche
            <input className="form-input" value={historyFilters.search} placeholder="Lot, P, S, opérateur ou étiquette"
              onChange={event => setHistoryFilters(previous => ({ ...previous, search: event.target.value }))} />
          </label>
          <label>P
            <input className="form-input" value={historyFilters.pn} placeholder="P..."
              onChange={event => setHistoryFilters(previous => ({ ...previous, pn: event.target.value }))} />
          </label>
          <label>État / résultat
            <select className="form-select" value={historyFilters.status}
              onChange={event => setHistoryFilters(previous => ({ ...previous, status: event.target.value }))}>
              <option value="">Tous</option>
              {historyView === 'lot'
                ? ['EN_COURS','INCOMPLET','TERMINE'].map(status => <option key={status} value={status}>{status}</option>)
                : ['OK','NOK','MELANGE','DOUBLON'].map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label>Date
            <input type="date" className="form-input" value={historyFilters.date}
              onChange={event => setHistoryFilters(previous => ({ ...previous, date: event.target.value }))} />
          </label>
          <button type="button" className="btn btn-outline" onClick={() => setHistoryFilters({ search: '', pn: '', status: '', date: '' })}>Réinitialiser</button>
        </form>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {resetNotice && <div className="douchage-notice" role="status">{resetNotice}</div>}
        <div className="inventory-history-kpis">
          <article><span>Lots</span><strong>{filteredHistoryLots.length}</strong></article>
          <article className="complete"><span>Terminés</span><strong>{filteredHistoryLots.filter(lot => lot.status === 'TERMINE').length}</strong></article>
          <article className="incomplete"><span>Incomplets</span><strong>{filteredHistoryLots.filter(lot => lot.status === 'INCOMPLET').length}</strong></article>
          <article className="ok"><span>Pièces OK</span><strong>{filteredHistoryLots.reduce((sum, lot) => sum + Number(lot.progress || 0), 0)}</strong></article>
        </div>
        <section className="card douchage-panel inventory-list-panel">
          {historyView === 'lot' ? <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>Lot</th><th>P</th><th>S interne</th><th>Quantité / OK</th><th>État</th><th>Opérateur</th><th>Date préparation</th><th>Actions</th></tr></thead>
            <tbody>{filteredHistoryLots.map(lot => <tr key={lot.id}>
              <td>#{lot.id}</td><td>{lot.pn || 'En attente'}</td><td>SINV{lot.id}</td>
              <td>{lot.progress} / {lot.quantity}</td><td>{lot.status}</td><td>{lot.operator}</td><td>{date(lot.createdAt)}</td>
              <td><button type="button" className="btn btn-outline" onClick={() => open(lot.id)}>Ouvrir</button></td>
            </tr>)}
            {!filteredHistoryLots.length && <tr><td colSpan={8}>Aucun lot d’inventaire pour ces filtres.</td></tr>}</tbody>
          </table></div> : <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>Lot</th><th>P</th><th>S interne</th><th>Étiquette</th><th>Résultat</th><th>Indice</th><th>Nombre</th><th>Date pièce</th><th>Scan</th><th>Opérateur</th></tr></thead>
            <tbody>{filteredHistoryScans.map((piece, index) => <tr key={`${piece.lotId}-${piece.id || index}`}>
              <td>#{piece.lotId}</td><td>{piece.pn || 'En attente'}</td><td>{piece.sinterne}</td>
              <td><code>{piece.label}</code></td><td>{piece.result}</td>
              <td><strong className={piece.indicator === 'DOUBLON' ? 'douchage-guide-duplicate' : piece.indicator === 'MELANGE' ? 'douchage-count-melange' : ''}>
                {piece.indicator || '—'}
              </strong></td>
              <td><strong>{piece.indicatorCount || 0}</strong></td>
              <td>{piece.pieceDate || 'Absente / invalide'}</td><td>{date(piece.scannedAt)}</td><td>{piece.operator}</td>
            </tr>)}
            {!filteredHistoryScans.length && <tr><td colSpan={10}>Aucun scan d’inventaire pour ces filtres.</td></tr>}</tbody>
          </table></div>}
        </section>
        {detail && <section className="card douchage-panel inventory-list-panel">
          <div className="inventory-subsection-heading">
            <div><h3>Pièces du lot #{detail.lot.id}</h3><p>P : {detail.lot.pn || 'en attente'} · S : {detail.generatedS}</p></div>
            <div className="inventory-history-detail-actions">
              {administrator && detail.total > 0 && <button type="button" className="btn btn-danger" disabled={busy}
                onClick={clearAllScans}>Supprimer tous les scans</button>}
              <button type="button" className="btn btn-outline" onClick={() => setDetail(null)}>Fermer</button>
            </div>
          </div>
          <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>Étiquette</th><th>Résultat</th><th>Indice</th><th>Nombre</th><th>Date pièce</th><th>Scan</th><th>Opérateur</th></tr></thead>
            <tbody>{detail.pieces.map(piece => <tr key={piece.id}>
              <td><code>{piece.label}</code></td><td>{piece.result}</td>
              <td><strong className={piece.indicator === 'DOUBLON' ? 'douchage-guide-duplicate' : piece.indicator === 'MELANGE' ? 'douchage-count-melange' : ''}>
                {piece.indicator || '—'}
              </strong></td>
              <td><strong>{piece.indicatorCount || 0}</strong></td>
              <td>{piece.pieceDate || 'Absente / invalide'}</td><td>{date(piece.scannedAt)}</td><td>{piece.operator}</td>
            </tr>)}
            {!detail.pieces.length && <tr><td colSpan={7}>Aucune pièce enregistrée.</td></tr>}</tbody>
          </table></div>
        </section>}
      </div>
    </div>
  )

  if (!pda && section === 'reporting') return (
    <div className="inventory-desktop">
      <div className="inventory-desktop-content">
        <div className="inventory-subsection-heading">
          <div><h2>Reporting inventaire EcoPack</h2><p>Statistiques limitées aux lots d’inventaire.</p></div>
          {administrator && <button type="button" className="btn btn-danger" disabled={busy}
            onClick={clearAllInventory}>Réinitialiser tout l’inventaire</button>}
        </div>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {resetNotice && <div className="douchage-notice" role="status">{resetNotice}</div>}
        {reporting ? <div className="inventory-reporting-kpis">
          <article><span>Lots</span><strong>{reporting.lots}</strong></article>
          <article className="complete"><span>Terminés</span><strong>{reporting.complete}</strong></article>
          <article className="incomplete"><span>Incomplets</span><strong>{reporting.incomplete}</strong></article>
          <article className="current"><span>En cours</span><strong>{reporting.current}</strong></article>
          <article><span>Pièces OK</span><strong>{reporting.ok}</strong></article>
          <article><span>Quantité attendue</span><strong>{reporting.quantity}</strong></article>
          <article className="incomplete"><span>Mélanges</span><strong>{reporting.melange || 0}</strong></article>
          <article className="current"><span>Doublons</span><strong>{reporting.duplicate || 0}</strong></article>
        </div> : <p role="status">Chargement du reporting inventaire…</p>}
      </div>
    </div>
  )

  if (!pda && section === 'admin') return (
    <div className="inventory-desktop">
      <div className="inventory-desktop-content">
        <div className="inventory-subsection-heading">
          <div><h2>Références / Import — Inventaire</h2><p>Références P utilisées pour reconnaître les pièces. L’import reste partagé avec le douchage.</p></div>
          <button type="button" className="btn btn-outline" onClick={downloadReferenceTemplate}>Télécharger le modèle Excel</button>
          <a className="btn btn-primary" href="/controle-douchage?tab=admin">Ouvrir l’import des références</a>
        </div>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        <section className="card douchage-panel inventory-list-panel">
          <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>PN GALIA</th><th>Champ de travail</th><th>Description</th><th>Projet</th><th>Quantité</th><th>État</th></tr></thead>
            <tbody>{references.map(ref => <tr key={ref.id}>
              <td>{ref.pnGalia}</td><td><code>{ref.champTravail}</code></td><td>{ref.description || '—'}</td><td>{ref.projet || '—'}</td><td>{ref.quantite}</td>
              <td>{ref.active ? 'Active' : 'Archivée'}</td>
            </tr>)}
            {!references.length && <tr><td colSpan={6}>Aucune référence disponible.</td></tr>}</tbody>
          </table></div>
        </section>
      </div>
    </div>
  )

  return (
    <div className={pda ? 'inventory-pda-shell' : 'inventory-desktop'}>
      {pda && <header className="inventory-pda-header">
        <Link className="btn btn-outline" to="/pda">Menu Zebra</Link>
        <strong>Inventaire EcoPack · Zebra</strong>
      </header>}
      <div className={pda ? 'content inventory-pda-content' : 'inventory-desktop-content'}>
        {!pda && <header className="inventory-page-heading">
          <div>
            <span className="inventory-eyebrow">CONTRÔLE DE DOUCHAGE / INVENTAIRE</span>
            <h2>Inventaire des EcoPacks</h2>
            <p>Préparez un lot, scannez ses pièces, puis clôturez le comptage.</p>
          </div>
          <div className="inventory-page-actions">
            <button type="button" className="btn btn-outline" onClick={() => setShowGuide(true)}>Guide illustré</button>
            <Link className="btn btn-outline" to="/controle-douchage?view=inventory&tab=history">Historique inventaire</Link>
            <Link className="btn btn-outline" to="/controle-douchage?view=inventory&tab=reporting">Reporting inventaire</Link>
            <Link className="btn btn-primary" to="/pda" target="_blank" rel="noopener noreferrer">Menu PDA Zebra</Link>
          </div>
        </header>}
        <DouchageSteps
          variant="inventory"
          countMode={detail?.lot.mode || countMode}
          activeStep={!detail ? 1 : detail.lot.progress >= detail.lot.quantity ? 3 : 2}
          autoScan={autoScan} />
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {!canWrite && <p className="douchage-notice">Accès en lecture seule.</p>}
        <div className="douchage-grid inventory-grid">
          <section className="card douchage-panel inventory-panel">
            <p className="inventory-next-action" role="status">
              {!detail
                ? countMode === 'CONNUE' ? 'Étape 1 · Renseignez P, Q et S/M' : 'Étape 1 · Créez un lot pour commencer le scan'
                : detail.lot.progress >= detail.lot.quantity
                  ? '→ Lot terminé : préparez le lot suivant'
                  : '→ Scannez maintenant les pièces une par une'}
            </p>
            <h3>{detail ? `Lot d’inventaire #${detail.lot.id}` : 'Préparer le lot'}</h3>
            <p className="douchage-operator">Opérateur connecté <strong>{user?.fullName || user?.matricule}</strong> <span>· {user?.matricule}</span></p>
            {!detail && canWrite && <form onSubmit={create}>
              <p className="inventory-section-label">1. Choisir le mode de comptage</p>
              <div className="inventory-mode-choice" role="group" aria-label="Mode de comptage">
                <button type="button" className={countMode === 'CONNUE' ? 'active' : ''}
                  aria-pressed={countMode === 'CONNUE'} onClick={() => setCountMode('CONNUE')}>
                  <strong>Quantité connue</strong><span>Comparer les scans à une quantité attendue</span>
                </button>
                <button type="button" className={countMode === 'RAFALE' ? 'active' : ''}
                  aria-pressed={countMode === 'RAFALE'} onClick={() => setCountMode('RAFALE')}>
                  <strong>Scan en rafale</strong><span>Calculer Q à la clôture du lot</span>
                </button>
              </div>
              {countMode === 'CONNUE' && <div className="inventory-fields">
                <p className="inventory-section-label">2. Renseigner l’étiquette du lot</p>
                <div className="inventory-field">
                <label htmlFor="inventory-p">Référence P</label>
                <input id="inventory-p" className="form-input" value={pnSetup} maxLength={128}
                  autoComplete="off" placeholder="P112584523R02"
                  onChange={event => setPnSetup(event.target.value)} />
                <small>Code produit figurant sur l’étiquette.</small>
                </div>
                <div className="inventory-field">
                <label htmlFor="inventory-q">Quantité attendue Q</label>
                <input id="inventory-q" type="number" min="1" max="2147483647" step="1" required
                  className="form-input" value={quantity} disabled={busy} onChange={event => setQuantity(event.target.value)} />
                <small>Nombre de pièces attendu dans ce lot.</small>
                </div>
                <div className="inventory-field">
                <label htmlFor="inventory-s">Série / contenant S/M</label>
                <input id="inventory-s" className="form-input" value={serialSetup} maxLength={128}
                  autoComplete="off" placeholder="S260154365"
                  onChange={event => setSerialSetup(event.target.value)} />
                <small>Identifiant du contenant à inventorier.</small>
                </div>
              </div>}
              {countMode === 'RAFALE' && <p className="inventory-mode-help">Scannez les pièces une à une. La quantité Q sera calculée à la clôture du lot.</p>}
              <button type="submit" className="btn btn-primary inventory-create-button"
                disabled={busy || (countMode === 'CONNUE' && (!quantity || !pnSetup.trim() || !serialSetup.trim()))}>
                Créer un lot d’inventaire
              </button>
            </form>}
            {detail && <>
              <p>P : <strong>{detail.lot.pn || 'en attente de la première pièce reconnue'}</strong></p>
              <p>S interne : <strong>{detail.generatedS}</strong></p>
              <p>Quantité : <strong>{detail.lot.quantityKnown ? detail.lot.quantity : 'Inconnue — sera fixée à la fermeture'}</strong></p>
              <p>Mode : <strong>{detail.lot.mode || 'CONNUE'}</strong></p>
              <p>État : <strong>{detail.lot.status}</strong></p>
              {(detail.lot.duplicateCount > 0 || detail.lot.melange) && <div className="inventory-indicator-warning" role="status">
                {detail.lot.duplicateCount > 0 && <strong>Doublon détecté : {detail.lot.duplicateCount}</strong>}
                {detail.lot.melange && <strong>Mélange de références : {detail.lot.melangeRefs || 'détecté'}</strong>}
              </div>}
              {detail.lot.progress === 0 && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => {
                  setCountMode(detail.lot.mode === 'RAFALE' ? 'RAFALE' : 'CONNUE')
                  setQuantity(detail.lot.quantityKnown ? String(detail.lot.quantity) : '')
                  setPnSetup(detail.lot.pn || '')
                  setSerialSetup(detail.lot.serialCode || '')
                  setPosteSetup(detail.lot.poste || 'ZEBRA-MC330L')
                  setShowSetup(true)
                }}>Changer de mode</button>}
              {detail.lot.progress > 0 && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={cancelLastScan}>Annuler le dernier scan</button>}
              {(detail.lot.mode === 'RAFALE' || !detail.lot.quantityKnown)
                && detail.lot.status !== 'TERMINE' && detail.lot.progress > 0 &&
                <button type="button" className="btn btn-primary" disabled={busy}
                  onClick={finishRafale}>Terminer le lot</button>}
              {detail.lot.status === 'TERMINE' && <button type="button" className="btn btn-primary" disabled={busy}
                onClick={printInventoryLabel}>Imprimer l’étiquette</button>}
              {!detail.lot.quantityKnown && detail.lot.progress > 0 && <button type="button" className="btn btn-primary" disabled={busy}
                onClick={closeUnknownLot}>Fermer l’Ecopack — fixer Q</button>}
              {canWrite && owner && detail.lot.status !== 'TERMINE' && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => changeStatus(detail.lot.status === 'INCOMPLET')}>
                {detail.lot.status === 'INCOMPLET' ? 'Reprendre le lot' : 'Mettre en incomplet'}
              </button>}
              {detail.lot.status === 'TERMINE' && <button type="button" className="btn btn-primary"
                onClick={() => { setDetail(null); setScan(''); setResult(null) }}>Préparer le lot suivant</button>}
              {administrator && detail.lot.progress > 0 && <button type="button" className="btn btn-danger" disabled={busy}
                onClick={clearAllScans}>Supprimer tous les scans</button>}
            </>}
          </section>
          <section className="card douchage-panel inventory-panel">
            <h3>{detail ? 'Scanner les pièces' : 'Avant de scanner'}</h3>
            {detail ? <>
              <p>P : <strong>{detail.lot.pn || 'en attente de P'}</strong><br />
                S interne : <strong>{detail.generatedS}</strong></p>
              <div className="douchage-counter inventory-counter">{detail.lot.progress} / {detail.lot.quantityKnown ? detail.lot.quantity : '—'}</div>
              {detail.lot.quantityKnown
                ? <progress max={detail.lot.quantity} value={detail.lot.progress} aria-label="Avancement de l’inventaire" />
                : <progress max={1} value={detail.lot.progress > 0 ? 1 : 0} aria-label="Quantité inconnue" />}
              {canScan && <form onSubmit={scanPiece}>
                <label className="douchage-auto-scan">
                  <input type="checkbox" checked={autoScan} disabled={busy}
                    onChange={event => setAutoScan(event.target.checked)} />
                  Validation automatique (douchette)
                </label>
                <label htmlFor="inventory-piece">Scanner une étiquette de pièce</label>
                <input id="inventory-piece" ref={input} className="form-input" value={scan} maxLength={512} readOnly={busy}
                  autoComplete="off" spellCheck={false}
                  onChange={event => { attempted.current = null; setScan(event.target.value) }} />
                {!autoScan && <button type="submit" className="btn btn-primary" disabled={busy || !scan.trim()}>Valider la pièce</button>}
                <p>{autoScan ? 'Validation après 300 ms sans saisie. Attendez le résultat avant le scan suivant.' : 'Appuyez sur Entrée pour valider.'}</p>
              </form>}
              {result && <div role="status" className={`douchage-result ${result.duplicate ? 'duplicate' : result.result.toLowerCase()}`}>
                <strong>{result.duplicate ? 'DOUBLON' : result.result}</strong> — {result.message}
              </div>}
            </> : <div className="inventory-preflight">
              <p>Le poste de scan sera prêt dès la création du lot.</p>
              <ol className="inventory-checklist">
                <li className="done"><span aria-hidden="true">✓</span><div><strong>Mode de comptage</strong><small>{countMode === 'CONNUE' ? 'Quantité connue : comparer les pièces à Q' : 'Scan en rafale : Q calculée à la clôture'}</small></div></li>
                {countMode === 'CONNUE' && <>
                  <li className={pnSetup.trim() ? 'done' : ''}><span aria-hidden="true">{pnSetup.trim() ? '✓' : '2'}</span><div><strong>Référence P</strong><small>{pnSetup.trim() ? 'Renseignée' : 'À renseigner dans le formulaire'}</small></div></li>
                  <li className={Number.isInteger(Number(quantity)) && Number(quantity) > 0 ? 'done' : ''}><span aria-hidden="true">{Number.isInteger(Number(quantity)) && Number(quantity) > 0 ? '✓' : '3'}</span><div><strong>Quantité Q</strong><small>{Number.isInteger(Number(quantity)) && Number(quantity) > 0 ? `${quantity} pièce(s) attendue(s)` : 'À renseigner dans le formulaire'}</small></div></li>
                  <li className={serialSetup.trim() ? 'done' : ''}><span aria-hidden="true">{serialSetup.trim() ? '✓' : '4'}</span><div><strong>Contenant S/M</strong><small>{serialSetup.trim() ? 'Renseigné' : 'À renseigner dans le formulaire'}</small></div></li>
                </>}
              </ol>
              <div className="inventory-scan-preview"><span aria-hidden="true">▣</span><div><strong>Zone de scan</strong><small>Elle s’active après la création du lot. Scannez ensuite une pièce à la fois.</small></div></div>
            </div>}
          </section>
        </div>
      </div>
      {showSetup && detail && <div className="inventory-mode-overlay">
        <form className="inventory-mode-dialog" role="dialog" aria-modal="true"
          aria-label="Changer le mode de comptage" onSubmit={changeMode}>
          <h3>Changer de mode</h3>
          <p>Autorisé uniquement avant tout scan validé.</p>
          <div className="inventory-mode-choice">
            <button type="button" className={countMode === 'CONNUE' ? 'active' : ''}
              aria-pressed={countMode === 'CONNUE'} onClick={() => setCountMode('CONNUE')}>
              <strong>Quantité connue</strong><span>P → Q → S/M</span>
            </button>
            <button type="button" className={countMode === 'RAFALE' ? 'active' : ''}
              aria-pressed={countMode === 'RAFALE'} onClick={() => setCountMode('RAFALE')}>
              <strong>Scan en rafale</strong><span>Q automatique</span>
            </button>
          </div>
          {countMode === 'CONNUE' && <>
            <label htmlFor="change-mode-p">P</label>
            <input id="change-mode-p" className="form-input" value={pnSetup} onChange={event => setPnSetup(event.target.value)}
              placeholder="P112584523R02" />
            <label htmlFor="change-mode-q">Q</label>
            <input id="change-mode-q" className="form-input" type="number" min="1" value={quantity}
              onChange={event => setQuantity(event.target.value)} />
            <label htmlFor="change-mode-s">S/M</label>
            <input id="change-mode-s" className="form-input" value={serialSetup}
              onChange={event => setSerialSetup(event.target.value)} placeholder="S260154365" />
          </>}
          <footer>
            <button type="button" className="btn btn-outline" onClick={() => setShowSetup(false)}>Annuler</button>
            <button type="submit" className="btn btn-primary"
              disabled={countMode === 'CONNUE' && (!quantity || !pnSetup.trim() || !serialSetup.trim())}>
              Appliquer
            </button>
          </footer>
        </form>
      </div>}
      {showGuide && <DouchageGuide variant="inventory" onClose={() => setShowGuide(false)} />}
      {scanAlert && <InventoryPdaAlert alert={scanAlert} onAcknowledge={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} onContinue={confirmDuplicate} onCancel={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} />}
      {lotAlert && <InventoryPdaAlert alert={lotAlert} onAcknowledge={() => setLotAlert(null)} />}
    </div>
  )
}
