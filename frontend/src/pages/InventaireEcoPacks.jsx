import { notify, notifyTimedSuccess, confirmAction, promptAction } from '../utils/sweetDialogs.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Swal from 'sweetalert2'
import { Link, useBlocker, useLocation, useNavigate } from 'react-router-dom'
import { ecoPackInventoryApi as api } from '../api/ecopackInventory.api.js'
import { douchageApi } from '../api/douchage.api.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import Pagination from '../components/Pagination.jsx'
import DouchageGuide, { DouchageSteps } from '../components/DouchageGuide.jsx'
import InventoryPdaAlert from '../components/InventoryPdaAlert.jsx'
import DouchageHistoryPrintDialog from '../components/DouchageHistoryPrintDialog.jsx'
import { writeEcoPackHistoryExcel } from '../utils/ecoPackHistoryExcel.js'
import './ControleDouchage.css'
import './InventaireEcoPacks.css'

const errorMessage = error => error.response?.data?.error || error.message || 'Opération impossible.'
const date = value => value ? value.replace('T', ' ').slice(0, 19) : '—'
const totalPages = total => Math.max(1, Math.ceil(total / 50))

function InventoryIcon({ name }) {
  const paths = {
    box: <><path d="m12 3 9 5-9 5-9-5zM3 8v9l9 5 9-5V8M12 13v9" /></>,
    scan: <><path d="M3 8V4h5M16 4h5v4M3 16v4h5M16 20h5v-4M8 8v8M11 8v8M15 8v8" /></>,
    search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></>,
    history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l4 2" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" /></>,
  }
  return <svg className="inventory-icon" viewBox="0 0 24 24" width="20" height="20" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

const statusLabel = status => ({ TERMINE: 'Terminé', EN_COURS: 'En cours', INCOMPLET: 'Incomplet', MELANGE: 'Mélange', DOUBLON: 'Doublon' }[status] || status || '—')
function StatusBadge({ status }) {
  return <span className={`inventory-status inventory-status-${String(status || '').toLowerCase()}`}>{statusLabel(status)}</span>
}

function InventoryScannedPieces({ lot, onClose, archived = false }) {
  const dialog = useRef(null)
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    const load = archived ? api.archivedDetail : api.detail
    load(lot.id, page).then(response => { if (active) setData(response) })
      .catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [archived, lot.id, page])
  return createPortal(<dialog ref={dialog} className="douchage-pieces-dialog" aria-labelledby="inventory-pieces-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header><div><span>EcoPack #{lot.id}</span><h2 id="inventory-pieces-title">{archived ? 'Scans du lot archivé' : 'Pièces déjà douchées'}</h2></div>
      <button type="button" className="lot-choice-close" onClick={onClose} aria-label="Fermer">×</button></header>
    <div className="pieces-dialog-body">
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Chargement des pièces…</p> : <>
        <p><strong>{data.total}</strong> scan(s) enregistré(s).</p>
        {!data.pieces.length ? <p>Aucune pièce enregistrée dans ce lot.</p> : <div className="pieces-list">
          {data.pieces.map(piece => <article key={piece.id}>
            <strong>{piece.label}</strong><span><StatusBadge status={piece.result} /> · {date(piece.scannedAt)} · {piece.operator}</span>
          </article>)}
        </div>}
        <Pagination page={page} totalPages={totalPages(data.total)} total={data.total} limit={50} onPage={setPage} />
      </>}
    </div>
    <footer><button type="button" className="btn btn-primary" onClick={onClose}>Fermer</button></footer>
  </dialog>, document.body)
}

function InventoryArchives() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [selectedLot, setSelectedLot] = useState(null)

  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    api.archives(page).then(response => { if (active) setData(response) })
      .catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [page])

  return <section className="card douchage-panel inventory-list-panel">
    <div className="inventory-results-heading"><h3>Lots archivés</h3></div>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Chargement des archives…</p>
      : !data.lots.length ? <p>Aucun lot archivé.</p> : <>
        <div className="table-wrapper"><table className="data-table">
          <thead><tr><th>Lot</th><th>P</th><th>S/M</th><th>État</th><th>Opérateur</th><th>Date d’archivage</th><th>Actions</th></tr></thead>
          <tbody>{data.lots.map(({ lot, archivedAt }) => <tr key={lot.id}>
            <td>#{lot.id}</td><td>{lot.pn || '—'}</td><td>{lot.serialCode || `SINV${lot.id}`}</td>
            <td><StatusBadge status={lot.status} /></td><td>{lot.operator}</td><td>{date(archivedAt)}</td>
            <td><button type="button" className="btn btn-outline" onClick={() => setSelectedLot(lot)}>Voir les scans</button> <button type="button" className="btn btn-outline" onClick={async event => { const button = event.currentTarget; if (!await confirmAction(`Restaurer le lot #${lot.id} dans l’historique ?`)) return; button.disabled = true; try { await api.restoreHistoryLot(lot.id); setSelectedLot(null); setData(await api.archives(page)); } catch (err) { setError(errorMessage(err)); } finally { button.disabled = false; } }}>Restaurer dans l’historique</button></td>
          </tr>)}</tbody>
        </table></div>
        <Pagination page={data.page} totalPages={totalPages(data.total)} total={data.total} limit={50} onPage={setPage} />
      </>}
    {selectedLot && <InventoryScannedPieces lot={selectedLot} archived onClose={() => setSelectedLot(null)} />}
  </section>
}

function InventoryNavigation({ section }) {
  return <nav className="inventory-navigation" aria-label="Inventaire EcoPacks">
    {[['inventory', 'box', 'Inventaire'], ['history', 'history', 'Historique'], ['reporting', 'scan', 'Reporting']].map(([key, icon, label]) =>
      <Link key={key} to={key === 'inventory' ? '/inventaire-ecopacks' : `/inventaire-ecopacks?tab=${key}`}
        className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined}>
        <InventoryIcon name={icon} />{label}</Link>)}
  </nav>
}

export default function InventaireEcoPacks({ pda = false, section: suppliedSection }) {
  const location = useLocation()
  const requestedSection = new URLSearchParams(location.search).get('tab')
  const section = suppliedSection || (['history', 'reporting'].includes(requestedSection) ? requestedSection : 'inventory')
  const navigate = useNavigate()
  const { user, can, logout, isAdmin, isOperateur } = useAuth()
  const canWrite = isOperateur || can('douchage', 'write')
  const administrator = isAdmin || ['ADMIN', 'SUPERADMIN'].includes(String(user?.role || '').toUpperCase())
  const superAdministrator = user?.role?.toUpperCase() === 'SUPERADMIN'
  const [pdaTab, setPdaTab] = useState('scan')
  const [showSetup, setShowSetup] = useState(pda)
  const [page, setPage] = useState(1)
  const [list, setList] = useState({ lots: [], total: 0 })
  const [detail, setDetail] = useState(null)
  const [cancelledScansLotId, setCancelledScansLotId] = useState(null)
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
  const [showPieces, setShowPieces] = useState(false)
  const [reporting, setReporting] = useState(null)
  const [references, setReferences] = useState([])
  const [scanAlert, setScanAlert] = useState(null)
  const [lotAlert, setLotAlert] = useState(null)
  const [printLotId, setPrintLotId] = useState(null)
  const [resetNotice, setResetNotice] = useState('')
  const [historyView, setHistoryView] = useState('lot')
  const [historyLots, setHistoryLots] = useState([])
  const [historyScans, setHistoryScans] = useState([])
  const [scanHistoryPage, setScanHistoryPage] = useState(1)
  const [scanHistoryTotal, setScanHistoryTotal] = useState(0)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyProjects, setHistoryProjects] = useState([])
  const [historyRevision, setHistoryRevision] = useState(0)
  const [historyFilters, setHistoryFilters] = useState({ search: '', project: '', status: '', date: '' })
  const historyProject = historyFilters.project
  const inFlight = useRef(false)
  const attempted = useRef(null)
  const input = useRef(null)
  const pieceSequence = useRef(null)
  const setupPnInput = useRef(null)
  const setupQuantityInput = useRef(null)
  const setupSerialInput = useRef(null)
  const setupTimer = useRef(null)
  const pnNormalized = useRef(false)
  const audio = useRef(null)
  const [audioWarning, setAudioWarning] = useState('')
  const pnValidation = useRef(0)
  const validatedPn = useRef('')
  const owner = detail?.lot.operator === user?.matricule
  const canScan = canWrite && owner && (pda || section === 'inventory') && detail?.lot.status === 'EN_COURS'
  const completed = detail?.lot.status === 'TERMINE'
  const sequence = pieceSequence.current
  const pieceReady = scan.trim().length >= 5 && sequence?.value === scan
    && sequence.lastAt - sequence.firstAt <= 90 * (scan.length - 1)

  useEffect(() => {
    const enable = () => {
      try {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (!Audio) return
        if (!audio.current) audio.current = new Audio()
        if (audio.current.state === 'suspended') audio.current.resume().catch(() => {})
      } catch { /* Visual feedback remains available. */ }
    }
    document.addEventListener('pointerdown', enable)
    document.addEventListener('keydown', enable)
    return () => {
      document.removeEventListener('pointerdown', enable)
      document.removeEventListener('keydown', enable)
      audio.current?.close().catch(() => {})
    }
  }, [])

  function soundScanAlert() {
    const context = audio.current
    if (!context || context.state !== 'running') {
      setAudioWarning('Signal sonore indisponible. Activez le son du navigateur.')
      return
    }
    setAudioWarning('')
    for (const offset of [0, 0.24]) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = 850
      gain.gain.setValueAtTime(0.15, context.currentTime + offset)
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + offset + 0.18)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(context.currentTime + offset)
      oscillator.stop(context.currentTime + offset + 0.2)
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
    }
  }
  const canPrepareAnother = detail && (completed || detail.lot.status === 'INCOMPLET'
    || (detail.lot.progress === 0 && cancelledScansLotId === detail.lot.id))
  const hasUnfinishedInventory = detail?.lot.status === 'EN_COURS'
    && detail.lot.operator === user?.matricule
    && (detail.lot.progress > 0 || cancelledScansLotId !== detail.lot.id)
  const preventLeave = hasUnfinishedInventory || (busy && (pda || section === 'inventory'))
  const leaveMessage = 'Terminez le comptage, mettez le lot en incomplet ou annulez les scans avant de quitter l’inventaire.'
  const blocker = useBlocker(({ currentLocation, nextLocation }) => preventLeave &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    blocker.reset()
    notify(leaveMessage)
  }, [blocker.state])

  useEffect(() => {
    if (!preventLeave) return
    const beforeUnload = event => {
      if (!localStorage.getItem('fw_token')) return
      event.preventDefault()
      event.returnValue = ''
    }
    const beforeLogout = event => { event.preventDefault(); notify(leaveMessage) }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('app:before-logout', beforeLogout)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('app:before-logout', beforeLogout)
    }
  }, [preventLeave])

  function recheck(lot) {
    if (!pda && section !== 'inventory') {
      navigate('/inventaire-ecopacks', { state: { recheck: lot } })
      return
    }
    setCountMode('CONNUE')
    setPnSetup((lot.pn || '').replace(/^P/i, ''))
    pnNormalized.current = true
    setQuantity(String(lot.quantity || ''))
    setSerialSetup(lot.serialCode ? `S${lot.serialCode}` : '')
    setDetail(null)
    setResult(null)
    setScan('')
    setError('')
    setShowSetup(pda)
    setPdaTab('scan')
  }

  useEffect(() => {
    if (!pda && section === 'inventory' && location.state?.recheck) {
      recheck(location.state.recheck)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.state, section, pda])

  useEffect(() => {
    if (pda || section !== 'inventory' || !location.state?.openLotId) return
    const lotId = location.state.openLotId
    navigate(location.pathname, { replace: true, state: null })
    open(lotId)
  }, [location.state, section, pda])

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
        quantity: lots.reduce((sum, lot) => sum + (lot.quantityKnown ? Number(lot.quantity || 0) : 0), 0),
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
    api.historyProjects()
      .then(projects => {
        if (!active) return
        setHistoryProjects(projects)
        setHistoryFilters(previous => previous.project && !projects.includes(previous.project)
          ? { ...previous, project: '' }
          : previous)
      })
      .catch(err => { if (active) setError(errorMessage(err)) })
    return () => { active = false }
  }, [pda, section, historyRevision])

  useEffect(() => {
    if (pda || section !== 'history' || historyView !== 'lot') return
    let active = true
    setHistoryLoading(true)
    async function loadHistory() {
      const first = await api.list(1, historyProject)
      const lots = [...(first.lots || [])]
      const total = Number(first.total || lots.length)
      for (let current = 2; active && lots.length < total; current++) {
        const next = await api.list(current, historyProject)
        lots.push(...(next.lots || []))
        if (!next.lots?.length) break
      }
      if (!active) return
      setHistoryLots(lots)

    }
    loadHistory().catch(err => { if (active) setError(errorMessage(err)) })
      .finally(() => { if (active) setHistoryLoading(false) })
    return () => { active = false }
  }, [pda, section, historyView, historyProject, historyRevision])

  useEffect(() => {
    if (pda || section !== 'history' || historyView !== 'scan') return
    let active = true
    setHistoryLoading(true)
    const timer = window.setTimeout(() => {
      api.scanHistory({ ...historyFilters, page: scanHistoryPage }).then(data => {
        if (active) { setHistoryScans(data.rows || []); setScanHistoryTotal(data.total || 0) }
      }).catch(err => { if (active) setError(errorMessage(err)) })
        .finally(() => { if (active) setHistoryLoading(false) })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [pda, section, historyView, historyFilters, scanHistoryPage, historyRevision])

  useEffect(() => { setScanHistoryPage(1) }, [historyFilters])

  useEffect(() => {
    if (!canScan || busy || !scan || attempted.current === scan) return
    const timer = window.setTimeout(() => {
      if (!pieceReady) setScan('')
      else if (autoScan) scanPiece()
    }, 300)
    return () => window.clearTimeout(timer)
  }, [autoScan, canScan, scan, busy, pieceReady])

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

  useEffect(() => () => window.clearTimeout(setupTimer.current), [])

  function normalizeSetupPn(value) {
    if (!pnNormalized.current) {
      value = value.trim().replace(/^P/i, '')
      pnNormalized.current = true
      setPnSetup(value)
    }
    return value
  }

  function changeSetupPn(event) {
    const value = event.target.value.toUpperCase()
    pnNormalized.current = false
    validatedPn.current = ''
    pnValidation.current++
    setPnSetup(value)
    window.clearTimeout(setupTimer.current)
    if (value.trim()) {
      setupTimer.current = window.setTimeout(() => {
        if (document.activeElement !== setupPnInput.current) return
        validateSetupPn(value)
      }, 350)
    }
  }

  function blurSetupPn() {
    window.clearTimeout(setupTimer.current)
  }

  async function validateSetupPn(value = pnSetup) {
    const request = ++pnValidation.current
    try {
      const pn = await api.resolvePn(pnNormalized.current ? `P${value}` : value)
      if (request !== pnValidation.current) return false
      const reference = pn.replace(/^P/i, '')
      setPnSetup(reference)
      pnNormalized.current = true
      validatedPn.current = `P${reference}`
      setupQuantityInput.current?.focus()
      return true
    } catch (err) {
      if (request !== pnValidation.current) return false
      setPnSetup('')
      pnNormalized.current = false
      validatedPn.current = ''
      await notify(errorMessage(err))
      setupPnInput.current?.focus()
      return false
    }
  }

  async function validateSetupQuantity(value = quantity) {
    const digits = value.trim().replace(/^Q/i, '')
    if (!/^[0-9]+$/.test(digits) || Number(digits) < 1 || Number(digits) > 2147483647) {
      setQuantity('')
      await notify('Quantité invalide. Saisissez un entier positif, avec ou sans Q.')
      setupQuantityInput.current?.focus()
      return false
    }
    setupSerialInput.current?.focus()
    return true
  }

  function changeSetupQuantity(event) {
    const value = event.target.value.toUpperCase()
    setQuantity(value)
    window.clearTimeout(setupTimer.current)
    const digits = value.replace(/^Q/i, '')
    if (value.trim()) {
      setupTimer.current = window.setTimeout(() => {
        if (document.activeElement === setupQuantityInput.current) validateSetupQuantity(value)
      }, 500)
    }
  }

  function advanceSetup(event, next) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    window.clearTimeout(setupTimer.current)
    if (next === 'quantity') {
      validateSetupPn()
    } else validateSetupQuantity()
  }

  function setupPnForApi() {
    const reference = pnNormalized.current ? pnSetup.trim() : pnSetup.trim().replace(/^P/i, '')
    return reference ? `P${reference}` : ''
  }

  async function run(operation) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setResetNotice('')
    try { await operation() }
    catch (err) { setError(errorMessage(err)); if (section === 'inventory') await notify(errorMessage(err)) }
    finally { inFlight.current = false; setBusy(false) }
  }

  async function refreshList() { setList(await api.list(page)) }

  function exportInventoryHistory() {
    run(async () => {
      let entries = filteredHistoryLots
      if (historyView === 'scan') {
        entries = []
        for (let current = 1; ; current++) {
          const data = await api.scanHistory({ ...historyFilters, page: current })
          entries.push(...(data.rows || []))
          if (!data.rows?.length || entries.length >= data.total) break
        }
      }
      const partProjects = entries.length ? await api.historyPartProjects(historyView === 'scan') : []
      writeEcoPackHistoryExcel(historyView, entries, partProjects)
    })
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
        notify('Quantité invalide. Saisissez une quantité Q entière et positive.')
        return
      }
      if (!pnSetup.trim()) {
        notify('PN manquant. Scannez la référence du lot.')
        return
      }
      if (!serialSetup.trim()) {
        notify('S/M manquant. Scannez le numéro du contenant.')
        return
      }
    }
    run(async () => {
      const created = await api.create({
        mode,
        quantity: mode === 'CONNUE' ? amount : null,
        pn: mode === 'CONNUE' ? setupPnForApi() : null,
        serial: mode === 'CONNUE' ? serialSetup.trim() : null,
        poste: null,
      })
      setDetail(created)
      setCancelledScansLotId(null)
      setQuantity('')
      setPnSetup('')
      pnNormalized.current = false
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
        pn: countMode === 'CONNUE' ? setupPnForApi() : null,
        serial: countMode === 'CONNUE' ? serialSetup.trim() : null,
        poste: null,
      })
      setDetail(changed)
      setShowSetup(false)
      setQuantity('')
      setPnSetup('')
      pnNormalized.current = false
      setSerialSetup('')
    })
  }

  async function cancelLastScan() {
    if (!detail?.lot?.id) return
    run(async () => {
      const updated = await api.cancelLast(detail.lot.id)
      setDetail(updated)
      if (updated.lot.progress === 0) setCancelledScansLotId(updated.lot.id)
      setResult(null)
      setScan('')
      attempted.current = null
      await refreshList()
    })
  }

  async function askForDescription(save) {
    const options = { allowOutsideClick: false, allowEscapeKey: false, returnFocus: false }
    const choice = await Swal.fire({
      ...options,
      title: 'Voulez-vous ajouter un commentaire ?',
      showCancelButton: true,
      confirmButtonText: 'Oui',
      cancelButtonText: 'Non',
    })
    if (!choice.isConfirmed) return save(null)

    const entry = await descriptionDialog(save, '', 'Continuer sans commentaire')
    return entry.isConfirmed ? entry.value : save(null)
  }

  function descriptionDialog(save, value, cancelButtonText) {
    return Swal.fire({
      allowOutsideClick: false,
      allowEscapeKey: false,
      returnFocus: false,
      title: 'Ajouter / modifier un commentaire',
      input: 'textarea',
      inputValue: value,
      inputLabel: 'Description',
      inputPlaceholder: '100 caractères et 4 lignes maximum',
      inputAttributes: { maxlength: '100', rows: '4' },
      showCancelButton: true,
      confirmButtonText: 'Valider',
      cancelButtonText,
      showLoaderOnConfirm: true,
      preConfirm: async value => {
        try {
          return await save(value.trim() || null)
        } catch (err) {
          const message = document.createElement('span')
          message.textContent = errorMessage(err)
          Swal.showValidationMessage(message.outerHTML)
          return false
        }
      },
    })
  }

  function editLotComment(lot) {
    run(async () => {
      const result = await descriptionDialog(
        description => api.describeCompletedLot(lot.id, description),
        lot.description ?? '',
        'Annuler',
      )
      if (!result.isConfirmed) return
      const updatedLot = result.value.lot
      const update = item => item.id === lot.id ? { ...item, description: updatedLot.description } : item
      setHistoryLots(lots => lots.map(update))
      setList(current => ({ ...current, lots: current.lots.map(update) }))
      setDetail(current => current?.lot.id === lot.id ? { ...current, lot: update(current.lot) } : current)
    })
  }

  async function finishRafale() {
    if (!detail?.lot?.id) return
    run(async () => {
      const closed = await askForDescription(description => api.finish(detail.lot.id, description))
      setDetail(closed)
      setScan('')
      setResult(null)
      await refreshList()
    })
  }

  function printInventoryLabel(lotId) {
    if (lotId) setPrintLotId(lotId)
  }

  function saveInventoryLabelPdf(lotId) {
    if (!lotId) return
    run(async () => {
      const pdf = await api.labelPdf(lotId)
      const url = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = url
      link.download = `etiquette_inventaire_${lotId}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    })
  }

  function changePieceInput(event) {
    const nextValue = event.target.value
    const previous = pieceSequence.current
    const now = performance.now()
    const appending = Boolean(scan) && nextValue.startsWith(scan) && nextValue.length > scan.length
    const continuing = appending && previous?.value === scan && !previous.pasted && now - previous.lastAt <= 220
    let value = nextValue
    if (scan && !continuing) {
      value = appending ? nextValue.slice(scan.length) : (event.nativeEvent.data ?? '')
    }
    pieceSequence.current = { value, firstAt: continuing ? previous.firstAt : now, lastAt: now }
    attempted.current = null
    setScan(value)
  }

  function pastePieceInput(event) {
    event.preventDefault()
    if (busy || inFlight.current) return
    const value = event.clipboardData.getData('text/plain').trim()
    if (value.length < 5 || value.length > 512 || /[\r\n]/.test(value)) return
    pieceSequence.current = { value, firstAt: 0, lastAt: 0, pasted: true }
    attempted.current = null
    setScan(value)
  }

  function handlePieceEnter(event) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) scanPiece(event)
  }

  function scanPiece(event) {
    event?.preventDefault()
    if (!canScan || inFlight.current || !pieceReady || scan.length > 512) return
    const value = scan
    attempted.current = value
    run(async () => {
      try {
        const response = await api.scan(detail.lot.id, value)
        let updated = response.detail
        if (updated.lot.status === 'TERMINE' && updated.lot.mode === 'CONNUE') {
          updated = await askForDescription(description =>
            description === null ? response.detail : api.describeCompletedLot(updated.lot.id, description))
        }
        setDetail(updated)
        if (response.result === 'OK') setCancelledScansLotId(null)
        const rejected = response.duplicate || response.result === 'MELANGE' || response.result === 'NOK'
        setResult(rejected ? null : response)
        setScan('')
        attempted.current = null
        if (rejected) {
          soundScanAlert()
          await Swal.fire({
            icon: 'error', title: response.duplicate ? 'Doublon détecté' : response.result === 'MELANGE' ? 'Mélange de références' : 'Pièce non reconnue',
            text: response.message, confirmButtonText: 'Compris', confirmButtonColor: '#16734f',
            allowOutsideClick: false, allowEscapeKey: false, returnFocus: false,
          })
          setScan('')
        }
        await refreshList()
        if (pda && response.detail?.lot?.status === 'TERMINE') {
          setLotAlert({
            kind: 'complete',
            lotId: response.detail.lot.id,
            pn: response.detail.lot.pn,
            message: `Lot d’inventaire #${response.detail.lot.id} terminé avec ${response.detail.lot.progress} pièce(s) OK sur ${response.detail.lot.quantity}.`,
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

  function open(id, piecePage = 1) {
    if (!pda && section === 'history') {
      navigate('/inventaire-ecopacks', { state: { openLotId: id } })
      return
    }
    run(async () => { setDetail(await api.detail(id, piecePage)); setScan(''); setResult(null); attempted.current = null; setPdaTab('scan'); setShowSetup(false) })
  }

  function changeStatus(resume) {
    run(async () => {
      const previous = detail.lot
      const updated = await (resume ? api.resume(previous.id) : api.incomplete(previous.id))
      setDetail(updated || null)
      setScan('')
      setResult(null)
      if (!updated) {
        const message = 'Préparation vide annulée. Aucun lot incomplet n’a été enregistré.'
        setResetNotice(message)
        if (pda) setLotAlert({ kind: 'info', message })
        await refreshList()
        return
      }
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

  function prepareAnotherLot() {
    if (!canWrite || !canPrepareAnother || busy) return
    run(async () => {
      if (detail.lot.status === 'EN_COURS' && detail.lot.progress === 0) {
        await api.incomplete(detail.lot.id)
      }
      setDetail(null)
      setCancelledScansLotId(null)
      setPnSetup('')
      pnNormalized.current = false
      setQuantity('')
      setSerialSetup('')
      setScan('')
      setResult(null)
      setScanAlert(null)
      setLotAlert(null)
      attempted.current = null
      setShowSetup(pda)
      setPdaTab('scan')
      await refreshList()
    })
  }

  async function clearAllScans() {
    if (!administrator || !detail?.lot?.id) return
    if (!(await confirmAction(`Supprimer tous les scans du lot d’inventaire #${detail.lot.id} ? Le compteur sera remis à 0.`))) return
    run(async () => {
      const cleared = await api.clearScans(detail.lot.id)
      setDetail(cleared)
      if (cleared.lot.progress === 0) setCancelledScansLotId(cleared.lot.id)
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

  async function archiveHistoryLot(lot) {
    if (!administrator) return
    if (!(await confirmAction(`Archiver le lot d’inventaire #${lot.id} et masquer ses scans de l’historique ?`))) return
    run(async () => {
      await api.archiveHistoryLot(lot.id)
      setHistoryLots(lots => lots.filter(entry => entry.id !== lot.id))
      setDetail(current => current?.lot.id === lot.id ? null : current)
      setScanHistoryPage(1)
      setHistoryRevision(revision => revision + 1)
      await notifyTimedSuccess(`Le lot d’inventaire #${lot.id} a été archivé.`)
    })
  }

  async function clearAllInventory() {
    if (!superAdministrator) return
    if (!(await confirmAction('Supprimer TOUT l’historique Inventaire, tous les lots et tous les scans ? Cette action remet le reporting à zéro.'))) return
    run(async () => {
      await api.clearAll()
      setDetail(null)
      setHistoryLots([])
      setHistoryScans([])
      setScanHistoryTotal(0)
      setHistoryProjects([])
      setHistoryFilters(previous => ({ ...previous, project: '' }))
      setReporting({ lots: 0, complete: 0, incomplete: 0, current: 0, ok: 0, quantity: 0 })
      setList({ lots: [], total: 0 })
      setResetNotice('Historique Inventaire supprimé. Reporting remis à zéro.')
    })
  }

  const filteredHistoryLots = (Array.isArray(historyLots) ? historyLots : []).filter(lot => {
    const haystack = `${lot.id} ${lot.pn || ''} ${lot.serialCode || ''} SINV${lot.id} ${lot.operator || ''}`.toLowerCase()
    const searchMatch = !historyFilters.search || haystack.includes(historyFilters.search.toLowerCase())
    const statusMatch = !historyFilters.status || lot.status === historyFilters.status
    const dateMatch = !historyFilters.date || (lot.createdAt || '').slice(0, 10) === historyFilters.date
    return searchMatch && statusMatch && dateMatch
  })

  const filteredHistoryScans = historyScans

  const printDialog = printLotId && <DouchageHistoryPrintDialog kind="inventory" lotId={printLotId}
    onClose={() => setPrintLotId(null)} onSent={network => {
      const message = network
        ? `Étiquette du lot #${printLotId} envoyée à l’imprimante réseau.`
        : `Étiquette A5 du lot #${printLotId} ouverte pour la boîte d’impression du PC.`
      setResetNotice(message)
      if (pda) setLotAlert({ kind: 'print', lotId: printLotId, pn: detail?.lot?.pn || '', message })
    }} />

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
      <nav className="douchage-pda-tabs inventory-mobile-tabs" aria-label="Navigation inventaire">
        <button type="button" className={pdaTab === 'scan' ? 'active' : ''} onClick={() => setPdaTab('scan')}>Inventaire</button>
        <button type="button" className={pdaTab === 'history' ? 'active' : ''} onClick={() => {
          if (preventLeave) { notify(leaveMessage); return }
          setPdaTab('history')
        }}>Historique</button>
      </nav>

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
              <strong>{detail.lot.progress}{detail.lot.quantityKnown ? ` / ${detail.lot.quantity}` : ''}</strong>
              {detail.lot.quantityKnown
                ? <progress max={detail.lot.quantity} value={detail.lot.progress} />
                : <span className="inventory-live-count">Pièces validées · Q calculée à la clôture</span>}
            </div>
            {(detail.lot.duplicateCount > 0 || detail.lot.melange) && (
              <div className="inventory-indicator-warning" role="status">
                {detail.lot.duplicateCount > 0 && <strong>Doublon détecté : {detail.lot.duplicateCount}</strong>}
                {detail.lot.melange && <strong>Mélange de références : {detail.lot.melangeRefs || 'détecté'}</strong>}
              </div>
            )}
            <div className="inventory-pda-actions">
              <button type="button" className="inventory-pda-secondary" onClick={() => setShowPieces(true)}>Afficher les pièces douchées</button>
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
              {canWrite && owner && !detail.lot.quantityKnown
                && detail.lot.status === 'EN_COURS'
                && detail.lot.progress > 0 &&
                <button type="button" className="inventory-pda-primary" disabled={busy}
                  onClick={finishRafale}>Clôturer le comptage</button>}
              {detail.lot.status === 'EN_COURS' && (
                <button type="button" className="inventory-pda-danger" disabled={busy}
                onClick={() => changeStatus(false)}>{detail.lot.progress ? 'Mettre en incomplet' : 'Annuler la préparation'}</button>
              )}
              {detail.lot.status === 'INCOMPLET' && (
                <button type="button" className="inventory-pda-primary" disabled={busy}
                  onClick={() => changeStatus(true)}>Reprendre le lot</button>
              )}
              {['TERMINE', 'INCOMPLET'].includes(detail.lot.status) && (
                <>
                  {canWrite && detail.lot.status === 'TERMINE' && detail.lot.pn && detail.lot.serialCode && <button type="button" className="inventory-pda-secondary"
                    onClick={() => recheck(detail.lot)}>Revérifier cet EcoPack</button>}
                  <button type="button" className="inventory-pda-primary" disabled={busy}
                    onClick={() => printInventoryLabel(detail.lot.id)}>Imprimer A5</button>
                  <button type="button" className="inventory-pda-secondary" disabled={busy}
                    onClick={() => saveInventoryLabelPdf(detail.lot.id)}>Save étiquette PDF</button>
                </>
              )}
              {canWrite && canPrepareAnother && <button type="button" className="inventory-pda-primary" disabled={busy}
                onClick={prepareAnotherLot}>Préparer un autre lot</button>}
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
          <input id="inventory-piece" ref={input} value={scan} readOnly={busy} maxLength={512}
            autoComplete="off" spellCheck={false} onChange={changePieceInput} onKeyDown={handlePieceEnter}
            onPaste={pastePieceInput} onDrop={event => event.preventDefault()} />
          <label className="inventory-pda-auto">
            <input type="checkbox" checked={autoScan} disabled={busy}
              onChange={event => setAutoScan(event.target.checked)} />
            Validation automatique
          </label>
          <button type="button" className="inventory-pda-secondary" disabled={busy || !pieceReady}
            onClick={scanPiece}>Valider</button>
        </section>}
        {result && <div role="status" className={`inventory-pda-result ${result.duplicate ? 'duplicate' : result.result.toLowerCase()}`}>
          <strong>{result.duplicate ? 'DOUBLON' : result.result}</strong>
          <span>{result.message}</span>
        </div>}
        {audioWarning && <p role="status">{audioWarning}</p>}
      </main>}

      {pdaTab === 'history' && <main className="inventory-pda-history">
        <h2>Historique inventaire ({list.total})</h2>
        <div className="table-wrapper"><table className="data-table">
          <thead><tr><th>Lot</th><th>P</th><th>S/M</th><th>Progression</th><th>État</th><th></th></tr></thead>
          <tbody>{list.lots.map(lot => <tr key={lot.id}>
            <td>#{lot.id}</td><td>{lot.pn || 'En attente'}</td><td>{lot.serialCode || `SINV${lot.id}`}</td>
            <td>{lot.progress} / {lot.quantity}</td><td>{lot.status}</td>
            <td><button type="button" className="inventory-pda-secondary" onClick={() => open(lot.id)}>Ouvrir</button>
              {lot.status === 'TERMINE' && <button type="button" className="inventory-pda-secondary" disabled={busy}
                onClick={() => editLotComment(lot)}>Ajouter / modifier un commentaire</button>}
              {canWrite && lot.status === 'TERMINE' && lot.pn && lot.serialCode && <button type="button" className="inventory-pda-secondary" onClick={() => recheck(lot)}>Revérifier</button>}</td>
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
            <div className="inventory-recheck-note"><strong>Nouvelle vérification</strong>
              <span>Un S/M terminé peut être revérifié. Les anciens scans restent dans l’historique.</span></div>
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
                autoComplete="off" placeholder="112584523R02"
                disabled={busy} onChange={changeSetupPn} onBlur={blurSetupPn} onKeyDown={event => advanceSetup(event, 'quantity')} />
              <label htmlFor="inventory-pda-q"><span>2</span> Quantité attendue Q</label>
              <input ref={setupQuantityInput} id="inventory-pda-q" type="text" inputMode="numeric"
                className="inventory-pda-large-input" value={quantity} disabled={busy}
                placeholder="Q60"
                onChange={changeSetupQuantity} onKeyDown={event => advanceSetup(event, 'serial')} />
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
      }} onCancel={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} />}
      {lotAlert && <InventoryPdaAlert alert={lotAlert} onAcknowledge={() => setLotAlert(null)} />}
      {printDialog}
      {showPieces && detail && <InventoryScannedPieces lot={detail.lot} onClose={() => setShowPieces(false)} />}
    </div>
  )

  if (!pda && section === 'history') return (
    <div className="inventory-desktop">
      {printDialog}
      <div className="inventory-desktop-content inventory-history-page">
        <InventoryNavigation section={section} />
        <div className="inventory-history-heading">
          <div className="inventory-history-title"><span className="inventory-title-icon"><InventoryIcon name="history" /></span>
            <div><span className="inventory-eyebrow">INVENTAIRE · TRAÇABILITÉ</span><h2>Historique EcoPacks</h2><p>Retrouvez les vérifications et les pièces enregistrées.</p></div></div>
          {historyView !== 'archives' && <div className="inventory-history-detail-actions">
            {superAdministrator && <button type="button" className="btn inventory-danger-outline" disabled={busy}
              onClick={clearAllInventory}>Supprimer tout l’historique</button>}
            <button type="button" className="btn btn-primary" disabled={busy || historyLoading} onClick={exportInventoryHistory}><InventoryIcon name="download" /> Exporter Excel</button>
          </div>}
        </div>
        <div className="inventory-history-view" role="group" aria-label="Vue historique inventaire">
          <button type="button" className={historyView === 'lot' ? 'active' : ''} aria-pressed={historyView === 'lot'}
            onClick={() => { setHistoryView('lot'); setHistoryFilters(previous => ({ ...previous, status: '' })) }}><InventoryIcon name="box" /><span>Par lot<small>Vérifications EcoPack</small></span></button>
          <button type="button" className={historyView === 'scan' ? 'active' : ''} aria-pressed={historyView === 'scan'}
            onClick={() => { setHistoryView('scan'); setHistoryFilters(previous => ({ ...previous, status: '' })) }}><InventoryIcon name="scan" /><span>Par pièce<small>Scans individuels</small></span></button>
          {superAdministrator && <button type="button" className={historyView === 'archives' ? 'active' : ''} aria-pressed={historyView === 'archives'}
            onClick={() => setHistoryView('archives')}><InventoryIcon name="history" /><span>Archives</span></button>}
        </div>
        {historyView === 'archives' ? (superAdministrator && <InventoryArchives />) : <>
        <form className="inventory-history-filters" onSubmit={event => event.preventDefault()}>
          <div className="inventory-filter-title"><InventoryIcon name="search" /><strong>Filtrer l’historique</strong><span>Actualisation automatique</span></div>
          <label>Recherche
            <input className="form-input" value={historyFilters.search} placeholder="Lot, P, S, opérateur ou étiquette"
              onChange={event => setHistoryFilters(previous => ({ ...previous, search: event.target.value }))} />
          </label>
          <label>Projet
            <select className="form-select" value={historyProject}
              onChange={event => setHistoryFilters(previous => ({ ...previous, project: event.target.value }))}>
              <option value="">Tous les projets</option>
              {historyProjects.map(project => <option key={project} value={project}>{project}</option>)}
            </select>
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
          <button type="button" className="btn btn-outline" onClick={() => setHistoryFilters({ search: '', project: '', status: '', date: '' })}>Réinitialiser</button>
        </form>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {historyLoading && <p role="status">Chargement de l’historique {historyView === 'scan' ? 'des scans' : 'des lots'}…</p>}
        {resetNotice && <div className="douchage-notice" role="status">{resetNotice}</div>}
        {historyView === 'lot' ? <div className="inventory-history-kpis">
          <article><span>Lots</span><strong>{filteredHistoryLots.length}</strong></article>
          <article className="complete"><span>Terminés</span><strong>{filteredHistoryLots.filter(lot => lot.status === 'TERMINE').length}</strong></article>
          <article className="incomplete"><span>Incomplets</span><strong>{filteredHistoryLots.filter(lot => lot.status === 'INCOMPLET').length}</strong></article>
          <article className="ok"><span>Pièces OK</span><strong>{filteredHistoryLots.reduce((sum, lot) => sum + Number(lot.progress || 0), 0)}</strong></article>
        </div> : <div className="inventory-history-kpis">
          <article><span>Scans trouvés</span><strong>{scanHistoryTotal}</strong></article>
          <article className="ok"><span>OK sur cette page</span><strong>{historyScans.filter(scan => scan.result === 'OK').length}</strong></article>
          <article className="incomplete"><span>Indices sur cette page</span><strong>{historyScans.filter(scan => scan.indicator).length}</strong></article>
        </div>}
        <section className="card douchage-panel inventory-list-panel">
          <div className="inventory-results-heading"><div><span className="inventory-section-label">RÉSULTATS</span>
            <h3>{historyView === 'lot' ? 'Vérifications par lot' : 'Scans des pièces'}</h3></div>
            <span className="inventory-result-count">{historyView === 'lot' ? filteredHistoryLots.length : scanHistoryTotal} résultat(s)</span></div>
          {historyView === 'lot' ? <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>Lot</th><th>P</th><th>S/M</th><th>Quantité / OK</th><th>État</th><th>Opérateur</th><th>Date préparation</th><th>Actions</th></tr></thead>
            <tbody>{filteredHistoryLots.map(lot => <tr key={lot.id}>
              <td>#{lot.id}</td><td>{lot.pn || 'En attente'}</td><td>{lot.serialCode || `SINV${lot.id}`}</td>
              <td><div className="inventory-mini-progress"><strong>{lot.progress} / {lot.quantity}</strong><span><i style={{ width: `${lot.quantity ? Math.min(100, lot.progress / lot.quantity * 100) : 0}%` }} /></span></div></td><td><StatusBadge status={lot.status} /></td><td>{lot.operator}</td><td>{date(lot.createdAt)}</td>
              <td><button type="button" className="btn btn-outline" onClick={() => open(lot.id)}>Ouvrir</button>
                {['TERMINE', 'INCOMPLET'].includes(lot.status) && (administrator || lot.operator === user?.matricule) && <>
                  <button type="button" className="btn btn-outline" disabled={busy} onClick={() => printInventoryLabel(lot.id)}>Imprimer A5</button>
                  <button type="button" className="btn btn-outline" disabled={busy} onClick={() => saveInventoryLabelPdf(lot.id)}>PDF</button>
                </>}
                {lot.status === 'TERMINE' && <button type="button" className="btn btn-outline" disabled={busy}
                  onClick={() => editLotComment(lot)}>Ajouter / modifier un commentaire</button>}
                {canWrite && lot.status === 'TERMINE' && lot.pn && lot.serialCode && <button type="button" className="btn btn-outline" onClick={() => recheck(lot)}>Revérifier</button>}
                {administrator && <button type="button" className="btn inventory-danger-outline" disabled={busy || historyLoading}
                  aria-label={`Supprimer le lot #${lot.id}`} onClick={() => archiveHistoryLot(lot)}>Supprimer</button>}</td>
            </tr>)}
            {!filteredHistoryLots.length && <tr><td colSpan={8}>Aucun lot d’inventaire pour ces filtres.</td></tr>}</tbody>
          </table></div> : <div className="table-wrapper"><table className="data-table">
            <thead><tr><th>Lot</th><th>P</th><th>S/M</th><th>Étiquette</th><th>Résultat</th><th>Indice</th><th>Nombre</th><th>Date pièce</th><th>Scan</th><th>Opérateur</th></tr></thead>
            <tbody>{filteredHistoryScans.map((piece, index) => <tr key={`${piece.lotId}-${piece.id || index}`}>
              <td>#{piece.lotId}</td><td>{piece.pn || 'En attente'}</td><td>{piece.sinterne}</td>
              <td><code>{piece.label}</code></td><td><StatusBadge status={piece.result} /></td>
              <td><strong className={piece.indicator === 'DOUBLON' ? 'douchage-guide-duplicate' : piece.indicator === 'MELANGE' ? 'douchage-count-melange' : ''}>
                {piece.indicator || '—'}
              </strong></td>
              <td><strong>{piece.indicatorCount || 0}</strong></td>
              <td>{piece.pieceDate || 'Absente / invalide'}</td><td>{date(piece.scannedAt)}</td><td>{piece.operator}</td>
            </tr>)}
            {!filteredHistoryScans.length && <tr><td colSpan={10}>Aucun scan d’inventaire pour ces filtres.</td></tr>}</tbody>
          </table></div>}
          {historyView === 'scan' && <Pagination page={scanHistoryPage} totalPages={totalPages(scanHistoryTotal)}
            total={scanHistoryTotal} limit={50} onPage={setScanHistoryPage} />}
        </section>
        </>}
      </div>
    </div>
  )

  if (!pda && section === 'reporting') return (
    <div className="inventory-desktop">
      {printDialog}
      <div className="inventory-desktop-content inventory-reporting-page">
        <InventoryNavigation section={section} />
        <div className="inventory-subsection-heading">
          <div><h2>Reporting inventaire EcoPack</h2><p>Statistiques limitées aux lots d’inventaire.</p></div>
          {superAdministrator && <button type="button" className="btn btn-danger" disabled={busy}
            onClick={clearAllInventory}>Réinitialiser tout l’inventaire</button>}
        </div>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {resetNotice && <div className="douchage-notice" role="status">{resetNotice}</div>}
        {reporting ? <><div className="inventory-reporting-kpis">
          <article><span>Lots</span><strong>{reporting.lots}</strong></article>
          <article className="complete"><span>Terminés</span><strong>{reporting.complete}</strong></article>
          <article className="incomplete"><span>Incomplets</span><strong>{reporting.incomplete}</strong></article>
          <article className="current"><span>En cours</span><strong>{reporting.current}</strong></article>
          <article><span>Pièces OK</span><strong>{reporting.ok}</strong></article>
          <article><span>Quantité attendue</span><strong>{reporting.quantity}</strong></article>
          <article className="incomplete"><span>Mélanges</span><strong>{reporting.melange || 0}</strong></article>
          <article className="current"><span>Doublons</span><strong>{reporting.duplicate || 0}</strong></article>
        </div><div className="inventory-reporting-charts">
          <article className="inventory-report-card"><h3>État des vérifications</h3><p>Répartition des lots enregistrés</p>
            {[['Terminés', reporting.complete, 'complete'], ['En cours', reporting.current, 'current'], ['Incomplets', reporting.incomplete, 'incomplete']].map(([label, value, kind]) =>
              <div className="inventory-report-bar" key={label}><div><span>{label}</span><strong>{value} / {reporting.lots}</strong></div><div className="inventory-report-track"><i className={kind} style={{ width: `${reporting.lots ? value / reporting.lots * 100 : 0}%` }} /></div></div>)}
            <Link className="btn btn-outline" to="/inventaire-ecopacks?tab=history">Consulter les vérifications</Link>
          </article>
          <article className="inventory-report-card"><h3>Suivi des pièces</h3><p>Comptage cumulé des vérifications enregistrées</p><div className="inventory-report-total">{reporting.ok}<small>pièces comptées</small></div>
            <p>{reporting.incomplete} lot(s) incomplet(s) à reprendre pour terminer la vérification.</p></article>
        </div></> : <p role="status">Chargement du reporting inventaire…</p>}
      </div>
    </div>
  )

  if (!pda && section === 'admin') return (
    <div className="inventory-desktop">
      {printDialog}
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
      {printDialog}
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
            <Link className="btn btn-primary" to="/pda" target="_blank" rel="noopener noreferrer">Menu PDA Zebra</Link>
          </div>
        </header>}
        {!pda && <InventoryNavigation section={section} />}
        <DouchageSteps
          variant="inventory"
          countMode={detail?.lot.mode || countMode}
          activeStep={!detail ? 1 : completed ? 3 : 2}
          autoScan={autoScan} />
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {!pda && resetNotice && <div className="douchage-notice" role="status">{resetNotice}</div>}
        {!canWrite && <p className="douchage-notice">Accès en lecture seule.</p>}
        <div className="douchage-grid inventory-grid">
          <section className="card douchage-panel inventory-panel">
            <p className="inventory-next-action" role="status">
              {!detail
                ? countMode === 'CONNUE' ? 'Étape 1 · Renseignez P, Q et S/M' : 'Étape 1 · Créez un lot pour commencer le scan'
                : completed
                  ? 'Lot terminé · comptage clôturé'
                  : detail.lot.status === 'INCOMPLET' ? 'Comptage en pause · reprenez le lot' : 'Comptage en cours · scannez les pièces'}
            </p>
            <h3>{detail ? `Lot d’inventaire #${detail.lot.id}` : 'Préparer le lot'}</h3>
            <p className="douchage-operator">Opérateur connecté <strong>{user?.fullName || user?.matricule}</strong> <span>· {user?.matricule}</span></p>
            {!detail && canWrite && <form onSubmit={create}>
              <div className="inventory-recheck-note"><strong>Vérifier un EcoPack</strong>
                <span>Un S/M déjà terminé peut être vérifié à nouveau. L’ancien comptage reste dans l’historique. Chaque pièce doit être unique et correspondre au PN.</span></div>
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
                <input ref={setupPnInput} id="inventory-p" className="form-input" value={pnSetup} maxLength={128}
                  autoComplete="off" placeholder="112584523R02"
                  onChange={changeSetupPn} onBlur={blurSetupPn} onKeyDown={event => advanceSetup(event, 'quantity')} />
                <small>Code produit figurant sur l’étiquette.</small>
                </div>
                <div className="inventory-field">
                <label htmlFor="inventory-q">Quantité attendue Q</label>
                <input ref={setupQuantityInput} id="inventory-q" type="text" inputMode="numeric" required
                  className="form-input" value={quantity} disabled={busy} onChange={changeSetupQuantity}
                  onKeyDown={event => advanceSetup(event, 'serial')} />
                <small>Nombre de pièces attendu dans ce lot.</small>
                </div>
                <div className="inventory-field">
                <label htmlFor="inventory-s">Série / contenant S/M</label>
                <input ref={setupSerialInput} id="inventory-s" className="form-input" value={serialSetup} maxLength={128}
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
              <dl className="inventory-lot-facts">
                <div><dt>Référence PN</dt><dd>{detail.lot.pn?.replace(/^P/i, '') || 'À détecter au premier scan'}</dd></div>
                <div><dt>Contenant S/M</dt><dd>{detail.generatedS}</dd></div>
                <div><dt>Mode de comptage</dt><dd>{detail.lot.mode === 'RAFALE' ? 'Scan en rafale' : 'Quantité connue'}</dd></div>
                <div><dt>Quantité attendue</dt><dd>{detail.lot.quantityKnown ? detail.lot.quantity : 'Calculée à la clôture'}</dd></div>
                <div><dt>État</dt><dd><StatusBadge status={detail.lot.status} /></dd></div>
              </dl>
              {(detail.lot.duplicateCount > 0 || detail.lot.melange) && <div className="inventory-indicator-warning" role="status">
                {detail.lot.duplicateCount > 0 && <strong>Doublon détecté : {detail.lot.duplicateCount}</strong>}
                {detail.lot.melange && <strong>Mélange de références : {detail.lot.melangeRefs || 'détecté'}</strong>}
              </div>}
              <div className="inventory-lot-actions">
              <button type="button" className="btn btn-outline" onClick={() => setShowPieces(true)}><InventoryIcon name="scan" /> Afficher les pièces douchées</button>
              {canWrite && owner && detail.lot.progress === 0 && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => {
                  setCountMode(detail.lot.mode === 'RAFALE' ? 'RAFALE' : 'CONNUE')
                  setQuantity(detail.lot.quantityKnown ? String(detail.lot.quantity) : '')
                  setPnSetup(detail.lot.pn || '')
                  setSerialSetup(detail.lot.serialCode || '')
                  setShowSetup(true)
                }}>Changer de mode</button>}
              {canWrite && owner && !completed && detail.lot.progress > 0 && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={cancelLastScan}>Annuler le dernier scan</button>}
              {canWrite && owner && !detail.lot.quantityKnown
                && detail.lot.status === 'EN_COURS' && detail.lot.progress > 0 &&
                <button type="button" className="btn btn-primary" disabled={busy}
                  onClick={finishRafale}>Clôturer · {detail.lot.progress} pièces</button>}
              {['TERMINE', 'INCOMPLET'].includes(detail.lot.status) && <button type="button" className="btn btn-primary" disabled={busy}
                onClick={() => printInventoryLabel(detail.lot.id)}>Imprimer A5</button>}
              {['TERMINE', 'INCOMPLET'].includes(detail.lot.status) && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => saveInventoryLabelPdf(detail.lot.id)}>Save étiquette PDF</button>}
              {canWrite && owner && detail.lot.status !== 'TERMINE' && <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => changeStatus(detail.lot.status === 'INCOMPLET')}>
                {detail.lot.status === 'INCOMPLET' ? 'Reprendre le lot' : detail.lot.progress === 0 ? 'Annuler la préparation' : 'Mettre en incomplet'}
              </button>}
              {detail.lot.status === 'TERMINE' && canWrite && detail.lot.pn && detail.lot.serialCode && <button type="button" className="btn btn-outline"
                onClick={() => recheck(detail.lot)}>Revérifier cet EcoPack</button>}
              {canWrite && canPrepareAnother && <button type="button" className="btn btn-primary" disabled={busy}
                onClick={prepareAnotherLot}>Préparer un autre lot</button>}
              {administrator && detail.lot.progress > 0 && <button type="button" className="btn btn-danger" disabled={busy}
                onClick={clearAllScans}>Supprimer tous les scans</button>}
              </div>
            </>}
          </section>
          <section className="card douchage-panel inventory-panel">
            <h3>{completed ? 'Résultat du comptage' : detail ? 'Scanner les pièces' : 'Avant de scanner'}</h3>
            {detail ? <>
              <div className="inventory-count-card"><span>{completed ? 'Comptage terminé' : 'Pièces validées'}</span>
              <div className="douchage-counter inventory-counter">{detail.lot.progress}{detail.lot.quantityKnown && <small> / {detail.lot.quantity}</small>}</div>
              {detail.lot.quantityKnown
                ? <progress max={detail.lot.quantity} value={detail.lot.progress} aria-label="Avancement de l’inventaire" />
                : <span className="inventory-live-count">Quantité finale calculée à la clôture</span>}</div>
              {canScan && <form onSubmit={scanPiece}>
                <label className="douchage-auto-scan">
                  <input type="checkbox" checked={autoScan} disabled={busy}
                    onChange={event => setAutoScan(event.target.checked)} />
                  Validation automatique (douchette)
                </label>
                <label htmlFor="inventory-piece">Scanner une étiquette de pièce</label>
                <input id="inventory-piece" ref={input} className="form-input" value={scan} readOnly={busy} maxLength={512}
                  autoComplete="off" spellCheck={false} onChange={changePieceInput} onKeyDown={handlePieceEnter}
                  onPaste={pastePieceInput} onDrop={event => event.preventDefault()} />
                {!autoScan && <button type="submit" className="btn btn-primary" disabled={busy || !pieceReady}>Valider la pièce</button>}
                <p>{autoScan ? 'Attendez le résultat avant le scan suivant.' : 'Cliquez sur Valider la pièce après le scan.'}</p>
              </form>}
              {result && <div role="status" className={`douchage-result ${result.duplicate ? 'duplicate' : result.result.toLowerCase()}`}>
                <strong>{result.duplicate ? 'DOUBLON' : result.result}</strong> — {result.message}
              </div>}
              {audioWarning && <p role="status">{audioWarning}</p>}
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
      {showPieces && detail && <InventoryScannedPieces lot={detail.lot} onClose={() => { setShowPieces(false); if (canScan) window.setTimeout(() => input.current?.focus(), 0) }} />}
      {scanAlert && <InventoryPdaAlert alert={scanAlert} onAcknowledge={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} onCancel={() => {
        setScanAlert(null)
        setScan('')
        attempted.current = null
        window.setTimeout(() => input.current?.focus(), 0)
      }} />}
      {lotAlert && <InventoryPdaAlert alert={lotAlert} onAcknowledge={() => setLotAlert(null)} />}
    </div>
  )
}
