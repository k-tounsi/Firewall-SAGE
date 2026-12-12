import { useEffect, useRef, useState } from 'react'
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
import './ControleDouchage.css'

const emptyReference = { id: null, pnGalia: '', quantite: 22 }
const errorMessage = error => error.response?.data?.error || error.message || "L'opération a échoué."
const displayDate = value => value ? value.slice(0, 10).split('-').reverse().join('/') + (value.length > 10 ? ' ' + value.slice(11, 19) : '') : 'Absente / invalide'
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
  const [tab, setTab] = useState('scan')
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
  const [referenceForm, setReferenceForm] = useState(emptyReference)
  const [files, setFiles] = useState([])
  const [filename, setFilename] = useState('')
  const [file, setFile] = useState(null)
  const [report, setReport] = useState(null)
  const [filters, setFilters] = useState({ referenceId: '', project: '', date: '', resultat: '', status: '', search: '', period: 'all' })
  const [activeFilters, setActiveFilters] = useState({ referenceId: '', project: '', date: '', resultat: '', status: '', search: '', period: 'all' })
  const [lotProjects, setLotProjects] = useState([])
  const [history, setHistory] = useState({ scans: [], total: 0, page: 1, totalPages: 1 })
  const [lotHistory, setLotHistory] = useState({ lots: [], total: 0, page: 1, totalPages: 1 })
  const [editingLot, setEditingLot] = useState(null)
  const [reporting, setReporting] = useState(null)
  const [printers, setPrinters] = useState([])
  const [historyView, setHistoryView] = useState('coiffe')
  const [printerView, setPrinterView] = useState('management')
  const [lotIdFilter, setLotIdFilter] = useState('')
  const piece = useRef(null)
  const audio = useRef(null)
  const inFlight = useRef(false)
  const autoAttempt = useRef(null)
  const activeReferences = references.filter(ref => ref.active)
  const administrator = ['ADMIN', 'SUPERADMIN'].includes(user?.role?.toUpperCase())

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
    if (tab !== 'history') return
    let alive = true
    douchageApi.lotProjects().then(rows => { if (alive) setLotProjects(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [tab, historyView])

  useEffect(() => {
    if (tab !== 'history') return
    let alive = true
    const params = {
      referenceId: activeFilters.referenceId || undefined,
      project: activeFilters.project || undefined,
      date: activeFilters.date || undefined,
      resultat: activeFilters.resultat || undefined,
      status: activeFilters.status || undefined,
      search: activeFilters.search || undefined,
    }
    if (historyView === 'lot') {
      douchageApi.lotHistory({ ...params, page: 1 }).then(data => { if (alive) setLotHistory(data) })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    } else {
      douchageApi.history({ ...params, lotId: lotIdFilter || undefined, page: 1 })
        .then(data => { if (alive) setHistory(data) })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    }
    return () => { alive = false }
  }, [tab, activeFilters, historyView, lotIdFilter])

  useEffect(() => {
    if (tab !== 'reporting') return
    let alive = true
    douchageApi.reporting({
      referenceId: activeFilters.referenceId || undefined,
      date: activeFilters.date || undefined,
    }).then(data => { if (alive) setReporting(data) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [tab, activeFilters.referenceId, activeFilters.date])

  useEffect(() => {
    if (tab !== 'printing') return
    let alive = true
    douchageApi.printers()
      .then(rows => { if (alive) setPrinters(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [tab])

  useEffect(() => {
    if (tab !== 'admin') return
    let alive = true
    douchageApi.files().then(rows => { if (alive) setFiles(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [tab])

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

  async function saveReference(event) {
    event.preventDefault()
    await action(async () => {
      await douchageApi.saveReference(referenceForm.id, { pnGalia: referenceForm.pnGalia, quantite: Number(referenceForm.quantite) })
      await loadReferences()
      setReferenceForm(emptyReference)
      setNotice('Référence enregistrée.')
    })
  }

  async function deleteReference(ref) {
    if (!window.confirm(`Supprimer ${ref.pnGalia} de la sélection ? Son historique sera conservé.`)) return
    await action(async () => {
      await douchageApi.deleteReference(ref.id)
      if (lot?.referenceId === ref.id) { setLot(null); setResult(null); setScan('') }
      await loadReferences()
      setNotice('Référence supprimée de la sélection ; historique conservé.')
    })
  }

  async function importExcel(event) {
    event.preventDefault()
    await action(async () => {
      setReport(await douchageApi.importExcel(file, filename))
      await loadReferences()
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
      const blob = await douchageApi.exportPpt({
        referenceId: activeFilters.referenceId || undefined,
        date: activeFilters.date || undefined,
      })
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
    if (!window.confirm(`Archiver le lot vide #${row.id} (${row.numeroContenant || 'sans S/M'}) ? Sa trace sera conservée.`)) return
    await action(async () => {
      await douchageApi.archiveEmptyLot(row.id, lotExpectation(row))
      setNotice(`Lot #${row.id} archivé ; sa trace est conservée.`)
      await refreshLotHistory()
    })
  }

  async function savePrinter(printer) {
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
          <button type="button" className="btn btn-primary"
            onClick={() => window.open('/controle-douchage/pda', '_blank', 'noopener,noreferrer')}>
            Version PDA Zebra
          </button>
          <a className="btn btn-outline"
            href="https://github.com/w-boujlida/Ghassen-211026/releases/download/douchage-pda-apk/Douchage-Zebra-MC330L.apk"
            download>
            Télécharger APK Zebra
          </a>
        </div>
      </div>
      <div className="content">
        <nav className="douchage-tabs" aria-label="Contrôle de douchage">
          {[['scan', 'Douchage'], ['history', 'Historique'], ['reporting', 'Reporting'], ['printing', 'Printer management'], ['admin', 'Références / Import']].map(([key, label]) => (
            <button key={key} className={`btn ${tab === key ? 'btn-primary' : 'btn-outline'}`}
              disabled={busy} aria-pressed={tab === key} onClick={() => { setTab(key); setEditingLot(null); setPrinterView('management'); setError(''); setNotice('') }}>{label}</button>
          ))}
        </nav>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {notice && <div className="douchage-notice" role="status">{notice}</div>}
        {!canWrite && <p className="douchage-notice">Accès en lecture seule. Le douchage et la modification des références sont désactivés.</p>}
        {tab === 'scan' && (
          <>
          <DouchageSteps activeStep={showLotSetup || !lot ? 1 : lot.avancement < lot.quantite ? 2 : 3} autoScan={autoScan} />
          <div className="douchage-grid">
            <section className="card douchage-panel">
              <p className="douchage-next-action" role="status">{!lot
                ? '→ Préparez la GALIA du carton dans la popup'
                : lot.avancement < lot.quantite ? '→ Scannez maintenant les pièces une par une'
                : '→ Lot terminé : préparez le lot suivant'}</p>
              <h3>{lot ? 'Lot préparé' : 'Avant de doucher'}</h3>
              <p>Opérateur connecté : <strong>{user?.fullName || user?.matricule}</strong> ({user?.matricule})</p>
              {lot ? <p><strong>{lot.projet} / {lot.ligne || 'Sans ligne'} / {lot.version || 'Sans version'}</strong><br />{lot.pnGalia}</p>
                : <p>Scannez P... pour détecter le projet, la ligne et la version, puis Q... et le numéro du contenant S/M (S...). Une reprise conserve sa quantité.</p>}
              {lot && <p>Contenant S/M : <strong>{lot.numeroContenant || 'Ancien lot sans S/M'}</strong></p>}
              <p>Quantité attendue : <strong>{lot?.quantite ?? '-'}</strong></p>
              <button className="btn btn-primary" disabled={busy || !canWrite} onClick={() => { setError(''); setShowLotSetup(true) }}>
                {lot && lot.avancement >= lot.quantite ? 'Préparer le lot suivant' : lot ? 'Changer / reprendre le lot' : 'Préparer le lot'}
              </button>
              {lot && lot.avancement === lot.quantite && <button className="btn btn-outline" disabled={busy}
                onClick={() => showValidation(lot.id)}>Étiquette de validation A5</button>}
              {lot && lot.avancement < lot.quantite && <button type="button" className="btn btn-danger"
                disabled={busy || !canWrite} onClick={() => setIncompleteAlert(lot)}>Mettre ce lot incomplet</button>}
              {!activeReferences.length && <p>Un PN reconnu dans Projets peut créer sa référence automatiquement. L'import Excel reste disponible.</p>}
            </section>
            <section className="card douchage-panel">
              <h3>{lot ? `Lot #${lot.id} — ${lot.pnGalia}` : 'Scanner les pièces'}</h3>
              <div className="douchage-counter" aria-live="polite">{lot?.avancement ?? 0} / {lot?.quantite ?? '-'}</div>
              <progress max={lot?.quantite || 1} value={lot?.avancement || 0} aria-label="Avancement du lot" />
              <form onSubmit={scanPiece}>
                <label className="douchage-auto-scan">
                  <input type="checkbox" checked={autoScan} disabled={busy || !canWrite}
                    onChange={event => setAutoScan(event.target.checked)} />
                  Validation automatique (douchette)
                </label>
                <label htmlFor="douchage-piece">{autoScan ? 'Scanner une pièce — sans Entrée' : 'Scanner une pièce puis Entrée'}</label>
                <input id="douchage-piece" ref={piece} className="form-input" value={scan} required maxLength={512}
                  disabled={!canWrite || showLotSetup || Boolean(nokAlert) || Boolean(incompleteAlert) || Boolean(resumeLotAlert) || !lot || lot.avancement >= lot.quantite} readOnly={busy}
                  autoComplete="off" spellCheck={false} onChange={event => {
                    autoAttempt.current = null
                    setScan(event.target.value)
                  }} />
                <button className="btn btn-primary" disabled={busy || !canWrite || showLotSetup || Boolean(nokAlert) || !lot || lot.avancement >= lot.quantite}>Valider</button>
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
        {tab === 'history' && (
          <section className="card douchage-panel douchage-history-panel">
            <div className="douchage-history-heading">
              <div><h3>Historique de douchage</h3><p>Retrouvez un carton, une coiffe ou une pièce avec P, Q, S/M.</p></div>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={exportExcel}>Exporter Excel</button>
            </div>
            <div className="douchage-history-toolbar">
              <div className="douchage-history-view" role="group" aria-label="Mode d'affichage de l'historique">
                <button type="button" aria-label="Par lot P / Q / S/M" className={historyView === 'lot' ? 'active' : ''} aria-pressed={historyView === 'lot'} onClick={() => setHistoryView('lot')}>📦 Par lot P / Q / S/M</button>
                <button type="button" aria-label="Par coiffe / pièce" className={historyView === 'coiffe' ? 'active' : ''} aria-pressed={historyView === 'coiffe'} onClick={() => setHistoryView('coiffe')}>🧵 Par coiffe / pièce</button>
              </div>
              <div className="douchage-period-shortcuts" aria-label="Période rapide">
                <button type="button" className={filters.period === 'all' ? 'active' : ''} onClick={() => setFilters(previous => ({ ...previous, period: 'all', date: '' }))}>Toutes dates</button>
                <button type="button" className={filters.period === 'today' ? 'active' : ''} onClick={() => setFilters(previous => ({ ...previous, period: 'today', date: tunisDateIso(0) }))}>Aujourd'hui</button>
                <button type="button" className={filters.period === 'yesterday' ? 'active' : ''} onClick={() => setFilters(previous => ({ ...previous, period: 'yesterday', date: tunisDateIso(-1) }))}>Hier</button>
                {historyView === 'lot' && <button type="button" className={filters.status === 'VIDE' ? 'active' : ''}
                  onClick={() => {
                    const next = { ...filters, period: '', status: 'VIDE' }
                    setFilters(next)
                    setActiveFilters(next)
                    setLotIdFilter('')
                  }}>Lots à 0 scan</button>}
              </div>
            </div>
            <form className="douchage-filters douchage-history-filters" onSubmit={event => { event.preventDefault(); setActiveFilters({ ...filters }) }}>
              <label className="douchage-search-filter">Recherche
                <input className="form-input" value={filters.search} placeholder="P..., Lot #, S/M, opérateur, pièce..."
                  onChange={event => setFilters(previous => ({ ...previous, search: event.target.value }))} />
              </label>
              <label>Référence<select className="form-select" value={filters.referenceId}
                onChange={event => {
                  const next = { ...filters, referenceId: event.target.value }
                  setFilters(next)
                  setActiveFilters(next)
                }}>
                <option value="">Toutes les références</option>
                {references.map(ref => <option key={ref.id} value={ref.id}>{ref.pnGalia}{ref.active ? '' : ' (archivée)'}</option>)}
              </select></label>
              <label>Projet<select className="form-select" value={filters.project}
                onChange={event => {
                  const next = { ...filters, project: event.target.value }
                  setFilters(next)
                  setActiveFilters(next)
                }}>
                <option value="">Tous les projets</option>
                {lotProjects.map(project => <option key={project} value={project}>{project}</option>)}
              </select></label>
              <label>{historyView === 'lot' ? 'Date préparation' : 'Date scan'}<input type="date" className="form-input" value={filters.date}
                onChange={event => setFilters(previous => ({ ...previous, period: '', date: event.target.value }))} /></label>
              {historyView === 'lot' ? (
                <label>État<select className="form-select" value={filters.status}
                  onChange={event => setFilters(previous => ({ ...previous, status: event.target.value }))}>
                  <option value="">Tous les états</option><option value="VIDE">Lots à 0 scan</option><option value="TERMINE">Complet</option><option value="INCOMPLET">Incomplet</option><option value="EN_COURS">En cours</option>
                </select></label>
              ) : (
                <label>Résultat<select className="form-select" value={filters.resultat}
                  onChange={event => setFilters(previous => ({ ...previous, resultat: event.target.value }))}>
                  <option value="">Tous les résultats</option><option>OK</option><option>NOK</option><option>MELANGE</option>
                </select></label>
              )}
              <div className="douchage-filter-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>Rechercher</button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => {
                  const cleared = { referenceId: '', project: '', date: '', resultat: '', status: '', search: '', period: 'all' }
                  setFilters(cleared); setActiveFilters(cleared); setLotIdFilter('')
                }}>Réinitialiser</button>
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
                    <span>Complets</span><strong>{lotHistory.lots.filter(row => row.status === 'TERMINE' || row.complete).length}</strong>
                  </button>
                  <button type="button" className="douchage-kpi-card incomplete" aria-label="Afficher les lots incomplets"
                    onClick={() => {
                      const next = { ...filters, period: '', status: 'INCOMPLET', resultat: '' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Incomplets</span><strong>{lotHistory.lots.filter(row => row.status === 'INCOMPLET').length}</strong>
                  </button>
                  <button type="button" className="douchage-kpi-card ok" aria-label="Afficher les lots avec pièces OK"
                    onClick={() => {
                      const next = { ...filters, period: '', status: '', resultat: 'OK' }
                      setFilters(next); setActiveFilters(next); setLotIdFilter('')
                    }}>
                    <span>Pièces OK</span><strong>{lotHistory.lots.reduce((sum, row) => sum + Number(row.okCount || 0), 0)}</strong>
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
                        {(status === 'TERMINE' || row.complete) && row.operateur === user?.matricule &&
                          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => showValidation(row.id)}>Étiquette A5</button>}
                        {administrator && status !== 'TERMINE' && row.okCount === 0 && row.nokCount === 0 && row.melangeCount === 0 && <>
                          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => editEmptyLot(row)}>Modifier</button>
                          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => archiveEmptyLot(row)}>Archiver</button>
                        </>}
                      </div></td>
                    </tr>
                  })}
                  {!lotHistory.lots.length && <tr><td colSpan={11}>Aucun lot ne correspond aux filtres.</td></tr>}</tbody>
                </table></div>
                <Pagination page={lotHistory.page} totalPages={lotHistory.totalPages} total={lotHistory.total} limit={50}
                  onPage={page => action(async () => setLotHistory(await douchageApi.lotHistory({
                    referenceId: activeFilters.referenceId || undefined, date: activeFilters.date || undefined,
                    resultat: activeFilters.resultat || undefined, status: activeFilters.status || undefined,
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
                  {!history.scans.length && <tr><td colSpan={9}>Aucune coiffe ne correspond aux filtres.</td></tr>}</tbody>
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
        {tab === 'reporting' && (
          <section className="card douchage-panel douchage-reporting-panel">
            <div className="douchage-history-heading">
              <div><h3>Reporting de douchage</h3><p>Rapport détaillé des lots, pièces OK, NOK et MÉLANGE.</p></div>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={exportPpt}>Télécharger le rapport PPT</button>
            </div>
            <form className="douchage-filters douchage-reporting-filters" onSubmit={event => { event.preventDefault(); setActiveFilters({ ...filters }) }}>
              <label>Référence<select className="form-select" value={filters.referenceId}
                onChange={event => setFilters(previous => ({ ...previous, referenceId: event.target.value }))}>
                <option value="">Toutes les références</option>
                {references.map(ref => <option key={ref.id} value={ref.id}>{ref.pnGalia}{ref.active ? '' : ' (archivée)'}</option>)}
              </select></label>
              <label>Date du rapport<input type="date" className="form-input" value={filters.date}
                onChange={event => setFilters(previous => ({ ...previous, date: event.target.value }))} /></label>
              <div className="douchage-filter-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>Générer</button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => {
                  const cleared = { ...filters, referenceId: '', date: '', period: 'all' }
                  setFilters(cleared); setActiveFilters(cleared)
                }}>Toutes les données</button>
              </div>
            </form>
            {reporting ? (
              <>
                <div className="douchage-history-kpis douchage-reporting-kpis">
                  <article><span>Lots</span><strong>{reporting.lots}</strong></article>
                  <article className="complete"><span>Complets</span><strong>{reporting.completeLots}</strong></article>
                  <article className="incomplete"><span>Incomplets</span><strong>{reporting.incompleteLots}</strong></article>
                  <article className="ok"><span>En cours</span><strong>{reporting.currentLots}</strong></article>
                </div>
                <div className="douchage-reporting-grid">
                  <article className="douchage-reporting-card">
                    <h4>Résultat des pièces</h4>
                    <div className="douchage-reporting-results">
                      <div className="ok"><span>OK</span><strong>{reporting.okCount}</strong></div>
                      <div className="nok"><span>NOK</span><strong>{reporting.nokCount}</strong></div>
                      <div className="melange"><span>MÉLANGE</span><strong>{reporting.melangeCount}</strong></div>
                    </div>
                  </article>
                  <article className="douchage-reporting-card">
                    <h4>Scans contrôlés</h4>
                    <strong className="douchage-reporting-total">{reporting.scans}</strong>
                    <p>Pièces enregistrées avec le résultat OK, NOK ou MÉLANGE.</p>
                  </article>
                </div>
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
            ) : <p role="status">Chargement du reporting…</p>}
          </section>
        )}
        {tab === 'printing' && (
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
                      <button type="button" className="btn btn-primary" disabled={busy}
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
        {tab === 'admin' && (
          <>
            {canWrite && <div className="douchage-grid">
              <section className="card douchage-panel">
                <h3>Importer les références Excel</h3>
                <form onSubmit={importExcel}>
                  <label htmlFor="douchage-filename">Fichier déposé dans le dossier import</label>
                  <select id="douchage-filename" className="form-select" value={filename} disabled={busy} onChange={event => setFilename(event.target.value)}>
                    <option value="">Choisir un fichier</option>{files.map(name => <option key={name}>{name}</option>)}
                  </select>
                  <label htmlFor="douchage-file">Ou téléverser le classeur (.xlsx, 20 Mo maximum)</label>
                  <input id="douchage-file" type="file" accept=".xlsx" disabled={busy} onChange={event => setFile(event.target.files[0] || null)} />
                  <button className="btn btn-primary" disabled={busy || (!file && !filename)}>Importer l'Excel</button>
                </form>
                {report && <div className="douchage-notice">
                  <p>{report.ajoutees} ajoutées, {report.doublons} doublons, {report.ignorees} feuilles ignorées.</p>
                  {!report.ajoutees && <p>Aucune nouvelle référence importée. Vérifiez B2 et B3.</p>}
                  <ul>{report.avertissements.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
                </div>}
              </section>
              <section className="card douchage-panel">
                <h3>{referenceForm.id ? 'Modifier une référence' : 'Ajouter une référence'}</h3>
                <form onSubmit={saveReference}>
                  <label htmlFor="douchage-pn">PN GALIA</label>
                  <input id="douchage-pn" className="form-input" required pattern="[Pp][A-Za-z0-9]{12,127}" maxLength={128} disabled={busy}
                    placeholder="P112584523R02" value={referenceForm.pnGalia} onChange={event => setReferenceForm(previous => ({ ...previous, pnGalia: event.target.value }))} />
                  <label htmlFor="douchage-quantity">Quantité indicative de la référence</label>
                  <input id="douchage-quantity" className="form-input" type="number" required min="1" max="2147483647" disabled={busy}
                    value={referenceForm.quantite} onChange={event => setReferenceForm(previous => ({ ...previous, quantite: event.target.value }))} />
                  <button className="btn btn-primary" disabled={busy}>Enregistrer</button>
                  {referenceForm.id && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setReferenceForm(emptyReference)}>Annuler</button>}
                </form>
              </section>
            </div>}
            <section className="card douchage-panel">
              <div className="table-wrapper"><table className="data-table">
                <thead><tr><th>PN GALIA</th><th>Champ de travail</th><th>Quantité indicative</th>{canWrite && <th>Actions</th>}</tr></thead>
                <tbody>{activeReferences.map(ref => <tr key={ref.id}>
                  <td>{ref.pnGalia}</td><td>{ref.champTravail}</td><td>{ref.quantite}</td>
                  {canWrite && <td className="douchage-actions">
                    <button className="btn btn-outline" disabled={busy} onClick={() => setReferenceForm({ id: ref.id, pnGalia: ref.pnGalia, quantite: ref.quantite })}>Modifier</button>
                    <button className="btn btn-danger" disabled={busy} onClick={() => deleteReference(ref)}>Supprimer</button>
                  </td>}
                </tr>)}</tbody>
              </table></div>
              <p>La suppression archive une référence utilisée et conserve son historique. Chaque nouveau carton demande Q et S/M ; cette quantité indicative ne modifie pas les lots.</p>
            </section>
          </>
        )}
      </div>
      {canWrite && tab === 'scan' && showLotSetup && (
        <DouchageLotSetup current={lot} references={activeReferences} submitting={busy} error={error}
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
      }} />}
      {incompleteAlert && <DouchageIncompleteAlert lot={incompleteAlert} busy={busy}
        onConfirm={markLotIncomplete} onCancel={() => resetDouchageView({ clearLot: false })} />}
      {resumeLotAlert && <DouchageResumeLotAlert lot={resumeLotAlert} busy={busy}
        onContinue={continueResumeLot} onCancel={() => resetDouchageView({ clearLot: false })} />}
    </div>
  )
}
