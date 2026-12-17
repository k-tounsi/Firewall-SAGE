import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { douchageApi } from '../api/douchage.api.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import Pagination from '../components/Pagination.jsx'
import DouchageLotSetup from '../components/DouchageLotSetup.jsx'
import DouchageGuide, { DouchageSteps } from '../components/DouchageGuide.jsx'
import DouchageValidation from '../components/DouchageValidation.jsx'
import DouchageNokAlert from '../components/DouchageNokAlert.jsx'
import DouchageIncompleteAlert from '../components/DouchageIncompleteAlert.jsx'
import DouchageResumeLotAlert from '../components/DouchageResumeLotAlert.jsx'
import DouchagePrintHistory from '../components/DouchagePrintHistory.jsx'
import DouchageSimulator from '../components/DouchageSimulator.jsx'
import DouchageComparison from '../components/DouchageComparison.jsx'
import DouchageUniqueness from '../components/DouchageUniqueness.jsx'
import './ControleDouchage.css'

const errorMessage = error => error.response?.data?.error || error.message || "L'opération a échoué."
const displayDate = value => value ? value.slice(0, 10).split('-').reverse().join('/') + (value.length > 10 ? ' ' + value.slice(11, 19) : '') : 'Absente / invalide'
const reportPercent = (count, total) => total ? `${(count * 100 / total).toFixed(1)} %` : '—'
const emptyReportFilters = () => ({ referenceId: '', project: '', date: '', month: '' })
const reportParams = filters => ({
  referenceId: filters.referenceId || undefined,
  project: filters.project || undefined,
  date: filters.date || undefined,
  month: filters.month || undefined,
})

function HistoryFilterIcon({ name, className = '' }) {
  const paths = {
    filter: <><path d="M4 5h16l-6.5 7.5V19l-3 2v-8.5z" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    layers: <><path d="m12 2 9 5-9 5-9-5zM3 12l9 5 9-5M3 17l9 5 9-5" /></>,
    user: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-2a8 8 0 0 1 16 0v2" /></>,
    folder: <><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
    calendar: <><rect x="3" y="5" width="18" height="17" rx="2" /><path d="M7 2v6M17 2v6M3 10h18" /></>,
    result: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
    reset: <><path d="M20 7v5h-5M20 12a8 8 0 1 0-2 5.3" /></>,
  }
  return <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function ReportingTable({ title, label, rows }) {
  return <section className="douchage-reporting-card douchage-reporting-top">
    <h4>{title}</h4>
    <div className="table-wrapper douchage-history-table">
      <table className="data-table">
        <thead><tr><th>{label}</th><th>Scans</th><th>OK</th><th>NOK</th><th>MÉLANGE</th><th>Taux anomalies</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.label}>
          <td>{row.label}</td><td>{row.scans}</td>
          <td><span className="douchage-count-ok">{row.okCount}</span></td>
          <td><span className="douchage-count-nok">{row.nokCount}</span></td>
          <td><span className="douchage-count-melange">{row.melangeCount}</span></td>
          <td>{reportPercent(row.nokCount + row.melangeCount, row.scans)}</td>
        </tr>)}
        {!rows.length && <tr><td colSpan={6}>Aucun scan pour ces filtres.</td></tr>}</tbody>
      </table>
    </div>
  </section>
}
const tunisDateIso = offsetDays => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + offsetDays))
  return date.toISOString().slice(0, 10)
}

export default function ControleDouchage() {
  const { user, can } = useAuth()
  const canWrite = can('douchage', 'write')
  const [searchParams, setSearchParams] = useSearchParams()
  const viewMode = searchParams.get('view') === 'inventory' ? 'inventory' : 'douchage'
  const [tab, setTab] = useState(viewMode === 'inventory' ? 'inventory' : 'scan')
  const [references, setReferences] = useState([])
  const [lot, setLot] = useState(null)
  const [showLotSetup, setShowLotSetup] = useState(true)
  const [showGuide, setShowGuide] = useState(false)
  const [validation, setValidation] = useState(null)
  const [scan, setScan] = useState('')
  const [autoScan, setAutoScan] = useState(true)
  const [result, setResult] = useState(null)
  const [nokAlert, setNokAlert] = useState(null)
  const [incompleteAlert, setIncompleteAlert] = useState(null)
  const [resumeLotAlert, setResumeLotAlert] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [audioWarning, setAudioWarning] = useState('')
  const [busy, setBusy] = useState(false)
  const [filters, setFilters] = useState({ referenceId: '', project: '', operator: '', date: '', resultat: '', status: '', search: '', period: 'all' })
  const [activeFilters, setActiveFilters] = useState({ referenceId: '', project: '', operator: '', date: '', resultat: '', status: '', search: '', period: 'all' })
  const [lotProjects, setLotProjects] = useState([])
  const [lotOperators, setLotOperators] = useState([])
  const [history, setHistory] = useState({ scans: [], total: 0, page: 1, totalPages: 1 })
  const [lotHistory, setLotHistory] = useState({ lots: [], total: 0, page: 1, totalPages: 1 })
  const [editingLot, setEditingLot] = useState(null)
  const [reporting, setReporting] = useState(null)
  const [reportFilters, setReportFilters] = useState(emptyReportFilters)
  const [activeReportFilters, setActiveReportFilters] = useState(emptyReportFilters)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')
  const [printers, setPrinters] = useState([])
  const [historyView, setHistoryView] = useState('coiffe')
  const [printerView, setPrinterView] = useState('management')
  const [lotIdFilter, setLotIdFilter] = useState('')
  const piece = useRef(null)
  const audio = useRef(null)
  const inFlight = useRef(false)
  const autoAttempt = useRef(null)
  const administrator = ['ADMIN', 'SUPERADMIN'].includes(user?.role?.toUpperCase())
  const superAdministrator = user?.role?.toUpperCase() === 'SUPERADMIN'

  useEffect(() => {
    const requested = searchParams.get('tab')
    const nextTab = viewMode === 'inventory'
      ? ['inventory', 'history', 'reporting'].includes(requested)
        ? requested
        : 'inventory'
      : ['scan', 'history', 'reporting', 'comparison', 'uniqueness', 'printing', 'simulator'].includes(requested)
        ? requested
        : 'scan'
    setTab(current => current === nextTab ? current : nextTab)
  }, [searchParams, viewMode])

  async function loadReferences() {
    const rows = await douchageApi.references(true)
    setReferences(rows)
    return rows
  }

  useEffect(() => {
    let alive = true
    douchageApi.references(true).then(rows => { if (alive) setReferences(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (viewMode !== 'douchage' || !['history', 'reporting'].includes(tab)) return
    let alive = true
    douchageApi.lotProjects().then(rows => { if (alive) setLotProjects(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [viewMode, tab, historyView])

  useEffect(() => {
    if (viewMode !== 'douchage' || tab !== 'history') return
    let alive = true
    const params = {
      referenceId: activeFilters.referenceId || undefined,
      project: activeFilters.project || undefined,
      operator: activeFilters.operator || undefined,
      date: activeFilters.date || undefined,
      resultat: activeFilters.resultat || undefined,
      status: activeFilters.status || undefined,
      search: activeFilters.search || undefined,
    }
    if (historyView === 'lot') {
      douchageApi.lotHistory({ ...params, page: 1 }).then(data => {
        if (!alive) return
        setLotHistory(data)
        setLotOperators(previous => {
          const operators = new Set(previous)
          data.lots.forEach(lot => { if (lot.operateur) operators.add(lot.operateur) })
          return [...operators].sort((a, b) => a.localeCompare(b))
        })
      })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    } else {
      douchageApi.history({ ...params, lotId: lotIdFilter || undefined, page: 1 })
        .then(data => { if (alive) setHistory(data) })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    }
    return () => { alive = false }
  }, [viewMode, tab, activeFilters, historyView, lotIdFilter])

  useEffect(() => {
    if (viewMode !== 'douchage' || tab !== 'reporting') return
    let alive = true
    setReporting(null)
    setReportLoading(true)
    setReportError('')
    douchageApi.reporting(reportParams(activeReportFilters))
      .then(data => { if (alive) setReporting(data) })
      .catch(error => { if (alive) setReportError(errorMessage(error)) })
      .finally(() => { if (alive) setReportLoading(false) })
    return () => { alive = false }
  }, [viewMode, tab, activeReportFilters])

  useEffect(() => {
    if (viewMode !== 'douchage' || tab !== 'printing') return
    let alive = true
    douchageApi.printers()
      .then(rows => { if (alive) setPrinters(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [viewMode, tab])

  useEffect(() => {
    if (tab === 'scan' && !showLotSetup && !showGuide && !validation && !nokAlert && !incompleteAlert && !resumeLotAlert
      && lot && lot.avancement < lot.quantite && !busy) piece.current?.focus()
  }, [tab, showLotSetup, showGuide, validation, nokAlert, incompleteAlert, resumeLotAlert, lot, busy, autoScan])

  useEffect(() => {
    if (!autoScan || !canWrite || tab !== 'scan' || showLotSetup || showGuide || validation || nokAlert || incompleteAlert || resumeLotAlert || busy
      || !lot || lot.avancement >= lot.quantite || !scan.trim() || autoAttempt.current === scan) return
    const timer = window.setTimeout(() => scanPiece(), 300)
    return () => window.clearTimeout(timer)
  }, [scan, autoScan, canWrite, tab, showLotSetup, showGuide, validation, nokAlert, incompleteAlert, resumeLotAlert, lot, busy])

  useEffect(() => () => {
    if (audio.current) audio.current.close().catch(error => console.error('[douchage] Fermeture du son impossible', error))
  }, [])

  async function enableAudio() {
    try {
      if (!audio.current) audio.current = new AudioContext()
      if (audio.current.state === 'suspended') await audio.current.resume()
      setAudioWarning('')
    } catch (error) {
      setAudioWarning('Bip indisponible : ' + error.message)
    }
  }

  function beep() {
    if (!audio.current || audio.current.state !== 'running') {
      setAudioWarning('Bip indisponible. Vérifiez le son du navigateur ; le résultat visuel reste actif.')
      return
    }
    const oscillator = audio.current.createOscillator()
    const gain = audio.current.createGain()
    oscillator.frequency.value = 850
    gain.gain.value = 0.2
    oscillator.connect(gain)
    gain.connect(audio.current.destination)
    oscillator.start()
    oscillator.stop(audio.current.currentTime + 0.3)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }

  async function action(operation) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try { await operation() }
    catch (error) { setError(errorMessage(error)) }
    finally { inFlight.current = false; setBusy(false) }
  }

  function resetDouchageView({ clearLot = true, openPreparation = false } = {}) {
    setTab('scan')
    setAutoScan(true)
    setScan('')
    setResult(null)
    setError('')
    setValidation(null)
    setNokAlert(null)
    setIncompleteAlert(null)
    setResumeLotAlert(null)
    setShowGuide(false)
    setShowLotSetup(openPreparation)
    if (clearLot) setLot(null)
  }

  async function startLot(type) {
    await action(async () => {
      await enableAudio()
      const prepared = await douchageApi.startLot(type)
      await loadReferences()
      setLot(prepared)
      setScan('')
      setValidation(null)
      setResult(null)
      setTab('scan')
      setAutoScan(true)
      setShowLotSetup(false)
    })
  }

  async function markLotIncomplete() {
    if (!lot) return
    await action(async () => {
      await douchageApi.markLotIncomplete(lot.id)
      resetDouchageView()
      setNotice(`Lot #${lot.id} mis en incomplet. Vous pourrez le reprendre depuis sa référence P ou son contenant S/M.`)
    })
  }

  async function continueResumeLot() {
    if (!resumeLotAlert) return
    await action(async () => {
      const resumed = await douchageApi.resumeLot(resumeLotAlert.id)
      setLot(resumed)
      setResumeLotAlert(null)
      setScan('')
      setResult(null)
      setTab('scan')
      setAutoScan(true)
      setNotice(`Lot incomplet #${resumeLotAlert.id} repris : ${resumed.avancement} / ${resumed.quantite}.`)
    })
  }

  async function scanPiece(event) {
    event?.preventDefault()
    if (!canWrite || tab !== 'scan' || !lot || showLotSetup || showGuide || validation || nokAlert || incompleteAlert || resumeLotAlert
      || busy || inFlight.current || lot.avancement >= lot.quantite || !scan.trim()) return
    autoAttempt.current = scan
    await action(async () => {
      let response
      try {
        response = await douchageApi.scan(lot, scan)
      } catch (error) {
        beep()
        throw new Error(errorMessage(error) + ' Le scan est conservé dans le champ.')
      }
      setResult(response)
      setLot(previous => ({ ...previous, avancement: response.avancement }))
      if (response.doublon || response.resultat === 'NOK' || response.resultat === 'MELANGE') beep()
      if (response.resumeLotId) {
        setResumeLotAlert({
          id: response.resumeLotId,
          pnGalia: response.resumeLotPnGalia || lot.pnGalia,
          quantity: response.resumeLotQuantity,
          quantite: response.resumeLotQuantity,
          avancement: response.resumeLotAvancement,
          numeroContenant: response.resumeLotNumeroContenant,
        })
      } else if (response.doublon) {
        setNokAlert({ kind: 'duplicate', message: response.message, pnGalia: lot.pnGalia, scanBrut: scan })
      } else if (response.resultat === 'MELANGE') {
        setNokAlert({ kind: 'melange', message: response.message, pnGalia: lot.pnGalia, scanBrut: scan })
      } else if (response.resultat === 'NOK') {
        setNokAlert({ message: response.message, pnGalia: lot.pnGalia, scanBrut: scan })
      }
      setScan('')
      if (response.avancement === response.quantite) setValidation(await douchageApi.validation(lot.id))
    })
  }

  async function confirmDuplicate() {
    if (!nokAlert?.scanBrut || busy || inFlight.current) return
    const value = nokAlert.scanBrut
    await action(async () => {
      const response = await douchageApi.scan(lot, value, true)
      setResult(response)
      setLot(previous => ({ ...previous, avancement: response.avancement }))
      setNokAlert(null)
      setScan('')
      autoAttempt.current = null
      if (response.avancement === response.quantite) setValidation(await douchageApi.validation(lot.id))
    })
  }

  async function exportExcel() {
    await action(async () => {
      const params = {
        referenceId: activeFilters.referenceId || undefined,
        project: activeFilters.project || undefined,
        date: activeFilters.date || undefined,
        resultat: activeFilters.resultat || undefined,
        status: activeFilters.status || undefined,
        search: activeFilters.search || undefined,
      }
      const blob = historyView === 'lot'
        ? await douchageApi.exportLotExcel(params)
        : await douchageApi.exportExcel({ ...params, lotId: lotIdFilter || undefined })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'historique-douchage.xlsx'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  async function exportPpt() {
    await action(async () => {
      const blob = await douchageApi.exportPpt(reportParams(activeReportFilters))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'rapport-douchage.pptx'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  async function showValidation(lotId) {
    await action(async () => { setValidation(await douchageApi.validation(lotId)) })
  }

  async function refreshLotHistory() {
    const params = {
      referenceId: activeFilters.referenceId || undefined, date: activeFilters.date || undefined,
      resultat: activeFilters.resultat || undefined, status: activeFilters.status || undefined,
      project: activeFilters.project || undefined,
      search: activeFilters.search || undefined,
    }
    let rows = await douchageApi.lotHistory({ ...params, page: lotHistory.page })
    if (rows.page > rows.totalPages) rows = await douchageApi.lotHistory({ ...params, page: rows.totalPages })
    setLotHistory(rows)
  }

  function lotExpectation(row) {
    return {
      referenceId: row.referenceId, pnGalia: row.pnGalia, quantite: row.quantite,
      projet: row.projet, ligne: row.ligne, version: row.version, numeroContenant: row.numeroContenant,
    }
  }

  function editEmptyLot(row) {
    const expected = lotExpectation(row)
    setEditingLot({ id: row.id, ...expected, expected })
  }

  async function saveEmptyLot(event) {
    event.preventDefault()
    await action(async () => {
      await douchageApi.updateEmptyLot(editingLot.id, {
        pnGalia: editingLot.pnGalia, quantite: Number(editingLot.quantite), projet: editingLot.projet,
        ligne: editingLot.ligne, version: editingLot.version, numeroContenant: editingLot.numeroContenant,
        expected: editingLot.expected,
      })
      setEditingLot(null)
      setNotice(`Lot #${editingLot.id} modifié. L'opérateur doit le reprendre avant de scanner.`)
      await refreshLotHistory()
    })
  }

  async function archiveEmptyLot(row) {
    if (!window.confirm(`Supprimer le lot vide #${row.id} (${row.numeroContenant || 'sans S/M'}) ? Sa trace sera conservée.`)) return
    await action(async () => {
      await douchageApi.archiveEmptyLot(row.id, lotExpectation(row))
      setNotice(`Lot #${row.id} supprimé ; sa trace est conservée.`)
      await refreshLotHistory()
    })
  }

  async function deleteCompleteLot(row) {
    if (!window.confirm(`SUPPRIMER définitivement le lot #${row.id} (${row.numeroContenant || 'sans S/M'}) ? Tous les scans, impressions et données associées seront supprimés. Cette action est irréversible.`)) return
    await action(async () => {
      await douchageApi.deleteCompleteLot(row.id)
      setLotIdFilter('')
      setNotice(`Lot #${row.id} et toutes ses données associées ont été supprimés définitivement.`)
      await refreshLotHistory()
    })
  }

  async function savePrinter(printer) {
    if (!administrator) return
    await action(async () => {
      const saved = await douchageApi.savePrinter(printer)
      setPrinters(previous => previous.map(row => row.code === saved.code ? saved : row))
      setNotice(`${saved.name} enregistré${saved.ipAddress ? ' sur ' + saved.ipAddress : ' : IP à saisir'}.`)
    })
  }

  async function testPrinter(printerId) {
    await action(async () => {
      const result = await douchageApi.testPrinter(printerId)
      setNotice(result.message)
    })
  }

  async function directPrintLot(lotId) {
    await action(async () => {
      const result = await douchageApi.printLot(lotId)
      setNotice(result.message)
    })
  }

  return (
    <div className="douchage-module">
      <div className="header">
        <div className="header-left"><h2>Controle de douchage</h2><span className="header-subtitle">Production Audi S35 · Base Oracle partagée</span></div>
        <div className="douchage-header-actions">
          <button type="button" className="btn btn-outline" onClick={() => setShowGuide(true)}>Guide illustré</button>
          <a className="btn btn-outline"
            href="https://github.com/w-boujlida/Ghassen-211026/releases/download/douchage-pda-apk/Douchage-Zebra-MC330L.apk"
            download>
            Télécharger APK Zebra
          </a>
        </div>
      </div>
      <div className="content">
        <nav className="douchage-tabs" aria-label="Contrôle de douchage">
          {(viewMode === 'inventory'
            ? [['inventory', 'Inventaire'], ['history', 'Historique'], ['reporting', 'Reporting']]
            : [['scan', 'Douchage'], ['simulator', 'Paramétrage'], ['uniqueness', 'Contrôle d’unicité'], ['history', 'Historique'], ['reporting', 'Reporting'], ['comparison', 'Comparaison'], ['printing', 'Printer management']]
          ).map(([key, label]) => (
            <button key={key} type="button" className={`btn ${tab === key ? 'btn-primary' : 'btn-outline'}`}
              disabled={busy} aria-pressed={tab === key} onClick={() => {
                setTab(key)
                setSearchParams(viewMode === 'inventory'
                  ? { view: 'inventory', tab: key }
                  : (key === 'scan' ? {} : { tab: key }), { replace: true })
                setEditingLot(null)
                setPrinterView('management')
                setError('')
                setNotice('')
              }}>{label}</button>
          ))}
        </nav>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {notice && <div className="douchage-notice" role="status">{notice}</div>}
        {!canWrite && <p className="douchage-notice">Accès en lecture seule. Le douchage est désactivé.</p>}
        {viewMode === 'douchage' && tab === 'simulator' && <DouchageSimulator onUniqueness={() => setSearchParams({ tab: 'uniqueness' })} />}
        {viewMode === 'douchage' && tab === 'uniqueness' && <DouchageUniqueness />}
        {viewMode === 'douchage' && tab === 'scan' && (
          <>
          <DouchageSteps activeStep={showLotSetup || !lot ? 1 : lot.avancement < lot.quantite ? 2 : 3} autoScan={autoScan} />
          <div className="douchage-grid">
            <section className="card douchage-panel">
              <p className="douchage-next-action" role="status">{!lot
                ? '→ Préparez la GALIA du carton dans la popup'
                : lot.avancement < lot.quantite ? '→ Scannez maintenant les pièces une par une'
                : '→ Lot terminé : préparez le lot suivant'}</p>
              <h3>{lot ? 'Lot préparé' : 'Avant de doucher'}</h3>
              <p className="douchage-operator">Opérateur connecté <strong>{user?.fullName || user?.matricule}</strong> <span>· {user?.matricule}</span></p>
              {lot ? <p><strong>{lot.projet} / {lot.ligne || 'Sans ligne'} / {lot.version || 'Sans version'}</strong><br />{lot.pnGalia}</p>
                : <p>Scannez P... pour détecter le projet, la ligne et la version, puis Q... et le numéro du contenant S/M (S...). Une reprise conserve sa quantité.</p>}
              {lot && <p>Contenant S/M : <strong>{lot.numeroContenant || 'Ancien lot sans S/M'}</strong></p>}
              <p className="douchage-expected">Quantité attendue <strong>{lot?.quantite ?? 'À définir'}</strong></p>
              <button className="btn btn-primary" disabled={busy || !canWrite} onClick={() => { setError(''); setShowLotSetup(true) }}>
                {lot && lot.avancement >= lot.quantite ? 'Préparer le lot suivant' : lot ? 'Changer / reprendre le lot' : 'Préparer le lot'}
              </button>
              {lot && lot.avancement === lot.quantite && <button className="btn btn-outline" disabled={busy}
                onClick={() => showValidation(lot.id)}>Étiquette de validation A5</button>}
              {lot && lot.avancement < lot.quantite && <button type="button" className="btn btn-danger"
                disabled={busy || !canWrite} onClick={() => setIncompleteAlert(lot)}>Mettre ce lot incomplet</button>}
            </section>
            <section className="card douchage-panel">
              <h3>{lot ? `Lot #${lot.id} — ${lot.pnGalia}` : 'Scanner les pièces'}</h3>
              <div className="douchage-counter" aria-live="polite" aria-label={`${lot?.avancement ?? 0} pièces conformes sur ${lot?.quantite ?? 'quantité à définir'}`}>{lot?.avancement ?? 0} <span>/ {lot?.quantite ?? '—'}</span></div>
              <progress max={lot?.quantite || 1} value={lot?.avancement || 0} aria-label="Avancement du lot" />
              <form onSubmit={scanPiece}>
                <label className="douchage-auto-scan">
                  <input type="checkbox" checked={autoScan} disabled={busy || !canWrite}
                    onChange={event => setAutoScan(event.target.checked)} />
                  Validation automatique (douchette)
                </label>
                <label htmlFor="douchage-piece">{autoScan ? 'Scanner le code de la pièce' : 'Saisir ou scanner le code de la pièce'}</label>
                <input id="douchage-piece" ref={piece} className="form-input" value={scan} required maxLength={512}
                  disabled={!canWrite || showLotSetup || Boolean(nokAlert) || Boolean(incompleteAlert) || Boolean(resumeLotAlert) || !lot || lot.avancement >= lot.quantite} readOnly={busy}
                  autoComplete="off" spellCheck={false} onChange={event => {
                    autoAttempt.current = null
                    setScan(event.target.value)
                  }} />
                {!autoScan && <button className="btn btn-primary" disabled={busy || !canWrite || showLotSetup || Boolean(nokAlert) || !lot || lot.avancement >= lot.quantite || !scan.trim()}>Valider la pièce</button>}
              </form>
              <p>{autoScan
                ? 'Lecture validée après 300 ms sans saisie. Attendez le résultat avant la pièce suivante. Pour taper au clavier, désactivez la validation automatique.'
                : 'Mode manuel : saisissez le code, puis appuyez sur Entrée ou cliquez sur Valider.'}</p>
              {result && <div role="status" aria-live="assertive"
                className={`douchage-result ${result.doublon ? 'duplicate' : result.resultat.toLowerCase()}`}>
                <strong>{result.doublon ? 'DOUBLON' : result.resultat}</strong> — {result.message}
              </div>}
              {audioWarning && <p className="douchage-notice">{audioWarning}</p>}
              <p>Seules les pièces OK uniques font avancer le lot. Un NOK ou un doublon n'est pas compté.</p>
            </section>
          </div>
          </>
        )}
        {viewMode === 'douchage' && tab === 'history' && (
          <section className="card douchage-panel douchage-history-panel">
            <div className="douchage-history-heading">
              <div><span className="douchage-history-eyebrow">TRAÇABILITÉ · AUDI S35</span><h3>Historique de douchage</h3><p>Recherchez un lot ou une pièce et retrouvez son contrôle, son résultat et son opérateur.</p></div>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={exportExcel}>Exporter Excel</button>
            </div>
            <div className="douchage-history-toolbar">
              <div className="douchage-history-view" role="group" aria-label="Mode d'affichage de l'historique">
                <button type="button" className={historyView === 'lot' ? 'active' : ''} aria-pressed={historyView === 'lot'} onClick={() => setHistoryView('lot')}>Par lot <small>P · Q · S/M</small></button>
                <button type="button" className={historyView === 'coiffe' ? 'active' : ''} aria-pressed={historyView === 'coiffe'} onClick={() => setHistoryView('coiffe')}>Par pièce <small>Scans individuels</small></button>
              </div>
              <div className="douchage-period-shortcuts" aria-label="Période rapide">
                <button type="button" className={filters.period === 'all' ? 'active' : ''} aria-pressed={filters.period === 'all'} onClick={() => { const next = { ...filters, period: 'all', date: '' }; setFilters(next); setActiveFilters(next) }}>Toutes dates</button>
                <button type="button" className={filters.period === 'today' ? 'active' : ''} aria-pressed={filters.period === 'today'} onClick={() => { const next = { ...filters, period: 'today', date: tunisDateIso(0) }; setFilters(next); setActiveFilters(next) }}>Aujourd’hui</button>
                <button type="button" className={filters.period === 'yesterday' ? 'active' : ''} aria-pressed={filters.period === 'yesterday'} onClick={() => { const next = { ...filters, period: 'yesterday', date: tunisDateIso(-1) }; setFilters(next); setActiveFilters(next) }}>Hier</button>
                {historyView === 'lot' && <button type="button" className={filters.status === 'VIDE' ? 'active' : ''}
                  onClick={() => {
                    const next = { ...filters, period: '', status: 'VIDE' }
                    setFilters(next)
                    setActiveFilters(next)
                    setLotIdFilter('')
                  }}>Lots à 0 scan</button>}
              </div>
            </div>
            <form className="douchage-filters douchage-history-filters" role="search" onSubmit={event => { event.preventDefault(); setActiveFilters({ ...filters }) }}>
              <div className="douchage-history-filter-heading"><span className="douchage-filter-emblem"><HistoryFilterIcon name="filter" /></span><div><strong>Affiner les résultats</strong><span>Recherchez et filtrez les données selon vos critères</span></div></div>
              <label className="douchage-search-filter"><span className="douchage-filter-label"><HistoryFilterIcon name="search" />Recherche</span>
                <input className="form-input" type="search" value={filters.search} placeholder="Lot, contenant S/M, PN, pièce ou opérateur"
                  onChange={event => setFilters(previous => ({ ...previous, search: event.target.value }))} />
              </label>
              <label><span className="douchage-filter-label"><HistoryFilterIcon name="layers" />Référence</span><select className="form-select" value={filters.referenceId}
                onChange={event => {
                  const next = { ...filters, referenceId: event.target.value }
                  setFilters(next)
                  setActiveFilters(next)
                }}>
                <option value="">Toutes les références</option>
                {references.map(ref => <option key={ref.id} value={ref.id}>{ref.pnGalia}{ref.active ? '' : ' (archivée)'}</option>)}
              </select></label>
              <label><span className="douchage-filter-label"><HistoryFilterIcon name="user" />Opérateur</span><select className="form-select" value={filters.operator}
                onChange={event => {
                  const next = { ...filters, operator: event.target.value }
                  setFilters(next)
                  setActiveFilters(next)
                }}>
                <option value="">Tous les opérateurs</option>
                {lotOperators.map(operator => <option key={operator} value={operator}>{operator}</option>)}
              </select></label>
              <label><span className="douchage-filter-label"><HistoryFilterIcon name="folder" />Projet</span><select className="form-select" value={filters.project}
                onChange={event => {
                  const next = { ...filters, project: event.target.value }
                  setFilters(next)
                  setActiveFilters(next)
                }}>
                <option value="">Tous les projets</option>
                {lotProjects.map(project => <option key={project} value={project}>{project}</option>)}
              </select></label>
              <label><span className="douchage-filter-label"><HistoryFilterIcon name="calendar" />{historyView === 'lot' ? 'Date préparation' : 'Date scan'}</span><input type="date" className="form-input" value={filters.date}
                onChange={event => setFilters(previous => ({ ...previous, period: '', date: event.target.value }))} /></label>
              {historyView === 'lot' ? (
                <label><span className="douchage-filter-label"><HistoryFilterIcon name="result" />État</span><select className="form-select" value={filters.status}
                  onChange={event => setFilters(previous => ({ ...previous, status: event.target.value }))}>
                  <option value="">Tous les états</option><option value="VIDE">Lots à 0 scan</option><option value="TERMINE">Complet</option><option value="INCOMPLET">Incomplet</option><option value="EN_COURS">En cours</option>
                </select></label>
              ) : (
                <label><span className="douchage-filter-label"><HistoryFilterIcon name="result" />Résultat</span><select className="form-select" value={filters.resultat}
                  onChange={event => setFilters(previous => ({ ...previous, resultat: event.target.value }))}>
                  <option value="">Tous les résultats</option><option>OK</option><option>NOK</option><option>MELANGE</option>
                </select></label>
              )}
              <div className="douchage-filter-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}><HistoryFilterIcon name="search" />Afficher les résultats</button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => {
                  const cleared = { referenceId: '', project: '', operator: '', date: '', resultat: '', status: '', search: '', period: 'all' }
                  setFilters(cleared); setActiveFilters(cleared); setLotIdFilter('')
                }}><HistoryFilterIcon name="reset" />Réinitialiser</button>
              </div>
            </form>
            {historyView === 'lot' ? (
              <>
                <div className="douchage-history-kpis" aria-label="Résumé des lots">
                  <button type="button" className="douchage-kpi-card" aria-label="Afficher tous les lots"
                    onClick={() => {
                      const next = { ...filters, period: 'all', status: '', resultat: '', date: '', search: '' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Lots</span><strong>{lotHistory.total}</strong>
                  </button>
                  <button type="button" className="douchage-kpi-card complete" aria-label="Afficher les lots complets"
                    onClick={() => {
                      const next = { ...filters, period: '', status: 'TERMINE', resultat: '' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Complets · page actuelle</span><strong>{lotHistory.lots.filter(row => row.status === 'TERMINE' || row.complete).length}</strong>
                  </button>
                  <button type="button" className="douchage-kpi-card incomplete" aria-label="Afficher les lots incomplets"
                    onClick={() => {
                      const next = { ...filters, period: '', status: 'INCOMPLET', resultat: '' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Incomplets · page actuelle</span><strong>{lotHistory.lots.filter(row => row.status === 'INCOMPLET').length}</strong>
                  </button>
                  <button type="button" className="douchage-kpi-card ok" aria-label="Afficher les lots avec pièces OK"
                    onClick={() => {
                      const next = { ...filters, period: '', status: '', resultat: 'OK' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Pièces OK · page actuelle</span><strong>{lotHistory.lots.reduce((sum, row) => sum + Number(row.okCount || 0), 0)}</strong>
                  </button>
                </div>
                <div className="douchage-history-results"><strong>{lotHistory.total}</strong> lot(s) trouvé(s)</div>
                <div className="table-wrapper douchage-history-table"><table className="data-table">
                  <thead><tr><th>Lot</th><th>PN GALIA</th><th>Contenant S/M</th><th>Quantité Q</th><th>OK / NOK</th><th>Avancement</th><th>Opérateur</th><th>Contexte</th><th>Date préparation</th><th>État</th><th>Actions</th></tr></thead>
                  <tbody>{lotHistory.lots.map(row => {
                    const status = row.status || (row.complete ? 'TERMINE' : 'EN_COURS')
                    const statusLabel = status === 'TERMINE' ? 'COMPLET' : status === 'INCOMPLET' ? 'INCOMPLET' : 'EN COURS'
                    return <tr key={row.id} className={`douchage-history-row ${status === 'TERMINE' ? 'is-complete' : status === 'INCOMPLET' ? 'is-incomplete' : ''}`}>
                      <td><strong>#{row.id}</strong></td><td><span className="douchage-pn">{row.pnGalia}</span></td>
                      <td><span className="douchage-sm">{row.numeroContenant || 'Sans S/M'}</span></td>
                      <td><strong className="douchage-qty">Q{row.quantite}</strong></td>
                      <td><span className="douchage-count-ok">{row.okCount} OK</span><span className="douchage-count-nok">{row.nokCount} NOK</span><span className="douchage-count-melange">{row.melangeCount || 0} MÉLANGE</span></td>
                      <td><div className="douchage-row-progress"><strong>{row.avancement} / {row.quantite}</strong><progress max={row.quantite} value={row.avancement} /></div></td>
                      <td>{row.operateur}</td><td>{row.projet || '-'}<small>{row.ligne || 'Sans ligne'} · {row.version || 'Sans version'}</small></td>
                      <td>{displayDate(row.createdAt)}</td>
                      <td><span className={`douchage-state ${status === 'TERMINE' ? 'complete' : status === 'INCOMPLET' ? 'incomplete' : 'current'}`}>{statusLabel}</span></td>
                      <td><div className="douchage-row-actions">
                        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => { setLotIdFilter(String(row.id)); setHistoryView('coiffe') }}>Voir les coiffes</button>
                        {superAdministrator &&
                          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => deleteCompleteLot(row)}>Supprimer</button>}
                        {(status === 'TERMINE' || row.complete) && row.operateur === user?.matricule &&
                          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => showValidation(row.id)}>Étiquette A5</button>}
                        {administrator && status !== 'TERMINE' && row.okCount === 0 && row.nokCount === 0 && row.melangeCount === 0 && <>
                          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => editEmptyLot(row)}>Modifier</button>
                          {!superAdministrator && null}
                        </>}
                      </div></td>
                    </tr>
                  })}
                  {!lotHistory.lots.length && <tr><td colSpan={11}><div className="douchage-history-empty" role="status"><span aria-hidden="true">⌕</span><strong>Aucun lot trouvé</strong><p>Essayez une autre période ou retirez certains critères de recherche.</p><button type="button" className="btn btn-outline" onClick={() => { const next = { referenceId: '', project: '', operator: '', date: '', resultat: '', status: '', search: '', period: 'all' }; setFilters(next); setActiveFilters(next); setLotIdFilter('') }}>Effacer les filtres</button></div></td></tr>}</tbody>
                </table></div>
                <Pagination page={lotHistory.page} totalPages={lotHistory.totalPages} total={lotHistory.total} limit={50}
                  onPage={page => action(async () => setLotHistory(await douchageApi.lotHistory({
                    referenceId: activeFilters.referenceId || undefined, date: activeFilters.date || undefined,
                    resultat: activeFilters.resultat || undefined, status: activeFilters.status || undefined,
                    operator: activeFilters.operator || undefined,
                    project: activeFilters.project || undefined,
                    search: activeFilters.search || undefined, page,
                  })))} />
              </>
            ) : (
              <>
                {lotIdFilter && <div className="douchage-lot-filter"><strong>Filtre actif : Lot #{lotIdFilter}</strong>
                  <button type="button" className="btn btn-outline" onClick={() => setLotIdFilter('')}>Afficher tous les lots</button></div>}
                <div className="douchage-history-results"><strong>{history.total}</strong> coiffe(s) / scan(s) trouvé(s)</div>
                <div className="table-wrapper douchage-history-table"><table className="data-table">
                  <thead><tr><th>Lot</th><th>Contenant S/M</th><th>PN GALIA</th><th>Pièce / Scan brut</th><th>Résultat</th><th>Date du scan</th><th>Date pièce</th><th>Opérateur</th><th>Actions</th></tr></thead>
                  <tbody>{history.scans.map(row => <tr key={row.id} className={row.resultat === 'NOK' ? 'is-nok' : row.resultat === 'MELANGE' ? 'is-melange' : ''}>
                    <td><strong>#{row.lotId}</strong></td><td><span className="douchage-sm">{row.numeroContenant || 'Sans S/M'}</span></td>
                    <td><span className="douchage-pn">{row.pnGalia}</span></td><td><code className="douchage-scan-code">{row.scanBrut}</code></td>
                    <td><span className={`douchage-badge ${row.resultat.toLowerCase()}`}>{row.resultat}</span></td>
                    <td>{displayDate(row.dateScan)}</td><td>{displayDate(row.datePiece)}</td><td>{row.operateur}</td>
                    <td>{row.operateur === user?.matricule && <button className="btn btn-outline" disabled={busy} onClick={() => showValidation(row.lotId)}>Étiquette A5</button>}</td>
                  </tr>)}
                  {!history.scans.length && <tr><td colSpan={9}><div className="douchage-history-empty" role="status"><span aria-hidden="true">⌕</span><strong>Aucun scan trouvé</strong><p>Vérifiez le code recherché ou élargissez la période.</p><button type="button" className="btn btn-outline" onClick={() => { const next = { referenceId: '', project: '', operator: '', date: '', resultat: '', status: '', search: '', period: 'all' }; setFilters(next); setActiveFilters(next); setLotIdFilter('') }}>Effacer les filtres</button></div></td></tr>}</tbody>
                </table></div>
                <Pagination page={history.page} totalPages={history.totalPages} total={history.total} limit={50}
                  onPage={page => action(async () => setHistory(await douchageApi.history({
                    referenceId: activeFilters.referenceId || undefined, date: activeFilters.date || undefined,
                    resultat: activeFilters.resultat || undefined, search: activeFilters.search || undefined,
                    lotId: lotIdFilter || undefined, page,
                  })))} />
              </>
            )}
          </section>
        )}
        {viewMode === 'douchage' && tab === 'comparison' && <DouchageComparison />}
        {viewMode === 'douchage' && tab === 'reporting' && (
          <section className="card douchage-panel douchage-reporting-panel">
            <div className="douchage-history-heading">
              <div><h3>Reporting de douchage</h3><p>Analyse des scans par projet, jour, mois, shift et opérateur.</p></div>
              <button type="button" className="btn btn-primary" disabled={busy || reportLoading || !reporting} onClick={exportPpt}>Télécharger le rapport PPT</button>
            </div>
            <form className="douchage-filters douchage-reporting-filters" onSubmit={event => { event.preventDefault(); setActiveReportFilters({ ...reportFilters }) }}>
              <label>Projet<select className="form-select" value={reportFilters.project}
                onChange={event => setReportFilters(previous => ({ ...previous, project: event.target.value }))}>
                <option value="">Tous les projets</option>
                {lotProjects.map(project => <option key={project} value={project}>{project}</option>)}
              </select></label>
              <label>Référence<select className="form-select" value={reportFilters.referenceId}
                onChange={event => setReportFilters(previous => ({ ...previous, referenceId: event.target.value }))}>
                <option value="">Toutes les références</option>
                {references.map(ref => <option key={ref.id} value={ref.id}>{ref.pnGalia}{ref.active ? '' : ' (archivée)'}</option>)}
              </select></label>
              <label>Jour<input type="date" className="form-input" value={reportFilters.date}
                onChange={event => setReportFilters(previous => ({ ...previous, date: event.target.value, month: '' }))} /></label>
              <label>Mois<input type="month" className="form-input" value={reportFilters.month}
                onChange={event => setReportFilters(previous => ({ ...previous, month: event.target.value, date: '' }))} /></label>
              <div className="douchage-filter-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>Générer</button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => {
                  const cleared = emptyReportFilters()
                  setReportFilters(cleared); setActiveReportFilters(cleared)
                }}>Toutes les données</button>
              </div>
            </form>
            <p><strong>Filtres appliqués :</strong> {activeReportFilters.project || 'Tous les projets'} · {references.find(ref => String(ref.id) === activeReportFilters.referenceId)?.pnGalia || 'Toutes les références'} · {activeReportFilters.date || activeReportFilters.month || 'Toutes les dates'}</p>
            <p>Les résultats sont regroupés selon la date et l’heure du scan. Les lots sont comptés selon leur date de création et leur état actuel. Un même lot peut avoir des scans sur plusieurs jours.</p>
            <p>Les anomalies correspondent aux scans NOK et MÉLANGE enregistrés, pas aux erreurs techniques ni nécessairement à des pièces uniques. Shifts : matin 06h–14h, après-midi 14h–22h, nuit 22h–06h (date civile du scan).</p>
            {reportError && <p role="alert">{reportError}</p>}
            {reporting ? (
              <>
                <div className="douchage-history-kpis douchage-reporting-kpis">
                  <article><span>Lots créés</span><strong>{reporting.lots}</strong></article>
                  <article className="complete"><span>Complets</span><strong>{reporting.completeLots}</strong></article>
                  <article className="incomplete"><span>Incomplets</span><strong>{reporting.incompleteLots}</strong></article>
                  <article className="ok"><span>En cours</span><strong>{reporting.currentLots}</strong></article>
                </div>
                <div className="douchage-reporting-grid">
                  <article className="douchage-reporting-card">
                    <h4>Résultat des scans</h4>
                    <div className="douchage-reporting-results">
                      <div className="ok"><span>OK</span><strong>{reporting.okCount}</strong></div>
                      <div className="nok"><span>NOK</span><strong>{reporting.nokCount}</strong></div>
                      <div className="melange"><span>MÉLANGE</span><strong>{reporting.melangeCount}</strong></div>
                    </div>
                  </article>
                  <article className="douchage-reporting-card">
                    <h4>Scans contrôlés</h4>
                    <strong className="douchage-reporting-total">{reporting.scans}</strong>
                    <p>Taux d’anomalies : {reportPercent(reporting.nokCount + reporting.melangeCount, reporting.scans)} des scans.</p>
                  </article>
                </div>
                <ReportingTable title="Analyse par projet" label="Projet" rows={reporting.projects} />
                <ReportingTable title="Analyse par jour" label="Jour du scan" rows={reporting.days} />
                <ReportingTable title="Analyse par mois" label="Mois du scan" rows={reporting.months} />
                <ReportingTable title="Analyse par shift" label="Shift du scan" rows={reporting.shifts} />
                <ReportingTable title="Résultats par opérateur" label="Opérateur du scan" rows={reporting.operators} />
                <div className="douchage-reporting-card douchage-reporting-top">
                  <h4>PN GALIA avec le plus d’anomalies</h4>
                  <div className="table-wrapper douchage-history-table">
                    <table className="data-table">
                      <thead><tr><th>PN GALIA</th><th>Lots</th><th>OK</th><th>NOK</th><th>MÉLANGE</th></tr></thead>
                      <tbody>{reporting.topPn?.map(row => <tr key={row.pnGalia}>
                        <td><span className="douchage-pn">{row.pnGalia}</span></td><td>{row.lots}</td>
                        <td><span className="douchage-count-ok">{row.okCount}</span></td>
                        <td><span className="douchage-count-nok">{row.nokCount}</span></td>
                        <td><span className="douchage-count-melange">{row.melangeCount}</span></td>
                      </tr>)}
                      {!reporting.topPn?.length && <tr><td colSpan={5}>Aucune anomalie pour ces filtres.</td></tr>}</tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : reportLoading ? <p role="status">Chargement du reporting…</p> : null}
          </section>
        )}
        {viewMode === 'douchage' && tab === 'printing' && (
          <section className="card douchage-panel douchage-printing-panel">
            <div className="douchage-history-heading">
              <div>
                <h3>Printer management</h3>
                <p>Configuration des imprimantes, historique des envois réseau et réimpression.</p>
              </div>
              <span className="douchage-print-mode">Réseau local</span>
            </div>
            <div className="douchage-actions" role="group" aria-label="Sections de gestion des imprimantes">
              <button type="button" className={`btn ${printerView === 'management' ? 'btn-primary' : 'btn-outline'}`}
                disabled={busy} aria-pressed={printerView === 'management'} onClick={() => setPrinterView('management')}>Gestion des imprimantes</button>
              <button type="button" className={`btn ${printerView === 'history' ? 'btn-primary' : 'btn-outline'}`}
                disabled={busy} aria-pressed={printerView === 'history'} onClick={() => setPrinterView('history')}>Historique des impressions</button>
            </div>
            {printerView === 'management' ? (
              <div className="douchage-printer-grid">
                {printers.map(printer => (
                  <article key={printer.code} className="douchage-printer-card">
                    <header>
                      <div>
                        <span className="douchage-printer-model">{printer.model === 'ZEBRA_ZD421' ? 'Zebra ZD 421' : 'Kyocera 1060'}</span>
                        <h4>{printer.name}</h4>
                      </div>
                      <span className={`douchage-printer-status ${printer.enabled && printer.ipAddress ? 'ready' : 'off'}`}>
                        {printer.enabled && printer.ipAddress ? 'PRÊTE' : 'NON CONFIGURÉE'}
                      </span>
                    </header>
                    <label>Adresse IP
                      <input className="form-input" value={printer.ipAddress || ''} inputMode="numeric"
                        placeholder="192.168.1.100" maxLength={15}
                        onChange={event => setPrinters(previous => previous.map(row =>
                          row.code === printer.code ? { ...row, ipAddress: event.target.value } : row))} />
                    </label>
                    <label>Nom affiché
                      <input className="form-input" value={printer.name} maxLength={100}
                        onChange={event => setPrinters(previous => previous.map(row =>
                          row.code === printer.code ? { ...row, name: event.target.value } : row))} />
                    </label>
                    <div className="douchage-printer-options">
                      <label><input type="checkbox" checked={printer.enabled}
                        onChange={event => setPrinters(previous => previous.map(row =>
                          row.code === printer.code ? { ...row, enabled: event.target.checked } : row))} />
                        Imprimante activée
                      </label>
                      <label><input type="radio" name="default-printer" checked={printer.defaultPrinter}
                        onChange={() => setPrinters(previous => previous.map(row => ({
                          ...row, defaultPrinter: row.code === printer.code,
                        })))} />
                        Par défaut
                      </label>
                    </div>
                    <footer>
                      <button type="button" className="btn btn-primary" disabled={busy || !administrator}
                        onClick={() => savePrinter(printer)}>Enregistrer</button>
                      <button type="button" className="btn btn-outline"
                        disabled={busy || !printer.enabled || !printer.ipAddress}
                        onClick={() => testPrinter(printer.id)}>Tester l'imprimante</button>
                    </footer>
                  </article>
                ))}
                {!printers.length && <p role="status">Chargement des imprimantes…</p>}
              </div>
            ) : (
              <DouchagePrintHistory canWrite={canWrite} user={user} onPrintingChange={setBusy} />
            )}
          </section>
        )}
      </div>
      {canWrite && tab === 'scan' && showLotSetup && (
        <DouchageLotSetup current={lot} submitting={busy} error={error}
          onClose={() => resetDouchageView({ clearLot: false })} onConfirm={startLot} onHelp={() => setShowGuide(true)} />
      )}
      {editingLot && <div className="delibera-setup-overlay">
        <form className="delibera-setup douchage-lot-setup" role="dialog" aria-modal="true"
          aria-labelledby="edit-empty-lot-title" onSubmit={saveEmptyLot}>
          <header><h3 id="edit-empty-lot-title">Modifier le lot vide #{editingLot.id}</h3></header>
          <p>Le lot sera mis en incomplet : son opérateur devra le reprendre avant de scanner.</p>
          <div className="delibera-setup__fields">
            <label>PN GALIA<input className="form-input" required maxLength={128} value={editingLot.pnGalia}
              onChange={event => setEditingLot({ ...editingLot, pnGalia: event.target.value })} /></label>
            <label>Quantité<input className="form-input" type="number" required min="1" max="2147483647" value={editingLot.quantite}
              onChange={event => setEditingLot({ ...editingLot, quantite: event.target.value })} /></label>
            <label>Contenant S/M<input className="form-input" required maxLength={128} value={editingLot.numeroContenant || ''}
              onChange={event => setEditingLot({ ...editingLot, numeroContenant: event.target.value })} /></label>
            <label>Projet<input className="form-input" required maxLength={30} value={editingLot.projet || ''}
              onChange={event => setEditingLot({ ...editingLot, projet: event.target.value })} /></label>
            <label>Ligne<input className="form-input" maxLength={128} value={editingLot.ligne || ''}
              onChange={event => setEditingLot({ ...editingLot, ligne: event.target.value })} /></label>
            <label>Version<input className="form-input" maxLength={128} value={editingLot.version || ''}
              onChange={event => setEditingLot({ ...editingLot, version: event.target.value })} /></label>
            {error && <div className="douchage-error" role="alert">{error}</div>}
          </div>
          <footer>
            <button type="button" disabled={busy} onClick={() => { setEditingLot(null); setError('') }}>Annuler</button>
            <button type="submit" disabled={busy}>Enregistrer</button>
          </footer>
        </form>
      </div>}
      {showGuide && <DouchageGuide onClose={() => setShowGuide(false)} />}
      {validation && <DouchageValidation validation={validation} onClose={() => resetDouchageView()}
        onNext={tab === 'scan' && canWrite ? () => resetDouchageView({ openPreparation: true }) : undefined}
        onDirectPrint={tab === 'scan' && canWrite ? directPrintLot : undefined} />}
      {nokAlert && <DouchageNokAlert alert={nokAlert} onAcknowledge={() => {
        setNokAlert(null)
        setScan('')
        autoAttempt.current = null
      }} onContinue={confirmDuplicate} onCancel={() => {
        setNokAlert(null)
        setScan('')
        autoAttempt.current = null
      }} />}
      {incompleteAlert && <DouchageIncompleteAlert lot={incompleteAlert} busy={busy}
        onConfirm={markLotIncomplete} onCancel={() => resetDouchageView({ clearLot: false })} />}
      {resumeLotAlert && <DouchageResumeLotAlert lot={resumeLotAlert} busy={busy}
        onContinue={continueResumeLot} onCancel={() => resetDouchageView({ clearLot: false })} />}
    </div>
  )
}
