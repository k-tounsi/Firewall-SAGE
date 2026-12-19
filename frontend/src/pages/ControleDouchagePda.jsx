import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { douchageApi } from '../api/douchage.api.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import DouchageLotSetup from '../components/DouchageLotSetup.jsx'
import DouchageGuide from '../components/DouchageGuide.jsx'
import DouchageNokAlert from '../components/DouchageNokAlert.jsx'
import DouchageIncompleteAlert from '../components/DouchageIncompleteAlert.jsx'
import DouchageResumeLotAlert from '../components/DouchageResumeLotAlert.jsx'
import DouchageValidation from '../components/DouchageValidation.jsx'
import DouchageScannedPieces from '../components/DouchageScannedPieces.jsx'
import './ControleDouchagePda.css'

const displayDate = value => value
  ? value.slice(0, 10).split('-').reverse().join('/') + (value.length > 10 ? ' ' + value.slice(11, 19) : '')
  : 'Absente'

export default function ControleDouchagePda() {
  const { user, can, logout } = useAuth()
  const canWrite = can('douchage', 'write')
  const [tab, setTab] = useState('scan')
  const [references, setReferences] = useState([])
  const [lot, setLot] = useState(null)
  const [showSetup, setShowSetup] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [showPieces, setShowPieces] = useState(false)
  const [scan, setScan] = useState('')
  const [result, setResult] = useState(null)
  const [nokAlert, setNokAlert] = useState(null)
  const [incompleteAlert, setIncompleteAlert] = useState(null)
  const [resumeLotAlert, setResumeLotAlert] = useState(null)
  const [validation, setValidation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState({ scans: [], total: 0, page: 1, totalPages: 1 })
  const [historySearch, setHistorySearch] = useState('')
  const [historyResult, setHistoryResult] = useState('')
  const piece = useRef(null)
  const inFlight = useRef(false)
  const autoAttempt = useRef(null)

  const activeReferences = references.filter(reference => reference.active)

  useEffect(() => {
    douchageApi.references(true)
      .then(setReferences)
      .catch(error => setError(error.response?.data?.error || error.message))
  }, [])

  useEffect(() => {
    if (tab !== 'history') return
    douchageApi.history({ search: historySearch || undefined, resultat: historyResult || undefined, page: 1 })
      .then(setHistory)
      .catch(error => setError(error.response?.data?.error || error.message))
  }, [tab, historySearch, historyResult])

  useEffect(() => {
    if (tab !== 'scan' || showSetup || validation || nokAlert || incompleteAlert || resumeLotAlert || busy || !lot) return
    piece.current?.focus()
  }, [tab, showSetup, validation, nokAlert, incompleteAlert, resumeLotAlert, busy, lot])

  useEffect(() => {
    if (!scan.trim() || tab !== 'scan' || showSetup || validation || nokAlert || incompleteAlert || resumeLotAlert || busy
      || !lot || lot.avancement >= lot.quantite || autoAttempt.current === scan) return
    const timer = window.setTimeout(() => scanPiece(), 300)
    return () => window.clearTimeout(timer)
  }, [scan, tab, showSetup, validation, nokAlert, incompleteAlert, resumeLotAlert, busy, lot])

  async function action(operation) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try { await operation() }
    catch (error) { setError(error.response?.data?.error || error.message || "L'opération a échoué.") }
    finally { inFlight.current = false; setBusy(false) }
  }

  async function startLot(type) {
    await action(async () => {
      const prepared = await douchageApi.startLot(type)
      setLot(prepared)
      setScan('')
      setResult(null)
      setValidation(null)
      setShowSetup(false)
      setNotice(`Lot #${prepared.id} prêt`)
    })
  }

  async function scanPiece() {
    if (!canWrite || tab !== 'scan' || !lot || showSetup || validation || nokAlert || incompleteAlert || resumeLotAlert
      || busy || inFlight.current || lot.avancement >= lot.quantite || !scan.trim()) return
    autoAttempt.current = scan
    await action(async () => {
      let response
      try {
        response = await douchageApi.scan(lot, scan)
      } catch (error) {
        throw new Error((error.response?.data?.error || error.message || "Échec du scan") + ' Le scan est conservé.')
      }
      setResult(response)
      setLot(previous => ({ ...previous, avancement: response.avancement }))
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
      if (response.avancement === response.quantite) {
        setValidation(await douchageApi.validation(lot.id))
      }
    })
  }

  async function markLotIncomplete() {
    if (!lot) return
    await action(async () => {
      await douchageApi.markLotIncomplete(lot.id)
      setLot(null)
      setResult(null)
      setScan('')
      setIncompleteAlert(null)
      setShowSetup(true)
      setNotice(`Lot #${lot.id} marqué INCOMPLET`)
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
      setNotice(`Lot incomplet #${resumed.id} repris`)
    })
  }

  async function loadHistory(page = 1) {
    await action(async () => {
      const data = await douchageApi.history({
        search: historySearch || undefined,
        resultat: historyResult || undefined,
        page,
      })
      setHistory(data)
    })
  }

  return (
    <div className="douchage-pda">
      <header className="douchage-pda-header">
        <div>
          <strong>Zebra MC330L</strong>
          <span>Contrôle douchage</span>
        </div>
        <div className="douchage-pda-header-actions">
          <Link className="douchage-pda-menu" to="/pda">Menu</Link>
          <a className="douchage-pda-apk"
            href="https://github.com/w-boujlida/Ghassen-211026/releases/download/douchage-pda-apk/Douchage-Zebra-MC330L.apk"
            download>
            APK
          </a>
          <button type="button" className="douchage-pda-user" aria-label="Déconnexion"
            onClick={logout}>{user?.matricule}</button>
        </div>
      </header>
      <nav className="pda-app-switcher" aria-label="Choisir le mode Zebra">
        <Link className="active" to="/pda/controle-douchage" aria-current="page">Contrôle douchage</Link>
        <Link to="/pda/inventaire-ecopacks">Inventaire</Link>
      </nav>

      <nav className="douchage-pda-tabs" aria-label="Navigation PDA">
        <button type="button" className={tab === 'scan' ? 'active' : ''} aria-pressed={tab === 'scan'}
          onClick={() => setTab('scan')}>DOUCHAGE</button>
        <button type="button" className={tab === 'history' ? 'active' : ''} aria-pressed={tab === 'history'}
          onClick={() => setTab('history')}>HISTORIQUE</button>
      </nav>

      {error && <div className="douchage-pda-error" role="alert">{error}</div>}
      {notice && <div className="douchage-pda-notice" role="status">{notice}</div>}

      {tab === 'scan' && (
        <main className="douchage-pda-content">
          <section className="douchage-pda-lot">
            {lot ? (
              <>
                <div className="douchage-pda-lot-top">
                  <div><span>LOT</span><strong>#{lot.id}</strong></div>
                  <div><span>S/M</span><strong>{lot.numeroContenant || 'Sans S/M'}</strong></div>
                </div>
                <div className="douchage-pda-pn">{lot.pnGalia}</div>
                <div className="douchage-pda-progress">
                  <strong>{lot.avancement} / {lot.quantite}</strong>
                  <progress max={lot.quantite} value={lot.avancement} />
                </div>
                <button type="button" className="douchage-pda-secondary"
                  onClick={() => setShowPieces(true)}>Afficher les pièces douchées</button>
                <button type="button" className="douchage-pda-secondary"
                  disabled={busy || !canWrite}
                  onClick={() => setShowSetup(true)}>Changer / reprendre</button>
                {lot.avancement < lot.quantite && (
                  <button type="button" className="douchage-pda-danger"
                    disabled={busy || !canWrite}
                    onClick={() => setIncompleteAlert(lot)}>Mettre incomplet</button>
                )}
              </>
            ) : (
              <button type="button" className="douchage-pda-primary"
                disabled={!canWrite} onClick={() => setShowSetup(true)}>Préparer un lot</button>
            )}
          </section>

          {lot && lot.avancement < lot.quantite && (
            <section className="douchage-pda-scanner">
              <label htmlFor="douchage-pda-piece">Scanner la pièce</label>
              <input id="douchage-pda-piece" ref={piece} value={scan} maxLength={512}
                disabled={!canWrite || showSetup || busy || Boolean(nokAlert) || Boolean(incompleteAlert) || Boolean(resumeLotAlert)}
                autoComplete="off" spellCheck={false}
                onChange={event => { autoAttempt.current = null; setScan(event.target.value) }}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    scanPiece()
                  }
                }} />
              <button type="button" className="douchage-pda-primary" disabled={busy || !scan.trim()}
                onClick={scanPiece}>Valider</button>
              {result && (
                <div className={`douchage-pda-result ${result.doublon ? 'melange' : result.resultat.toLowerCase()}`}>
                  <strong>{result.doublon ? 'DOUBLON' : result.resultat}</strong>
                  <span>{result.message}</span>
                </div>
              )}
            </section>
          )}
        </main>
      )}

      {tab === 'history' && (
        <main className="douchage-pda-history">
          <div className="douchage-pda-history-filters">
            <input value={historySearch} placeholder="P / Lot / S/M / scan"
              onChange={event => setHistorySearch(event.target.value)} />
            <select value={historyResult} onChange={event => setHistoryResult(event.target.value)}>
              <option value="">Tous</option><option>OK</option><option>NOK</option><option>MELANGE</option>
            </select>
          </div>
          <p className="douchage-pda-history-total">{history.total} résultat(s)</p>
          <div className="douchage-pda-history-list">
            {history.scans.map(row => (
              <article key={row.id} className={`douchage-pda-history-row ${row.resultat.toLowerCase()}`}>
                <header>
                  <strong>Lot #{row.lotId}</strong>
                  <span className={row.resultat.toLowerCase()}>{row.resultat}</span>
                </header>
                <div><span>PN</span><strong>{row.pnGalia}</strong></div>
                <div><span>S/M</span><strong>{row.numeroContenant || 'Sans S/M'}</strong></div>
                <code>{row.scanBrut}</code>
                <time>{displayDate(row.dateScan)}</time>
              </article>
            ))}
            {!history.scans.length && <p className="douchage-pda-empty">Aucun scan trouvé.</p>}
          </div>
          {history.totalPages > 1 && (
            <div className="douchage-pda-pagination">
              <button type="button" disabled={history.page <= 1}
                onClick={() => loadHistory(history.page - 1)}>Précédent</button>
              <span>{history.page} / {history.totalPages}</span>
              <button type="button" disabled={history.page >= history.totalPages}
                onClick={() => loadHistory(history.page + 1)}>Suivant</button>
            </div>
          )}
        </main>
      )}

      {showSetup && canWrite && tab === 'scan' && (
        <DouchageLotSetup pda current={lot} submitting={busy} error={error}
          onClose={() => setShowSetup(false)} onConfirm={startLot} onHelp={() => setShowGuide(true)} />
      )}
      {showGuide && <DouchageGuide onClose={() => setShowGuide(false)} />}
      {showPieces && lot && <DouchageScannedPieces lot={lot} onClose={() => setShowPieces(false)} />}
      {nokAlert && <DouchageNokAlert alert={nokAlert} onAcknowledge={() => {
        setNokAlert(null)
        setScan('')
        autoAttempt.current = null
      }} />}
      {incompleteAlert && <DouchageIncompleteAlert lot={incompleteAlert} busy={busy}
        onConfirm={markLotIncomplete} onCancel={() => setIncompleteAlert(null)} />}
      {resumeLotAlert && <DouchageResumeLotAlert lot={resumeLotAlert} busy={busy}
        onContinue={continueResumeLot} onCancel={() => setResumeLotAlert(null)} />}
      {validation && <DouchageValidation validation={validation}
        onClose={() => {
          setValidation(null)
          setLot(null)
          setScan('')
          setResult(null)
          setShowSetup(false)
        }}
        onNext={() => {
          setValidation(null)
          setLot(null)
          setScan('')
          setResult(null)
          setShowSetup(true)
        }} />}
    </div>
  )
}
